/**
 * Property 7: Any mutation persists to LocalStorage before render completes
 *
 * For any valid add or delete, `saveTransactions()` should be called with the
 * updated array before `renderAll()` is invoked, ensuring LocalStorage always
 * reflects the current state at the time the UI updates.
 *
 * Validates: Requirements 5.1, 5.2
 */

"use strict";

const fc = require("fast-check");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

// ─── Read app source once ─────────────────────────────────────────────────────

const APP_SOURCE = fs.readFileSync(
  path.resolve(__dirname, "../../js/app.js"),
  "utf8"
);

// ─── DOM mock helpers ─────────────────────────────────────────────────────────

function createMockElement(tag) {
  const element = {
    tagName: tag.toUpperCase(),
    className: "",
    textContent: "",
    hidden: false,
    _children: [],
    _attributes: {},

    setAttribute(attr, value) {
      this._attributes[attr] = String(value);
    },

    getAttribute(attr) {
      return Object.prototype.hasOwnProperty.call(this._attributes, attr)
        ? this._attributes[attr]
        : null;
    },

    appendChild(child) {
      this._children.push(child);
      return child;
    },

    querySelector(_selector) {
      return null;
    },
  };

  Object.defineProperty(element, "innerHTML", {
    get() { return ""; },
    set(val) {
      if (val === "" || val === null) {
        element._children = [];
      }
    },
    configurable: true,
  });

  return element;
}

// ─── Harness factory ──────────────────────────────────────────────────────────
//
// The key challenge for Property 7 is verifying call ordering:
//   localStorage.setItem must be called BEFORE document.getElementById("transaction-list")
//   is accessed (which signals the start of renderList → renderAll).
//
// Approach:
//   - Intercept localStorage.setItem to record (timestamp, saved data) pairs.
//   - Intercept document.getElementById("transaction-list") to record when
//     rendering starts.
//   - After addTransaction / deleteTransaction, verify the localStorage write
//     happened before the DOM render.

function createHarness() {
  // Ordered event log: each entry is { type: "save" | "render", data? }
  const eventLog = [];

  const listElement    = createMockElement("ul");
  const balanceElement = { textContent: "" };

  const elements = {
    "balance-amount":    balanceElement,
    "spending-chart":    createMockElement("canvas"),
    "chart-placeholder": createMockElement("p"),
    "chart-section":     createMockElement("section"),
    "storage-warning":   createMockElement("div"),
  };

  const documentMock = {
    getElementById(id) {
      // Intercept access to "transaction-list" as the render-start signal.
      if (id === "transaction-list") {
        eventLog.push({ type: "render" });
        return listElement;
      }
      if (Object.prototype.hasOwnProperty.call(elements, id)) {
        return elements[id];
      }
      return createMockElement("div");
    },

    createElement(tag) {
      return createMockElement(tag);
    },
  };

  const store = new Map();
  const localStorageMock = {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      // Intercept writes to the expense_transactions key.
      if (key === "expense_transactions") {
        eventLog.push({ type: "save", data: value });
      }
      store.set(key, String(value));
    },
    removeItem(key) { store.delete(key); },
    clear()         { store.clear(); },
  };

  const harness = `
${APP_SOURCE}

self.__addTransaction    = addTransaction;
self.__deleteTransaction = deleteTransaction;
self.__setTransactions   = function(arr) { transactions = arr; };
self.__getTransactions   = function() { return transactions; };
`;

  const sandbox = {
    self: {},
    localStorage: localStorageMock,
    document: documentMock,
    console,
    Math,
    Date,
    JSON,
  };
  sandbox.self = sandbox;

  vm.createContext(sandbox);
  vm.runInContext(harness, sandbox);

  return {
    addTransaction:    sandbox.__addTransaction,
    deleteTransaction: sandbox.__deleteTransaction,
    setTransactions:   sandbox.__setTransactions,
    getTransactions:   sandbox.__getTransactions,
    getEventLog:       () => eventLog,
    clearEventLog:     () => { eventLog.length = 0; },
  };
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Given the event log, returns true if the first "save" event appears before
 * the first "render" event. Both must be present.
 */
function saveBeforeRender(log) {
  const firstSaveIdx   = log.findIndex((e) => e.type === "save");
  const firstRenderIdx = log.findIndex((e) => e.type === "render");

  // Both events must have occurred.
  if (firstSaveIdx === -1 || firstRenderIdx === -1) return false;

  return firstSaveIdx < firstRenderIdx;
}

/**
 * Given the event log and the expected transactions array, returns true if the
 * first "save" event contains the correct serialized data.
 */
function savedDataMatchesExpected(log, expectedTransactions) {
  const saveEvent = log.find((e) => e.type === "save");
  if (!saveEvent) return false;

  try {
    const saved = JSON.parse(saveEvent.data);
    if (saved.length !== expectedTransactions.length) return false;
    return expectedTransactions.every((tx, i) =>
      saved[i].id       === tx.id       &&
      saved[i].name     === tx.name     &&
      saved[i].amount   === tx.amount   &&
      saved[i].category === tx.category
    );
  } catch (_) {
    return false;
  }
}

// ─── Arbitraries ─────────────────────────────────────────────────────────────

const categoryArb = fc.constantFrom("Food", "Transport", "Fun");

const validNameArb = fc
  .string({ minLength: 1, maxLength: 80 })
  .filter((s) => s.trim().length > 0)
  .map((s) => s.trim());

const validAmountArb = fc
  .integer({ min: 1, max: 999999 })
  .map((cents) => cents / 100);

const transactionItemArb = fc.record({
  name: validNameArb,
  amount: validAmountArb,
  category: categoryArb,
});

/**
 * Arbitrary for an array of 0–10 transactions with guaranteed unique IDs.
 * IDs are assigned based on position to avoid collisions within a single run.
 */
const initialTransactionsArb = fc
  .array(transactionItemArb, { minLength: 0, maxLength: 10 })
  .map((items) =>
    items.map((item, i) => ({ id: `tx_init_${i}`, ...item }))
  );

/**
 * Arbitrary for a non-empty array of transactions plus a target index to delete.
 * IDs are position-based to guarantee uniqueness within each generated array.
 */
const nonEmptyTransactionsWithTargetArb = fc
  .array(transactionItemArb, { minLength: 1, maxLength: 10 })
  .chain((items) =>
    fc.integer({ min: 0, max: items.length - 1 }).map((targetIndex) => {
      const transactions = items.map((item, i) => ({
        id: `tx_unique_${i}`,
        ...item,
      }));
      return {
        transactions,
        targetId: transactions[targetIndex].id,
      };
    })
  );

// ─── Property tests ───────────────────────────────────────────────────────────

describe("Property 7: Any mutation persists to LocalStorage before render completes", () => {
  /**
   * Validates: Requirements 5.1
   *
   * For any valid addTransaction call, localStorage.setItem must be called
   * before document.getElementById("transaction-list") is accessed.
   */
  test(
    "addTransaction: localStorage write happens before DOM render starts",
    () => {
      fc.assert(
        fc.property(
          initialTransactionsArb,
          validNameArb,
          validAmountArb,
          categoryArb,
          (initial, name, amount, category) => {
            const { addTransaction, setTransactions, getEventLog, clearEventLog } =
              createHarness();

            setTransactions(initial.map((t) => ({ ...t })));
            clearEventLog();

            addTransaction(name, amount, category);

            return saveBeforeRender(getEventLog());
          }
        ),
        { numRuns: 200, verbose: true }
      );
    }
  );

  /**
   * Validates: Requirements 5.2
   *
   * For any valid deleteTransaction call, localStorage.setItem must be called
   * before document.getElementById("transaction-list") is accessed.
   */
  test(
    "deleteTransaction: localStorage write happens before DOM render starts",
    () => {
      fc.assert(
        fc.property(
          nonEmptyTransactionsWithTargetArb,
          ({ transactions, targetId }) => {
            const { deleteTransaction, setTransactions, getEventLog, clearEventLog } =
              createHarness();

            setTransactions(transactions.map((t) => ({ ...t })));
            clearEventLog();

            deleteTransaction(targetId);

            return saveBeforeRender(getEventLog());
          }
        ),
        { numRuns: 200, verbose: true }
      );
    }
  );

  /**
   * Validates: Requirements 5.1
   *
   * The data written to localStorage by addTransaction must contain the newly
   * added transaction (i.e., the save captures the updated state, not the
   * pre-mutation state).
   */
  test(
    "addTransaction: localStorage is written with the updated array (including the new transaction)",
    () => {
      fc.assert(
        fc.property(
          initialTransactionsArb,
          validNameArb,
          validAmountArb,
          categoryArb,
          (initial, name, amount, category) => {
            const {
              addTransaction,
              setTransactions,
              getTransactions,
              getEventLog,
              clearEventLog,
            } = createHarness();

            setTransactions(initial.map((t) => ({ ...t })));
            clearEventLog();

            addTransaction(name, amount, category);

            // The in-memory state after the call is the expected saved state.
            const expectedTransactions = getTransactions();

            const log = getEventLog();
            const saveEvent = log.find((e) => e.type === "save");
            if (!saveEvent) return false;

            try {
              const saved = JSON.parse(saveEvent.data);
              // Must have one more entry than the initial array.
              if (saved.length !== initial.length + 1) return false;
              // The saved array must match the in-memory state.
              return expectedTransactions.every((tx, i) =>
                saved[i] &&
                saved[i].id       === tx.id       &&
                saved[i].name     === tx.name     &&
                saved[i].amount   === tx.amount   &&
                saved[i].category === tx.category
              );
            } catch (_) {
              return false;
            }
          }
        ),
        { numRuns: 200, verbose: true }
      );
    }
  );

  /**
   * Validates: Requirements 5.2
   *
   * The data written to localStorage by deleteTransaction must NOT contain the
   * deleted transaction (i.e., the save captures the post-deletion state).
   */
  test(
    "deleteTransaction: localStorage is written with the updated array (excluding the deleted transaction)",
    () => {
      fc.assert(
        fc.property(
          nonEmptyTransactionsWithTargetArb,
          ({ transactions, targetId }) => {
            const {
              deleteTransaction,
              setTransactions,
              getEventLog,
              clearEventLog,
            } = createHarness();

            setTransactions(transactions.map((t) => ({ ...t })));
            clearEventLog();

            deleteTransaction(targetId);

            const log = getEventLog();
            const saveEvent = log.find((e) => e.type === "save");
            if (!saveEvent) return false;

            try {
              const saved = JSON.parse(saveEvent.data);
              // The deleted transaction must not appear in the saved data.
              return saved.every((t) => t.id !== targetId);
            } catch (_) {
              return false;
            }
          }
        ),
        { numRuns: 200, verbose: true }
      );
    }
  );

  /**
   * Validates: Requirements 5.1, 5.2
   *
   * Combined property: for both add and delete, the save event precedes the
   * render event AND the saved data matches the expected post-mutation state.
   */
  test(
    "addTransaction: save precedes render AND saved data matches post-mutation state",
    () => {
      fc.assert(
        fc.property(
          initialTransactionsArb,
          validNameArb,
          validAmountArb,
          categoryArb,
          (initial, name, amount, category) => {
            const {
              addTransaction,
              setTransactions,
              getTransactions,
              getEventLog,
              clearEventLog,
            } = createHarness();

            setTransactions(initial.map((t) => ({ ...t })));
            clearEventLog();

            addTransaction(name, amount, category);

            const log = getEventLog();

            // 1. Save must precede render.
            if (!saveBeforeRender(log)) return false;

            // 2. Saved data must match the in-memory state after the call.
            const expectedTransactions = getTransactions();
            return savedDataMatchesExpected(log, expectedTransactions);
          }
        ),
        { numRuns: 200, verbose: true }
      );
    }
  );

  test(
    "deleteTransaction: save precedes render AND saved data matches post-mutation state",
    () => {
      fc.assert(
        fc.property(
          nonEmptyTransactionsWithTargetArb,
          ({ transactions, targetId }) => {
            const {
              deleteTransaction,
              setTransactions,
              getTransactions,
              getEventLog,
              clearEventLog,
            } = createHarness();

            setTransactions(transactions.map((t) => ({ ...t })));
            clearEventLog();

            deleteTransaction(targetId);

            const log = getEventLog();

            // 1. Save must precede render.
            if (!saveBeforeRender(log)) return false;

            // 2. Saved data must match the in-memory state after the call.
            const expectedTransactions = getTransactions();
            return savedDataMatchesExpected(log, expectedTransactions);
          }
        ),
        { numRuns: 200, verbose: true }
      );
    }
  );
});
