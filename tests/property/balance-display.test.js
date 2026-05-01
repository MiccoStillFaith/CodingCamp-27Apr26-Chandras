/**
 * Property 5: Balance display shows correctly formatted sum for any transaction set
 *
 * For any array of transactions with known amounts, `renderBalance()` should
 * update `#balance-amount` to the exact sum formatted as `$X.XX`.
 * When the array is empty, the display should show `$0.00`.
 *
 * Validates: Requirements 3.2, 3.5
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

// ─── Harness factory ──────────────────────────────────────────────────────────
//
// Evaluates app.js in an isolated vm context and exposes:
//   - `renderBalance`   : the function under test
//   - `formatCurrency`  : the formatting helper
//   - `setTransactions` : setter for the module-level `transactions` let-binding
//   - `getBalanceText`  : reads the mocked #balance-amount element's textContent
//
// `document.getElementById` is mocked to return a simple object with a
// writable `textContent` property so `renderBalance` can update it without a
// real DOM.

function createHarness() {
  // Per-element mock store keyed by element id.
  const elements = {};

  function getOrCreateElement(id) {
    if (!elements[id]) {
      elements[id] = { textContent: "" };
    }
    return elements[id];
  }

  const documentMock = {
    getElementById(id) {
      return getOrCreateElement(id);
    },
  };

  // Minimal localStorage mock (needed so app.js doesn't throw on load).
  const store = new Map();
  const localStorageMock = {
    getItem(key) { return store.has(key) ? store.get(key) : null; },
    setItem(key, value) { store.set(key, String(value)); },
    removeItem(key) { store.delete(key); },
    clear() { store.clear(); },
  };

  // Wrap the app source to expose the functions and state we need.
  const harness = `
${APP_SOURCE}

self.__renderBalance   = renderBalance;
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
  };
  sandbox.self = sandbox;

  vm.createContext(sandbox);
  vm.runInContext(harness, sandbox);

  return {
    renderBalance:   sandbox.__renderBalance,
    formatCurrency:  sandbox.__formatCurrency,
    setTransactions: sandbox.__setTransactions,
    getTransactions: sandbox.__getTransactions,
    // Expose the mocked element so tests can read textContent directly.
    getBalanceElement: () => documentMock.getElementById("balance-amount"),
  };
}

// ─── Arbitraries ─────────────────────────────────────────────────────────────

const categoryArb = fc.constantFrom("Food", "Transport", "Fun");

/**
 * Arbitrary for a single transaction with a known, JSON-safe positive amount.
 * We restrict the amount range and use integer-like doubles to avoid
 * floating-point accumulation errors when comparing the expected sum.
 */
const transactionArb = fc.record({
  id: fc
    .hexaString({ minLength: 1, maxLength: 16 })
    .map((s) => `${Date.now()}_${s}`),
  name: fc
    .string({ minLength: 1, maxLength: 80 })
    .filter((s) => s.trim().length > 0)
    .map((s) => s.trim()),
  // Use integer cents (0.01 – 9999.99) to keep sums exact in floating point.
  amount: fc
    .integer({ min: 1, max: 999999 })
    .map((cents) => cents / 100),
  category: categoryArb,
});

/** Arbitrary for an array of 0–50 transactions. */
const transactionArrayArb = fc.array(transactionArb, {
  minLength: 0,
  maxLength: 50,
});

// ─── Helper ───────────────────────────────────────────────────────────────────

/**
 * Computes the expected formatted balance for a given array of transactions
 * using the same algorithm as renderBalance / formatCurrency:
 *   sum all amounts → "$X.XX"
 */
function expectedBalance(txs) {
  const total = txs.reduce((sum, t) => sum + t.amount, 0);
  return "$" + Number(total).toFixed(2);
}

// ─── Property tests ───────────────────────────────────────────────────────────

describe("Property 5: Balance display shows correctly formatted sum for any transaction set", () => {
  /**
   * Validates: Requirements 3.2, 3.5
   *
   * For any array of transactions, renderBalance() must set #balance-amount's
   * textContent to the exact sum of all amounts formatted as "$X.XX".
   */
  test(
    "renderBalance sets #balance-amount to the formatted sum of all transaction amounts",
    () => {
      fc.assert(
        fc.property(transactionArrayArb, (txs) => {
          const { renderBalance, setTransactions, getBalanceElement } =
            createHarness();

          setTransactions(txs);
          renderBalance();

          const actual   = getBalanceElement().textContent;
          const expected = expectedBalance(txs);

          return actual === expected;
        }),
        { numRuns: 200, verbose: true }
      );
    }
  );

  /**
   * Validates: Requirements 3.5
   *
   * When the transactions array is empty, renderBalance() must display "$0.00".
   */
  test("renderBalance displays $0.00 when transactions array is empty", () => {
    const { renderBalance, setTransactions, getBalanceElement } =
      createHarness();

    setTransactions([]);
    renderBalance();

    expect(getBalanceElement().textContent).toBe("$0.00");
  });

  /**
   * Validates: Requirements 3.2
   *
   * For a single transaction, renderBalance() must display exactly
   * formatCurrency(transaction.amount).
   */
  test("renderBalance displays formatCurrency(amount) for a single transaction", () => {
    fc.assert(
      fc.property(transactionArb, (tx) => {
        const { renderBalance, formatCurrency, setTransactions, getBalanceElement } =
          createHarness();

        setTransactions([tx]);
        renderBalance();

        const actual   = getBalanceElement().textContent;
        const expected = formatCurrency(tx.amount);

        return actual === expected;
      }),
      { numRuns: 100, verbose: true }
    );
  });

  /**
   * Validates: Requirements 3.2, 3.5
   *
   * renderBalance() must be idempotent: calling it twice with the same
   * transactions array must produce the same #balance-amount text both times.
   */
  test("renderBalance is idempotent — calling it twice yields the same result", () => {
    fc.assert(
      fc.property(transactionArrayArb, (txs) => {
        const { renderBalance, setTransactions, getBalanceElement } =
          createHarness();

        setTransactions(txs);
        renderBalance();
        const first = getBalanceElement().textContent;

        renderBalance();
        const second = getBalanceElement().textContent;

        return first === second;
      }),
      { numRuns: 100, verbose: true }
    );
  });
});
