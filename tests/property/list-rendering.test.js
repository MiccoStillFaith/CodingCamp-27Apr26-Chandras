/**
 * Property 3: Transaction list renders all transactions with required fields and delete buttons
 *
 * For any non-empty array of transactions, `renderList()` should produce
 * exactly one `<li>` per transaction, each containing the item name,
 * formatted amount, category, and a delete button element.
 *
 * Validates: Requirements 2.1, 2.3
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

// ─── Minimal DOM mock ─────────────────────────────────────────────────────────
//
// `renderList` uses:
//   - document.getElementById("transaction-list")  → the <ul> element
//   - document.createElement(tag)                  → creates <li>, <span>, <button>
//   - element.innerHTML = ""                        → clears children
//   - element.appendChild(child)                   → adds a child
//   - element.className = "..."                    → sets class
//   - element.textContent = "..."                  → sets text
//   - element.setAttribute(attr, value)            → sets attribute
//   - element.getAttribute(attr)                   → gets attribute
//
// We build a minimal mock that tracks children in an array so tests can
// inspect the rendered structure without a real browser DOM.

function createMockElement(tag) {
  const element = {
    tagName: tag.toUpperCase(),
    className: "",
    textContent: "",
    innerHTML: "",   // handled via setter below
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
  };

  // Make `innerHTML = ""` clear the children array (renderList uses this to
  // wipe the list before rebuilding it).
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
//   - `renderList`      : the function under test
//   - `formatCurrency`  : the formatting helper (for building expected values)
//   - `setTransactions` : setter for the module-level `transactions` let-binding
//   - `getListElement`  : returns the mocked #transaction-list element

function createHarness() {
  // The mock #transaction-list element — shared across the harness so we can
  // inspect its children after renderList() runs.
  const listElement = createMockElement("ul");

  // Per-element store keyed by id.
  const elements = {
    "transaction-list": listElement,
  };

  const documentMock = {
    getElementById(id) {
      if (Object.prototype.hasOwnProperty.call(elements, id)) {
        return elements[id];
      }
      // Return a no-op element for any other id (e.g. balance-amount).
      return createMockElement("div");
    },

    createElement(tag) {
      return createMockElement(tag);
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

self.__renderList      = renderList;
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
    renderList:      sandbox.__renderList,
    formatCurrency:  sandbox.__formatCurrency,
    setTransactions: sandbox.__setTransactions,
    getTransactions: sandbox.__getTransactions,
    getListElement:  () => listElement,
  };
}

// ─── Arbitraries ─────────────────────────────────────────────────────────────

const categoryArb = fc.constantFrom("Food", "Transport", "Fun");

/**
 * Arbitrary for a single transaction matching the data model.
 * Amounts are integer-cent values to keep formatting predictable.
 */
const transactionArb = fc.record({
  id: fc
    .hexaString({ minLength: 1, maxLength: 16 })
    .map((s) => `${Date.now()}_${s}`),
  name: fc
    .string({ minLength: 1, maxLength: 80 })
    .filter((s) => s.trim().length > 0)
    .map((s) => s.trim()),
  // Integer cents (1–999999) → exact two-decimal formatting.
  amount: fc
    .integer({ min: 1, max: 999999 })
    .map((cents) => cents / 100),
  category: categoryArb,
});

/** Arbitrary for a non-empty array of 1–50 transactions (Property 3 scope). */
const nonEmptyTransactionArrayArb = fc.array(transactionArb, {
  minLength: 1,
  maxLength: 50,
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
 * button element (tagName === "BUTTON").
 */
function containsButton(element) {
  if (element.tagName === "BUTTON") return true;
  return element._children.some((child) => containsButton(child));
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

describe("Property 3: Transaction list renders all transactions with required fields and delete buttons", () => {
  /**
   * Validates: Requirements 2.1, 2.3
   *
   * For any non-empty array of transactions, renderList() must produce
   * exactly one <li> per transaction.
   */
  test(
    "renderList produces exactly one <li> per transaction",
    () => {
      fc.assert(
        fc.property(nonEmptyTransactionArrayArb, (txs) => {
          const { renderList, setTransactions, getListElement } = createHarness();

          setTransactions(txs);
          renderList();

          const listEl = getListElement();
          // All direct children of the <ul> should be <li> elements.
          const liItems = listEl._children.filter((c) => c.tagName === "LI");

          return liItems.length === txs.length;
        }),
        { numRuns: 200, verbose: true }
      );
    }
  );

  /**
   * Validates: Requirements 2.1
   *
   * Each <li> must contain the transaction's item name.
   */
  test(
    "each <li> contains the transaction item name",
    () => {
      fc.assert(
        fc.property(nonEmptyTransactionArrayArb, (txs) => {
          const { renderList, setTransactions, getListElement } = createHarness();

          setTransactions(txs);
          renderList();

          const listEl = getListElement();
          const liItems = listEl._children.filter((c) => c.tagName === "LI");

          return txs.every((tx, i) => containsText(liItems[i], tx.name));
        }),
        { numRuns: 200, verbose: true }
      );
    }
  );

  /**
   * Validates: Requirements 2.1
   *
   * Each <li> must contain the transaction's formatted amount.
   */
  test(
    "each <li> contains the formatted amount",
    () => {
      fc.assert(
        fc.property(nonEmptyTransactionArrayArb, (txs) => {
          const { renderList, formatCurrency, setTransactions, getListElement } =
            createHarness();

          setTransactions(txs);
          renderList();

          const listEl = getListElement();
          const liItems = listEl._children.filter((c) => c.tagName === "LI");

          return txs.every((tx, i) =>
            containsText(liItems[i], formatCurrency(tx.amount))
          );
        }),
        { numRuns: 200, verbose: true }
      );
    }
  );

  /**
   * Validates: Requirements 2.1
   *
   * Each <li> must contain the transaction's category.
   */
  test(
    "each <li> contains the category",
    () => {
      fc.assert(
        fc.property(nonEmptyTransactionArrayArb, (txs) => {
          const { renderList, setTransactions, getListElement } = createHarness();

          setTransactions(txs);
          renderList();

          const listEl = getListElement();
          const liItems = listEl._children.filter((c) => c.tagName === "LI");

          return txs.every((tx, i) => containsText(liItems[i], tx.category));
        }),
        { numRuns: 200, verbose: true }
      );
    }
  );

  /**
   * Validates: Requirements 2.3
   *
   * Each <li> must contain a delete button with the correct data-id attribute.
   */
  test(
    "each <li> contains a delete button with the correct data-id",
    () => {
      fc.assert(
        fc.property(nonEmptyTransactionArrayArb, (txs) => {
          const { renderList, setTransactions, getListElement } = createHarness();

          setTransactions(txs);
          renderList();

          const listEl = getListElement();
          const liItems = listEl._children.filter((c) => c.tagName === "LI");

          return txs.every((tx, i) => containsDeleteButton(liItems[i], tx.id));
        }),
        { numRuns: 200, verbose: true }
      );
    }
  );

  /**
   * Validates: Requirements 2.1, 2.3
   *
   * Combined property: each <li> must simultaneously contain the name,
   * formatted amount, category, and a delete button with the correct data-id.
   */
  test(
    "each <li> contains all required fields and a delete button simultaneously",
    () => {
      fc.assert(
        fc.property(nonEmptyTransactionArrayArb, (txs) => {
          const { renderList, formatCurrency, setTransactions, getListElement } =
            createHarness();

          setTransactions(txs);
          renderList();

          const listEl = getListElement();
          const liItems = listEl._children.filter((c) => c.tagName === "LI");

          if (liItems.length !== txs.length) return false;

          return txs.every((tx, i) => {
            const li = liItems[i];
            return (
              containsText(li, tx.name) &&
              containsText(li, formatCurrency(tx.amount)) &&
              containsText(li, tx.category) &&
              containsDeleteButton(li, tx.id)
            );
          });
        }),
        { numRuns: 200, verbose: true }
      );
    }
  );

  /**
   * Validates: Requirements 2.1, 2.3
   *
   * renderList() must be idempotent: calling it twice with the same
   * transactions array must produce the same number of <li> elements.
   */
  test(
    "renderList is idempotent — calling it twice yields the same number of <li> elements",
    () => {
      fc.assert(
        fc.property(nonEmptyTransactionArrayArb, (txs) => {
          const { renderList, setTransactions, getListElement } = createHarness();

          setTransactions(txs);
          renderList();
          const firstCount = getListElement()._children.filter(
            (c) => c.tagName === "LI"
          ).length;

          renderList();
          const secondCount = getListElement()._children.filter(
            (c) => c.tagName === "LI"
          ).length;

          return firstCount === secondCount && firstCount === txs.length;
        }),
        { numRuns: 100, verbose: true }
      );
    }
  );
});
