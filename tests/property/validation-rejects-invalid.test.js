/**
 * Property 2: Validation rejects any combination of invalid inputs
 *
 * For any combination of form field values where at least one field is
 * empty/whitespace, the amount is non-positive or non-numeric, or the
 * category is not one of the valid options, `validateForm(name, amount,
 * category)` must return `{ valid: false }` with a non-empty `errors` array.
 *
 * Validates: Requirements 1.4, 1.5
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
// Evaluates app.js in an isolated vm context and exposes `validateForm` so
// each test run is fully independent.

function createHarness() {
  const store = new Map();
  const localStorageMock = {
    getItem(key) { return store.has(key) ? store.get(key) : null; },
    setItem(key, value) { store.set(key, String(value)); },
    removeItem(key) { store.delete(key); },
    clear() { store.clear(); },
  };

  const documentMock = {
    getElementById(_id) { return { hidden: true }; },
  };

  const harness = `
${APP_SOURCE}

self.__validateForm = validateForm;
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

  return { validateForm: sandbox.__validateForm };
}

// ─── Arbitraries ─────────────────────────────────────────────────────────────

const VALID_CATEGORIES = ["Food", "Transport", "Fun"];

/** A name that is empty or whitespace-only. */
const invalidNameArb = fc.oneof(
  fc.constant(""),
  fc.constant("   "),
  fc.stringOf(fc.constantFrom(" ", "\t", "\n"), { minLength: 1, maxLength: 10 })
);

/** A valid non-empty name. */
const validNameArb = fc
  .string({ minLength: 1, maxLength: 100 })
  .filter((s) => s.trim().length > 0);

/** An amount that is non-positive or non-numeric. */
const invalidAmountArb = fc.oneof(
  fc.constant(""),
  fc.constant("abc"),
  fc.constant(null),
  fc.constant(undefined),
  fc.constant("0"),
  fc.constant(0),
  fc.double({ max: 0, noNaN: true, noDefaultInfinity: true }),
  fc.constant(-1),
  fc.constant(NaN),
  fc.constant("not-a-number"),
);

/** A valid positive numeric amount. */
const validAmountArb = fc.double({
  min: 0.01,
  max: 1_000_000,
  noNaN: true,
  noDefaultInfinity: true,
});

/** A category that is not one of the three valid options. */
const invalidCategoryArb = fc.oneof(
  fc.constant(""),
  fc.constant("food"),          // wrong case
  fc.constant("transport"),
  fc.constant("fun"),
  fc.constant("Other"),
  fc.constant("FOOD"),
  fc.string({ minLength: 0, maxLength: 20 }).filter(
    (s) => !VALID_CATEGORIES.includes(s)
  )
);

/** A valid category. */
const validCategoryArb = fc.constantFrom(...VALID_CATEGORIES);

// ─── Property tests ───────────────────────────────────────────────────────────

describe("Property 2: Validation rejects any combination of invalid inputs", () => {
  /**
   * Validates: Requirements 1.4, 1.5
   *
   * When the name is empty/whitespace, validateForm must return
   * { valid: false } with a non-empty errors array.
   */
  test("rejects empty or whitespace-only name", () => {
    fc.assert(
      fc.property(
        invalidNameArb,
        validAmountArb,
        validCategoryArb,
        (name, amount, category) => {
          const { validateForm } = createHarness();
          const result = validateForm(name, amount, category);
          return result.valid === false && result.errors.length > 0;
        }
      ),
      { numRuns: 200, verbose: true }
    );
  });

  /**
   * Validates: Requirements 1.5
   *
   * When the amount is non-positive or non-numeric, validateForm must return
   * { valid: false } with a non-empty errors array.
   */
  test("rejects non-positive or non-numeric amount", () => {
    fc.assert(
      fc.property(
        validNameArb,
        invalidAmountArb,
        validCategoryArb,
        (name, amount, category) => {
          const { validateForm } = createHarness();
          const result = validateForm(name, amount, category);
          return result.valid === false && result.errors.length > 0;
        }
      ),
      { numRuns: 200, verbose: true }
    );
  });

  /**
   * Validates: Requirements 1.4
   *
   * When the category is not one of Food / Transport / Fun, validateForm must
   * return { valid: false } with a non-empty errors array.
   */
  test("rejects invalid category", () => {
    fc.assert(
      fc.property(
        validNameArb,
        validAmountArb,
        invalidCategoryArb,
        (name, amount, category) => {
          const { validateForm } = createHarness();
          const result = validateForm(name, amount, category);
          return result.valid === false && result.errors.length > 0;
        }
      ),
      { numRuns: 200, verbose: true }
    );
  });

  /**
   * Validates: Requirements 1.4, 1.5
   *
   * When all three fields are invalid simultaneously, validateForm must still
   * return { valid: false } with a non-empty errors array.
   */
  test("rejects all-invalid combination", () => {
    fc.assert(
      fc.property(
        invalidNameArb,
        invalidAmountArb,
        invalidCategoryArb,
        (name, amount, category) => {
          const { validateForm } = createHarness();
          const result = validateForm(name, amount, category);
          return result.valid === false && result.errors.length > 0;
        }
      ),
      { numRuns: 200, verbose: true }
    );
  });

  /**
   * Validates: Requirements 1.4, 1.5
   *
   * Positive case: when all three fields are valid, validateForm must return
   * { valid: true, errors: [] }.
   */
  test("accepts all-valid inputs", () => {
    fc.assert(
      fc.property(
        validNameArb,
        validAmountArb,
        validCategoryArb,
        (name, amount, category) => {
          const { validateForm } = createHarness();
          const result = validateForm(name, amount, category);
          return result.valid === true && result.errors.length === 0;
        }
      ),
      { numRuns: 200, verbose: true }
    );
  });
});
