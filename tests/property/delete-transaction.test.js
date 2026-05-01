/**
 * Property 4: Deleting a transaction removes it from state and all UI components
 *
 * For any transaction present in `transactions`, `deleteTransaction(id)` should
 * remove exactly that entry from the array, remove its `<li>` from the DOM,
 * and update balance and chart to reflect the new state.
 *
 * Validates: Requirements 2.4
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

  // Make `innerHTML = ""` clear the children array.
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
//   - `deleteTransaction` : the function under test
//   - `formatCurrency`    : the formatting helper (for building expected values)
//   - `setTransactions`   : setter for the module-level `transactions` let-binding
//   - `getTransactions`   : getter for the module-level `transactions` array
//   - `getListElement`    : returns the mocked #transaction-list element
//   - `getBalanceElement` : returns the mocked #balance-amount element

function createHarness() {
  const listElement    = createMockElement("ul");
  const balanceElement = { textContent: "" };

  const elements = {
    "transaction-list":  listElement,
    "balance-amount":    balanceElement,
    "spending-chart":    createMockElement("canvas"),
    "chart-placeholder": createMockElement("p"),
    "chart-section":     createMockElement("section"),
    "storage-warning":   createMockElement("div"),
  };

  const documentMock = {
    getElementById(id) {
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
    getItem(key)        { return store.has(key) ? store.get(key) : null; },
    setItem(key, value) { store.set(key, String(value)); },
    removeItem(key)     { store.delete(key); },
    clear()             { store.clear(); },
  };

  const harness = `
${APP_SOURCE}

self.__deleteTransaction = deleteTransaction;
self.__formatCurrency    = formatCurrency;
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
    deleteTransaction: sandbox.__deleteTransaction,
    formatCurrency:    sandbox.__formatCurrency,
    setTransactions:   sandbox.__setTransactions,
    getTransactions:   sandbox.__getTransactions,
    getListElement:    () => listElement,
    getBalanceElement: () => balanceElement,
  };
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

/**
 * Arbitrary for a non-empty array of transactions (at least one to delete).
 * Generates an array plus an index into that array to identify the target.
 * IDs are derived from the array index to guarantee uniqueness within each
 * generated array, avoiding false failures from duplicate-ID edge cases.
 */
const nonEmptyTransactionsWithTargetArb = fc
  .array(
    fc.record({
      name: validNameArb,
      amount: validAmountArb,
      category: categoryArb,
    }),
    { minLength: 1, maxLength: 20 }
  )
  .chain((items) =>
    fc.integer({ min: 0, max: items.length - 1 }).map((targetIndex) => {
      // Assign unique IDs based on position so no two transactions share an id.
      const transactions = items.map((item, i) => ({
        id: `tx_unique_${i}`,
        ...item,
      }));
      return {
        transactions,
        targetIndex,
        targetId: transactions[targetIndex].id,
      };
    })
  );

// ─── Helpers ──────────────────────────────────────────────────────────────────

function containsText(element, text) {
  if (element.textContent === text) return true;
  return element._children.some((child) => containsText(child, text));
}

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

describe("Property 4: Deleting a transaction removes it from state and all UI components", () => {
  /**
   * Validates: Requirements 2.4
   *
   * After deleteTransaction(id), the deleted transaction must no longer be
   * present in the transactions array.
   */
  test(
    "deleteTransaction removes the target transaction from the state array",
    () => {
      fc.assert(
        fc.property(
          nonEmptyTransactionsWithTargetArb,
          ({ transactions, targetId }) => {
            const { deleteTransaction, setTransactions, getTransactions } =
              createHarness();

            setTransactions(transactions.map((t) => ({ ...t })));
            deleteTransaction(targetId);

            const remaining = getTransactions();
            return remaining.every((t) => t.id !== targetId);
          }
        ),
        { numRuns: 200, verbose: true }
      );
    }
  );

  /**
   * Validates: Requirements 2.4
   *
   * After deleteTransaction(id), transactions.length must decrease by exactly 1.
   */
  test(
    "deleteTransaction decreases transactions.length by exactly 1",
    () => {
      fc.assert(
        fc.property(
          nonEmptyTransactionsWithTargetArb,
          ({ transactions, targetId }) => {
            const { deleteTransaction, setTransactions, getTransactions } =
              createHarness();

            setTransactions(transactions.map((t) => ({ ...t })));
            const lengthBefore = getTransactions().length;

            deleteTransaction(targetId);

            const lengthAfter = getTransactions().length;
            return lengthAfter === lengthBefore - 1;
          }
        ),
        { numRuns: 200, verbose: true }
      );
    }
  );

  /**
   * Validates: Requirements 2.4
   *
   * After deleteTransaction(id), the deleted transaction's <li> must no longer
   * appear in the rendered list (no delete button with that data-id).
   */
  test(
    "deleteTransaction removes the deleted transaction's <li> from the DOM",
    () => {
      fc.assert(
        fc.property(
          nonEmptyTransactionsWithTargetArb,
          ({ transactions, targetId }) => {
            const { deleteTransaction, setTransactions, getListElement } =
              createHarness();

            setTransactions(transactions.map((t) => ({ ...t })));
            deleteTransaction(targetId);

            const listEl = getListElement();
            // No <li> in the rendered list should contain a delete button for the removed id.
            return !listEl._children.some((li) =>
              containsDeleteButton(li, targetId)
            );
          }
        ),
        { numRuns: 200, verbose: true }
      );
    }
  );

  /**
   * Validates: Requirements 2.4
   *
   * After deleteTransaction(id), the balance display must reflect the sum of
   * the remaining transactions (i.e., the deleted amount is excluded).
   */
  test(
    "deleteTransaction updates the balance display to exclude the deleted amount",
    () => {
      fc.assert(
        fc.property(
          nonEmptyTransactionsWithTargetArb,
          ({ transactions, targetIndex, targetId }) => {
            const {
              deleteTransaction,
              formatCurrency,
              setTransactions,
              getBalanceElement,
            } = createHarness();

            setTransactions(transactions.map((t) => ({ ...t })));
            deleteTransaction(targetId);

            const expectedTotal = transactions
              .filter((_, i) => i !== targetIndex)
              .reduce((sum, t) => sum + t.amount, 0);

            return getBalanceElement().textContent === formatCurrency(expectedTotal);
          }
        ),
        { numRuns: 200, verbose: true }
      );
    }
  );

  /**
   * Validates: Requirements 2.4
   *
   * Combined property: all invariants hold simultaneously after deleteTransaction —
   * length decreases by 1, deleted <li> is gone, balance is updated.
   */
  test(
    "deleteTransaction simultaneously updates length, list, and balance",
    () => {
      fc.assert(
        fc.property(
          nonEmptyTransactionsWithTargetArb,
          ({ transactions, targetIndex, targetId }) => {
            const {
              deleteTransaction,
              formatCurrency,
              setTransactions,
              getTransactions,
              getListElement,
              getBalanceElement,
            } = createHarness();

            setTransactions(transactions.map((t) => ({ ...t })));
            const lengthBefore = getTransactions().length;

            deleteTransaction(targetId);

            // 1. Length decreased by exactly 1.
            const lengthAfter = getTransactions().length;
            if (lengthAfter !== lengthBefore - 1) return false;

            // 2. Deleted transaction is not in the state array.
            if (getTransactions().some((t) => t.id === targetId)) return false;

            // 3. Deleted transaction's <li> is not in the rendered list.
            const listEl = getListElement();
            if (listEl._children.some((li) => containsDeleteButton(li, targetId))) {
              return false;
            }

            // 4. Balance reflects the new sum (without the deleted amount).
            const expectedTotal = transactions
              .filter((_, i) => i !== targetIndex)
              .reduce((sum, t) => sum + t.amount, 0);
            if (getBalanceElement().textContent !== formatCurrency(expectedTotal)) {
              return false;
            }

            return true;
          }
        ),
        { numRuns: 200, verbose: true }
      );
    }
  );

  /**
   * Validates: Requirements 2.4
   *
   * All non-deleted transactions must still be present in the state array
   * after deleteTransaction(id).
   */
  test(
    "deleteTransaction preserves all other transactions in the state array",
    () => {
      fc.assert(
        fc.property(
          nonEmptyTransactionsWithTargetArb,
          ({ transactions, targetIndex, targetId }) => {
            const { deleteTransaction, setTransactions, getTransactions } =
              createHarness();

            setTransactions(transactions.map((t) => ({ ...t })));
            deleteTransaction(targetId);

            const remaining = getTransactions();
            const expectedIds = transactions
              .filter((_, i) => i !== targetIndex)
              .map((t) => t.id);

            if (remaining.length !== expectedIds.length) return false;
            return expectedIds.every((id) => remaining.some((t) => t.id === id));
          }
        ),
        { numRuns: 200, verbose: true }
      );
    }
  );
});
