/**
 * Property 1: Valid transaction submission updates state and resets the form
 *
 * For any valid (name, amount, category), `addTransaction(name, amount, category)`
 * should increase `transactions.length` by exactly 1, the new transaction should
 * appear in the rendered list with its name, formatted amount, and category, and
 * the balance display should reflect the updated sum.
 *
 * Note: Form field reset (Requirement 1.6) is handled by the event listener
 * calling `form.reset()` after `addTransaction` succeeds. This property test
 * focuses on the state mutation and UI update responsibilities of `addTransaction`
 * itself (Requirements 1.3, 1.6 — the state/render side).
 *
 * Validates: Requirements 1.3, 1.6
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
//
// `addTransaction` calls `renderAll()` → `renderList()` + `renderBalance()` + `renderChart()`.
//
// `renderList` uses:
//   - document.getElementById("transaction-list")  → <ul>
//   - document.createElement(tag)                  → <li>, <span>, <button>
//   - element.innerHTML = ""                        → clears children
//   - element.appendChild(child)                   → adds child
//   - element.className = "..."
//   - element.textContent = "..."
//   - element.setAttribute(attr, value)
//   - element.getAttribute(attr)
//
// `renderBalance` uses:
//   - document.getElementById("balance-amount")    → element with textContent
//
// `renderChart` uses:
//   - document.getElementById("spending-chart")    → canvas element
//   - document.getElementById("chart-placeholder") → p element
//   - document.getElementById("chart-section")     → section element
//   - typeof Chart === "undefined" guard (Chart is not in sandbox → skips chart)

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
      // Minimal stub — renderChart uses this to check for existing fallback msg.
      return null;
    },
  };

  // Make `innerHTML = ""` clear the children array.
  // renderList uses `list.innerHTML = ""` to wipe the list before rebuilding.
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
// Evaluates app.js in an isolated vm context and exposes:
//   - `addTransaction`  : the function under test
//   - `formatCurrency`  : the formatting helper (for building expected values)
//   - `setTransactions` : setter for the module-level `transactions` let-binding
//   - `getTransactions` : getter for the module-level `transactions` array
//   - `getListElement`  : returns the mocked #transaction-list element
//   - `getBalanceElement`: returns the mocked #balance-amount element

function createHarness() {
  const listElement    = createMockElement("ul");
  const balanceElement = { textContent: "" };

  // Per-element store keyed by id.
  const elements = {
    "transaction-list": listElement,
    "balance-amount":   balanceElement,
    // renderChart needs these; provide no-op stubs so it doesn't throw.
    "spending-chart":   createMockElement("canvas"),
    "chart-placeholder": createMockElement("p"),
    "chart-section":    createMockElement("section"),
    "storage-warning":  createMockElement("div"),
  };

  const documentMock = {
    getElementById(id) {
      if (Object.prototype.hasOwnProperty.call(elements, id)) {
        return elements[id];
      }
      // Return a no-op element for any other id.
      return createMockElement("div");
    },

    createElement(tag) {
      return createMockElement(tag);
    },
  };

  // Minimal localStorage mock (needed so app.js doesn't throw on load).
  const store = new Map();
  const localStorageMock = {
    getItem(key)        { return store.has(key) ? store.get(key) : null; },
    setItem(key, value) { store.set(key, String(value)); },
    removeItem(key)     { store.delete(key); },
    clear()             { store.clear(); },
  };

  // Wrap the app source to expose the functions and state we need.
  const harness = `
${APP_SOURCE}

self.__addTransaction  = addTransaction;
self.__formatCurrency  = formatCurrency;
self.__setTransactions = function(arr) { transactions = arr; };
self.__getTransactions = function() { return transactions; };
`;

  const sandbox = {
    self: {},
    localStorage: localStorageMock,
    document: documentMock,
    console,
    Math,
    Date,
    JSON,
    // Chart is intentionally absent → renderChart will hit the
    // `typeof Chart === 'undefined'` guard and return early without throwing.
  };
  sandbox.self = sandbox;

  vm.createContext(sandbox);
  vm.runInContext(harness, sandbox);

  return {
    addTransaction:   sandbox.__addTransaction,
    formatCurrency:   sandbox.__formatCurrency,
    setTransactions:  sandbox.__setTransactions,
    getTransactions:  sandbox.__getTransactions,
    getListElement:   () => listElement,
    getBalanceElement: () => balanceElement,
  };
}

// ─── Arbitraries ─────────────────────────────────────────────────────────────

const categoryArb = fc.constantFrom("Food", "Transport", "Fun");

/**
 * Arbitrary for a valid item name: non-empty after trim.
 */
const validNameArb = fc
  .string({ minLength: 1, maxLength: 80 })
  .filter((s) => s.trim().length > 0)
  .map((s) => s.trim());

/**
 * Arbitrary for a valid amount: positive number (integer cents for exact
 * floating-point arithmetic in balance assertions).
 */
const validAmountArb = fc
  .integer({ min: 1, max: 999999 })
  .map((cents) => cents / 100);

/**
 * Arbitrary for a single pre-existing transaction (used to seed initial state).
 */
const existingTransactionArb = fc.record({
  id: fc
    .hexaString({ minLength: 1, maxLength: 16 })
    .map((s) => `${Date.now()}_${s}`),
  name: validNameArb,
  amount: validAmountArb,
  category: categoryArb,
});

/**
 * Arbitrary for an array of 0–10 pre-existing transactions.
 */
const initialTransactionsArb = fc.array(existingTransactionArb, {
  minLength: 0,
  maxLength: 10,
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Returns true if the given mock element (or any of its descendants) has
 * textContent equal to `text`.
 */
function containsText(element, text) {
  if (element.textContent === text) return true;
  return element._children.some((child) => containsText(child, text));
}

/**
 * Returns true if the given mock element (or any of its descendants) is a
 * button with the correct data-id attribute.
 */
function containsDeleteButton(element, id) {
  if (
    element.tagName === "BUTTON" &&
    element.getAttribute("data-id") === id
  ) {
    return true;
  }
  return element._children.some((child) => containsDeleteButton(child, id));
}

// ─── Property tests ───────────────────────────────────────────────────────────

describe("Property 1: Valid transaction submission updates state and resets the form", () => {
  /**
   * Validates: Requirements 1.3
   *
   * For any valid (name, amount, category) and any initial transactions array,
   * addTransaction() must increase transactions.length by exactly 1.
   */
  test(
    "addTransaction increases transactions.length by exactly 1",
    () => {
      fc.assert(
        fc.property(
          initialTransactionsArb,
          validNameArb,
          validAmountArb,
          categoryArb,
          (initial, name, amount, category) => {
            const { addTransaction, setTransactions, getTransactions } =
              createHarness();

            setTransactions([...initial]);
            const lengthBefore = getTransactions().length;

            addTransaction(name, amount, category);

            const lengthAfter = getTransactions().length;
            return lengthAfter === lengthBefore + 1;
          }
        ),
        { numRuns: 200, verbose: true }
      );
    }
  );

  /**
   * Validates: Requirements 1.3
   *
   * The newly added transaction must appear in the rendered #transaction-list
   * with the correct name, formatted amount, and category.
   */
  test(
    "addTransaction renders the new transaction in the list with correct name, amount, and category",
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
              formatCurrency,
              setTransactions,
              getListElement,
            } = createHarness();

            setTransactions([...initial]);
            addTransaction(name, amount, category);

            const listEl = getListElement();
            const liItems = listEl._children.filter((c) => c.tagName === "LI");

            // The last <li> corresponds to the newly added transaction.
            const newLi = liItems[liItems.length - 1];
            if (!newLi) return false;

            const expectedAmount = formatCurrency(parseFloat(amount));

            return (
              containsText(newLi, name) &&
              containsText(newLi, expectedAmount) &&
              containsText(newLi, category)
            );
          }
        ),
        { numRuns: 200, verbose: true }
      );
    }
  );

  /**
   * Validates: Requirements 1.3
   *
   * The balance display must reflect the updated sum after addTransaction().
   * Expected balance = sum of initial amounts + new amount.
   */
  test(
    "addTransaction updates the balance display to reflect the new total",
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
              formatCurrency,
              setTransactions,
              getBalanceElement,
            } = createHarness();

            setTransactions([...initial]);
            addTransaction(name, amount, category);

            const initialSum = initial.reduce((sum, t) => sum + t.amount, 0);
            const expectedTotal = initialSum + parseFloat(amount);
            const expectedText  = formatCurrency(expectedTotal);

            return getBalanceElement().textContent === expectedText;
          }
        ),
        { numRuns: 200, verbose: true }
      );
    }
  );

  /**
   * Validates: Requirements 1.3
   *
   * Combined property: all three invariants must hold simultaneously —
   * length increases by 1, new <li> has correct fields, balance is updated.
   */
  test(
    "addTransaction simultaneously updates length, list, and balance",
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
              formatCurrency,
              setTransactions,
              getTransactions,
              getListElement,
              getBalanceElement,
            } = createHarness();

            setTransactions([...initial]);
            const lengthBefore = getTransactions().length;
            const initialSum   = initial.reduce((sum, t) => sum + t.amount, 0);

            addTransaction(name, amount, category);

            // 1. Length increased by exactly 1.
            const lengthAfter = getTransactions().length;
            if (lengthAfter !== lengthBefore + 1) return false;

            // 2. New <li> contains correct name, formatted amount, and category.
            const listEl  = getListElement();
            const liItems = listEl._children.filter((c) => c.tagName === "LI");
            const newLi   = liItems[liItems.length - 1];
            if (!newLi) return false;

            const expectedAmount = formatCurrency(parseFloat(amount));
            const listOk =
              containsText(newLi, name) &&
              containsText(newLi, expectedAmount) &&
              containsText(newLi, category);
            if (!listOk) return false;

            // 3. Balance display shows the updated sum.
            const expectedTotal = initialSum + parseFloat(amount);
            const expectedText  = formatCurrency(expectedTotal);
            if (getBalanceElement().textContent !== expectedText) return false;

            return true;
          }
        ),
        { numRuns: 200, verbose: true }
      );
    }
  );

  /**
   * Validates: Requirements 1.3
   *
   * The new transaction stored in the transactions array must have the
   * correct name (trimmed), numeric amount, and category.
   */
  test(
    "addTransaction stores the new transaction with correct fields in the state array",
    () => {
      fc.assert(
        fc.property(
          initialTransactionsArb,
          validNameArb,
          validAmountArb,
          categoryArb,
          (initial, name, amount, category) => {
            const { addTransaction, setTransactions, getTransactions } =
              createHarness();

            setTransactions([...initial]);
            addTransaction(name, amount, category);

            const txs    = getTransactions();
            const newTx  = txs[txs.length - 1];
            if (!newTx) return false;

            return (
              newTx.name     === String(name).trim() &&
              newTx.amount   === parseFloat(amount) &&
              newTx.category === category &&
              typeof newTx.id === "string" &&
              newTx.id.length > 0
            );
          }
        ),
        { numRuns: 200, verbose: true }
      );
    }
  );

  /**
   * Validates: Requirements 1.3
   *
   * addTransaction() must be callable multiple times in sequence, each call
   * increasing the length by exactly 1 and rendering the correct number of
   * list items.
   */
  test(
    "addTransaction is composable — multiple sequential calls each increase length by 1",
    () => {
      fc.assert(
        fc.property(
          fc.array(
            fc.record({
              name:     validNameArb,
              amount:   validAmountArb,
              category: categoryArb,
            }),
            { minLength: 1, maxLength: 10 }
          ),
          (inputs) => {
            const { addTransaction, getTransactions, getListElement } =
              createHarness();

            for (let i = 0; i < inputs.length; i++) {
              const { name, amount, category } = inputs[i];
              addTransaction(name, amount, category);

              const txs     = getTransactions();
              const listEl  = getListElement();
              const liCount = listEl._children.filter((c) => c.tagName === "LI").length;

              if (txs.length !== i + 1)    return false;
              if (liCount    !== i + 1)    return false;
            }

            return true;
          }
        ),
        { numRuns: 100, verbose: true }
      );
    }
  );
});
