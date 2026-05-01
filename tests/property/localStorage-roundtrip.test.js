/**
 * Property 8: LocalStorage round-trip preserves all transaction data
 *
 * For any array of transaction objects, `saveTransactions()` followed by
 * `loadTransactions()` should produce an array deeply equal to the original,
 * preserving all `id`, `name`, `amount`, and `category` fields.
 *
 * Validates: Requirements 5.3
 */

"use strict";

const fc = require("fast-check");
const fs = require("fs");
const path = require("path");

// ─── Read app source once ─────────────────────────────────────────────────────

const APP_SOURCE = fs.readFileSync(
  path.resolve(__dirname, "../../js/app.js"),
  "utf8"
);

// ─── Test harness factory ─────────────────────────────────────────────────────
//
// We cannot easily mutate a `let` binding declared inside a vm context from
// outside. Instead we wrap the app source in a thin harness that exposes
// getter/setter helpers for `transactions` and re-evaluate it fresh for each
// test run to guarantee full isolation.

function createHarness() {
  // In-memory localStorage mock.
  const store = new Map();
  const localStorageMock = {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(key, String(value));
    },
    removeItem(key) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
  };

  // Minimal document mock — loadTransactions only needs getElementById for the
  // storage-warning banner, which we don't assert on in these tests.
  const documentMock = {
    getElementById(_id) {
      return { hidden: true };
    },
  };

  // Wrap the app source so we can read/write the `transactions` let-binding
  // from outside the closure via helper functions attached to `self`.
  const harness = `
${APP_SOURCE}

// Expose the mutable binding through the sandbox object.
self.__getTransactions = function() { return transactions; };
self.__setTransactions = function(arr) { transactions = arr; };
self.__saveTransactions = saveTransactions;
self.__loadTransactions = loadTransactions;
`;

  const vm = require("vm");
  const sandbox = {
    self: {},          // harness attaches helpers here
    localStorage: localStorageMock,
    document: documentMock,
    console,
    Math,
    Date,
    JSON,
  };
  // Make `self` the sandbox itself so property assignments reach the context.
  sandbox.self = sandbox;

  vm.createContext(sandbox);
  vm.runInContext(harness, sandbox);

  return {
    saveTransactions: sandbox.__saveTransactions,
    loadTransactions: sandbox.__loadTransactions,
    getTransactions: sandbox.__getTransactions,
    setTransactions: sandbox.__setTransactions,
  };
}

// ─── Arbitraries ─────────────────────────────────────────────────────────────

/** Valid category values as defined in the data model. */
const categoryArb = fc.constantFrom("Food", "Transport", "Fun");

/**
 * Arbitrary for a single transaction object matching the data model:
 *   { id: string, name: string, amount: number, category: string }
 *
 * - `id`       : non-empty hex string (simulates generateId output)
 * - `name`     : non-empty printable string (trimmed)
 * - `amount`   : positive finite double (> 0, JSON-serializable)
 * - `category` : one of "Food" | "Transport" | "Fun"
 */
const transactionArb = fc.record({
  id: fc
    .hexaString({ minLength: 1, maxLength: 20 })
    .map((s) => `${Date.now()}_${s}`),
  name: fc
    .string({ minLength: 1, maxLength: 100 })
    .filter((s) => s.trim().length > 0)
    .map((s) => s.trim()),
  amount: fc.double({
    min: 0.01,
    max: 1_000_000,
    noNaN: true,
    noDefaultInfinity: true,
  }),
  category: categoryArb,
});

/** Arbitrary for an array of 0–50 transactions. */
const transactionArrayArb = fc.array(transactionArb, {
  minLength: 0,
  maxLength: 50,
});

// ─── Property tests ───────────────────────────────────────────────────────────

describe("Property 8: LocalStorage round-trip preserves all transaction data", () => {
  /**
   * Validates: Requirements 5.3
   *
   * For any array of transaction objects, saveTransactions() followed by
   * loadTransactions() must produce an array deeply equal to the original,
   * preserving all id, name, amount, and category fields.
   */
  test(
    "round-trip: saveTransactions then loadTransactions returns deeply equal array",
    () => {
      fc.assert(
        fc.property(transactionArrayArb, (originalTransactions) => {
          // Fresh harness for each run — isolated localStorage and state.
          const { saveTransactions, loadTransactions, setTransactions, getTransactions } =
            createHarness();

          // 1. Set the module-level transactions array to the generated input.
          setTransactions(originalTransactions);

          // 2. Persist to (mock) localStorage.
          saveTransactions();

          // 3. Reset the in-memory array to prove loadTransactions repopulates it.
          setTransactions([]);

          // 4. Load back from (mock) localStorage.
          loadTransactions();

          const loaded = getTransactions();

          // 5. The loaded array must be deeply equal to the original.
          if (loaded.length !== originalTransactions.length) {
            return false;
          }

          for (let i = 0; i < originalTransactions.length; i++) {
            const orig = originalTransactions[i];
            const got = loaded[i];

            if (
              got.id !== orig.id ||
              got.name !== orig.name ||
              got.amount !== orig.amount ||
              got.category !== orig.category
            ) {
              return false;
            }
          }

          return true;
        }),
        {
          numRuns: 200,
          verbose: true,
        }
      );
    }
  );

  test("round-trip: empty array survives save/load cycle", () => {
    const { saveTransactions, loadTransactions, setTransactions, getTransactions } =
      createHarness();

    setTransactions([]);
    saveTransactions();
    // Overwrite in-memory state with stale data to prove load overwrites it.
    setTransactions([{ id: "stale", name: "stale", amount: 1, category: "Food" }]);
    loadTransactions();

    expect(getTransactions()).toEqual([]);
  });

  test("round-trip: single transaction preserves all four fields", () => {
    fc.assert(
      fc.property(transactionArb, (tx) => {
        const { saveTransactions, loadTransactions, setTransactions, getTransactions } =
          createHarness();

        setTransactions([tx]);
        saveTransactions();
        setTransactions([]);
        loadTransactions();

        const loaded = getTransactions();
        if (loaded.length !== 1) return false;

        const got = loaded[0];
        return (
          got.id === tx.id &&
          got.name === tx.name &&
          got.amount === tx.amount &&
          got.category === tx.category
        );
      }),
      { numRuns: 100 }
    );
  });
});
