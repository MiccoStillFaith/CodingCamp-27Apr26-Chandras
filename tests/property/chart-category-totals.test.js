/**
 * Property 6: Chart data reflects only present categories with correct proportions
 *
 * For any array of transactions, `computeCategoryTotals(transactions)` should
 * return an object containing only the categories that appear in the array,
 * with each value equal to the sum of amounts for that category, and all
 * values summing to the total spending.
 *
 * Validates: Requirements 4.1, 4.2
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
//   - `computeCategoryTotals` : the pure function under test
//
// `computeCategoryTotals` is a pure function that takes a transactions array
// as a parameter, so no module-level state needs to be set — we just call it
// directly with the generated input.

function createHarness() {
  // Minimal localStorage mock (needed so app.js doesn't throw on load).
  const store = new Map();
  const localStorageMock = {
    getItem(key) { return store.has(key) ? store.get(key) : null; },
    setItem(key, value) { store.set(key, String(value)); },
    removeItem(key) { store.delete(key); },
    clear() { store.clear(); },
  };

  // Minimal document mock (needed so app.js doesn't throw on load).
  const documentMock = {
    getElementById() { return { textContent: "", hidden: false }; },
    createElement(tag) {
      return {
        tagName: tag.toUpperCase(),
        className: "",
        textContent: "",
        _children: [],
        _attributes: {},
        setAttribute(attr, value) { this._attributes[attr] = String(value); },
        getAttribute(attr) { return this._attributes[attr] || null; },
        appendChild(child) { this._children.push(child); return child; },
        get innerHTML() { return ""; },
        set innerHTML(val) { if (val === "" || val === null) this._children = []; },
      };
    },
  };

  // Wrap the app source to expose the function we need.
  const harness = `
${APP_SOURCE}

self.__computeCategoryTotals = computeCategoryTotals;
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
    computeCategoryTotals: sandbox.__computeCategoryTotals,
  };
}

// ─── Arbitraries ─────────────────────────────────────────────────────────────

const categoryArb = fc.constantFrom("Food", "Transport", "Fun");

/**
 * Arbitrary for a single transaction matching the data model.
 * Amounts are integer-cent values (1–999999 cents) to keep floating-point
 * sums exact when comparing expected vs actual totals.
 */
const transactionArb = fc.record({
  id: fc
    .hexaString({ minLength: 1, maxLength: 16 })
    .map((s) => `${Date.now()}_${s}`),
  name: fc
    .string({ minLength: 1, maxLength: 80 })
    .filter((s) => s.trim().length > 0)
    .map((s) => s.trim()),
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

/** Arbitrary for a non-empty array of 1–50 transactions. */
const nonEmptyTransactionArrayArb = fc.array(transactionArb, {
  minLength: 1,
  maxLength: 50,
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Computes the expected category totals for a given transactions array using
 * a straightforward reference implementation (independent of app.js).
 */
function expectedTotals(txs) {
  const result = {};
  for (const tx of txs) {
    result[tx.category] = (result[tx.category] || 0) + tx.amount;
  }
  return result;
}

// ─── Property tests ───────────────────────────────────────────────────────────

describe("Property 6: Chart data reflects only present categories with correct proportions", () => {
  /**
   * Validates: Requirements 4.1
   *
   * For any array of transactions, computeCategoryTotals must return keys
   * matching exactly the set of categories present in the array — no more,
   * no fewer.
   */
  test(
    "computeCategoryTotals returns only the categories present in the transactions array",
    () => {
      fc.assert(
        fc.property(transactionArrayArb, (txs) => {
          const { computeCategoryTotals } = createHarness();

          const totals = computeCategoryTotals(txs);
          const returnedKeys = Object.keys(totals).sort();
          const presentCategories = [...new Set(txs.map((t) => t.category))].sort();

          return (
            returnedKeys.length === presentCategories.length &&
            returnedKeys.every((k, i) => k === presentCategories[i])
          );
        }),
        { numRuns: 200, verbose: true }
      );
    }
  );

  /**
   * Validates: Requirements 4.1, 4.2
   *
   * For any array of transactions, each category's value in the result must
   * equal the sum of amounts for that category.
   */
  test(
    "each category value equals the sum of amounts for that category",
    () => {
      fc.assert(
        fc.property(nonEmptyTransactionArrayArb, (txs) => {
          const { computeCategoryTotals } = createHarness();

          const totals   = computeCategoryTotals(txs);
          const expected = expectedTotals(txs);

          return Object.keys(expected).every(
            (cat) => Math.abs(totals[cat] - expected[cat]) < 1e-9
          );
        }),
        { numRuns: 200, verbose: true }
      );
    }
  );

  /**
   * Validates: Requirements 4.2
   *
   * For any non-empty array of transactions, the sum of all category values
   * must equal the total spending (sum of all transaction amounts).
   */
  test(
    "all category values sum to the total spending",
    () => {
      fc.assert(
        fc.property(nonEmptyTransactionArrayArb, (txs) => {
          const { computeCategoryTotals } = createHarness();

          const totals       = computeCategoryTotals(txs);
          const categorySum  = Object.values(totals).reduce((s, v) => s + v, 0);
          const totalSpending = txs.reduce((s, t) => s + t.amount, 0);

          return Math.abs(categorySum - totalSpending) < 1e-9;
        }),
        { numRuns: 200, verbose: true }
      );
    }
  );

  /**
   * Validates: Requirements 4.1
   *
   * When the transactions array is empty, computeCategoryTotals must return
   * an empty object (no categories present).
   */
  test(
    "computeCategoryTotals returns an empty object for an empty transactions array",
    () => {
      const { computeCategoryTotals } = createHarness();

      const totals = computeCategoryTotals([]);

      expect(Object.keys(totals)).toHaveLength(0);
    }
  );

  /**
   * Validates: Requirements 4.1, 4.2
   *
   * Combined property: for any transactions array, the result must
   * simultaneously have the correct keys and correct per-category sums.
   */
  test(
    "computeCategoryTotals has correct keys and correct per-category sums simultaneously",
    () => {
      fc.assert(
        fc.property(transactionArrayArb, (txs) => {
          const { computeCategoryTotals } = createHarness();

          const totals   = computeCategoryTotals(txs);
          const expected = expectedTotals(txs);

          const returnedKeys  = Object.keys(totals).sort();
          const expectedKeys  = Object.keys(expected).sort();

          // Keys must match exactly.
          if (returnedKeys.length !== expectedKeys.length) return false;
          if (!returnedKeys.every((k, i) => k === expectedKeys[i])) return false;

          // Each value must match the expected sum.
          return expectedKeys.every(
            (cat) => Math.abs(totals[cat] - expected[cat]) < 1e-9
          );
        }),
        { numRuns: 200, verbose: true }
      );
    }
  );

  /**
   * Validates: Requirements 4.1, 4.2
   *
   * computeCategoryTotals must be pure and idempotent: calling it twice with
   * the same array must produce deeply equal results.
   */
  test(
    "computeCategoryTotals is pure — calling it twice with the same input yields equal results",
    () => {
      fc.assert(
        fc.property(transactionArrayArb, (txs) => {
          const { computeCategoryTotals } = createHarness();

          const first  = computeCategoryTotals(txs);
          const second = computeCategoryTotals(txs);

          const firstKeys  = Object.keys(first).sort();
          const secondKeys = Object.keys(second).sort();

          if (firstKeys.length !== secondKeys.length) return false;
          if (!firstKeys.every((k, i) => k === secondKeys[i])) return false;

          return firstKeys.every(
            (cat) => Math.abs(first[cat] - second[cat]) < 1e-9
          );
        }),
        { numRuns: 100, verbose: true }
      );
    }
  );
});
