# Design Document — Expense & Budget Visualizer

## Overview

The Expense & Budget Visualizer is a single-page, client-side web application built with plain HTML5, CSS3, and vanilla JavaScript (ES6+). It lets users record expense transactions, view a running total balance, browse a scrollable transaction history, and see a Chart.js pie chart of spending by category. All data is persisted in the browser via the LocalStorage API — there is no backend, no build step, and no external dependencies beyond the Chart.js CDN.

The entire application lives in three files:

| File | Role |
|---|---|
| `index.html` | All markup and the Chart.js CDN `<script>` tag |
| `css/styles.css` | All visual styles, responsive layout |
| `js/app.js` | All application logic, organized into five layers |

### Design Goals

- **Zero-dependency runtime**: no npm, no bundler, no transpiler. The page opens directly in a browser.
- **Single source of truth**: one in-memory `transactions` array, always in sync with LocalStorage and the DOM.
- **Synchronous UI updates**: every mutation (add / delete) writes to LocalStorage and re-renders all three UI components (list, balance, chart) in the same call stack, keeping the UI consistent at all times.
- **Graceful degradation**: if LocalStorage is unavailable or corrupt, the app starts with an empty state and shows a non-blocking warning.

---

## Architecture

The application follows a simple unidirectional data flow:

```
User Action
    │
    ▼
Event Listener  ──►  Validation
    │                    │ (error) ──► Inline error message
    │ (valid)
    ▼
State Mutation  ──►  Persistence (LocalStorage write)
    │
    ▼
DOM Render  ──►  Transaction List
            ──►  Balance Display
            ──►  Chart (Chart.js)
```

There is no virtual DOM, no reactive framework, and no module system. All five layers are plain functions defined in `js/app.js` and wired together after `DOMContentLoaded`.

### Layer Responsibilities

| Layer | Location in app.js | Responsibility |
|---|---|---|
| State | Top-level `let transactions = []` | Single in-memory array; only mutated by add/delete helpers |
| Persistence | `loadTransactions()`, `saveTransactions()` | Read/write JSON to LocalStorage with try/catch |
| Validation | `validateForm(name, amount)` | Pure functions; return `{ valid, errors }` |
| DOM Manipulation | `renderAll()`, `renderList()`, `renderBalance()`, `renderChart()` | Idempotent render functions; always rebuild from current state |
| Event Listeners | `initEventListeners()` called inside `DOMContentLoaded` | Wire form submit, list click-delegation for delete |

---

## Components and Interfaces

### HTML Structure (`index.html`)

```
<body>
  <header>
    <h1>Expense & Budget Visualizer</h1>
    <div id="balance-display">          <!-- Balance_Display -->
      Total: <span id="balance-amount">$0.00</span>
    </div>
  </header>

  <main>
    <section id="form-section">        <!-- Input_Form -->
      <form id="transaction-form">
        <input  id="item-name"   type="text"   placeholder="Item name" />
        <input  id="item-amount" type="number" placeholder="Amount"    />
        <select id="item-category">
          <option value="">Select category</option>
          <option value="Food">Food</option>
          <option value="Transport">Transport</option>
          <option value="Fun">Fun</option>
        </select>
        <button type="submit">Add Transaction</button>
        <div id="form-errors" aria-live="polite"></div>
      </form>
    </section>

    <section id="list-section">        <!-- Transaction_List -->
      <ul id="transaction-list"></ul>
    </section>

    <section id="chart-section">       <!-- Chart -->
      <canvas id="spending-chart"></canvas>
      <p id="chart-placeholder" hidden>No data available.</p>
    </section>
  </main>

  <div id="storage-warning" hidden aria-live="polite">
    LocalStorage is unavailable. Data will not be saved.
  </div>

  <script src="https://cdn.jsdelivr.net/npm/chart.js"></script>
  <script src="js/app.js"></script>
</body>
```

### JavaScript Public Interface (`js/app.js`)

All functions are module-level (no ES module `export`). The public surface used by event listeners:

```
// State
let transactions = [];          // [{ id, name, amount, category }]

// Persistence
function loadTransactions()     // → void  (populates transactions, shows warning on error)
function saveTransactions()     // → void  (writes JSON to LocalStorage, silent on error)

// Validation
function validateForm(name, amount, category)
                                // → { valid: boolean, errors: string[] }

// DOM Manipulation
function renderAll()            // calls renderList + renderBalance + renderChart
function renderList()           // rebuilds #transaction-list from transactions[]
function renderBalance()        // updates #balance-amount text
function renderChart()          // updates or creates Chart.js instance on #spending-chart

// Helpers
function addTransaction(name, amount, category)   // mutate + save + renderAll
function deleteTransaction(id)                    // mutate + save + renderAll
function formatCurrency(amount)                   // → "$12.50"
function generateId()                             // → unique string (Date.now + random)

// Bootstrap
function initEventListeners()   // called once inside DOMContentLoaded
```

### Chart.js Integration

A single `Chart` instance is created on first render and stored in a module-level variable `let chartInstance = null`. On subsequent renders, `chartInstance.data` is updated and `chartInstance.update()` is called rather than destroying and recreating the chart. This avoids animation flicker and memory leaks.

```js
// Pseudocode
function renderChart() {
  const totals = computeCategoryTotals(transactions); // { Food: n, Transport: n, Fun: n }
  if (transactions.length === 0) {
    // show placeholder, hide canvas
    return;
  }
  if (!chartInstance) {
    chartInstance = new Chart(ctx, { type: 'pie', data: buildChartData(totals), options });
  } else {
    chartInstance.data = buildChartData(totals);
    chartInstance.update();
  }
}
```

---

## Data Models

### Transaction Object

```js
{
  id:       string,   // unique identifier, e.g. "1718000000000_4f2a"
  name:     string,   // item name, non-empty, trimmed
  amount:   number,   // positive float, e.g. 12.50
  category: string    // one of: "Food" | "Transport" | "Fun"
}
```

### LocalStorage Schema

- **Key**: `"expense_transactions"`
- **Value**: JSON-serialized array of Transaction objects

```json
[
  { "id": "1718000000000_4f2a", "name": "Lunch", "amount": 12.50, "category": "Food" },
  { "id": "1718000001000_9c3b", "name": "Bus",   "amount":  2.00, "category": "Transport" }
]
```

On `loadTransactions()`, the value is parsed with `JSON.parse`. If the key is absent, an empty array is used. If parsing throws, the app falls back to `[]` and shows the storage warning.

### Validation Rules

| Field | Rule | Error message |
|---|---|---|
| Item Name | Non-empty after trim | "Item name is required." |
| Amount | Numeric and > 0 | "Amount must be a positive number." |
| Category | One of Food / Transport / Fun | "Please select a category." |

### Category Totals (derived, not stored)

```js
// Computed on every renderChart() call
function computeCategoryTotals(transactions) {
  return transactions.reduce((acc, t) => {
    acc[t.category] = (acc[t.category] || 0) + t.amount;
    return acc;
  }, {});
}
```

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Valid transaction submission updates state and resets the form

*For any* valid transaction (non-empty name, positive numeric amount, valid category), calling `addTransaction(name, amount, category)` should increase `transactions.length` by exactly 1, the new transaction should appear in the rendered list with its name, amount, and category, the balance display should reflect the updated sum, and all form fields should be reset to their default empty/placeholder state.

**Validates: Requirements 1.3, 1.6**

---

### Property 2: Validation rejects any combination of invalid inputs

*For any* combination of form field values where at least one field is empty/whitespace, the amount is non-positive or non-numeric, or the category is not one of the valid options, `validateForm(name, amount, category)` should return `{ valid: false }` with a non-empty `errors` array, and no transaction should be added to the state.

**Validates: Requirements 1.4, 1.5**

---

### Property 3: Transaction list renders all transactions with required fields and delete buttons

*For any* non-empty array of transactions, `renderList()` should produce exactly one list item per transaction, each containing the transaction's item name, formatted amount, category, and a delete button element.

**Validates: Requirements 2.1, 2.3**

---

### Property 4: Deleting a transaction removes it from state and all UI components

*For any* transaction present in the `transactions` array, calling `deleteTransaction(id)` should remove exactly that transaction from the array, remove its corresponding list item from the rendered DOM, and update the balance display and chart to reflect the new state.

**Validates: Requirements 2.4**

---

### Property 5: Balance display shows correctly formatted sum for any transaction set

*For any* array of transactions with known amounts, `renderBalance()` should update the balance display to show the exact sum of all amounts formatted as a currency string with a currency symbol and two decimal places (e.g., `$12.50`). When the array is empty, the display should show `$0.00`.

**Validates: Requirements 3.2, 3.5**

---

### Property 6: Chart data reflects only present categories with correct proportions

*For any* array of transactions, `computeCategoryTotals(transactions)` should return an object containing only the categories that appear in the array, and each category's value should equal the sum of amounts for that category. The proportions passed to Chart.js should sum to the total spending.

**Validates: Requirements 4.1, 4.2**

---

### Property 7: Any mutation persists to LocalStorage before render completes

*For any* valid transaction addition or deletion, `saveTransactions()` should be called with the updated array before `renderAll()` is invoked, ensuring LocalStorage always reflects the current state at the time the UI updates.

**Validates: Requirements 5.1, 5.2**

---

### Property 8: LocalStorage round-trip preserves all transaction data

*For any* array of transaction objects, serializing the array to LocalStorage via `saveTransactions()` and then reading it back via `loadTransactions()` should produce an array that is deeply equal to the original — preserving all `id`, `name`, `amount`, and `category` fields for every transaction.

**Validates: Requirements 5.3**

---

## Error Handling

### LocalStorage Unavailability

`loadTransactions()` wraps all LocalStorage access in a `try/catch`. If `localStorage.getItem` throws (e.g., storage quota exceeded, private browsing restrictions) or `JSON.parse` throws (corrupt data), the function:
1. Sets `transactions = []`
2. Makes the `#storage-warning` element visible (it is `hidden` by default)
3. Does **not** throw — the app continues normally with an empty state

`saveTransactions()` also wraps its write in a `try/catch` and silently swallows errors. This is acceptable because a failed write is non-fatal; the in-memory state remains correct for the current session.

### Form Validation Errors

Validation errors are displayed inline in the `#form-errors` div, which has `aria-live="polite"` so screen readers announce new errors. The div is cleared on every new submission attempt before re-validating. Errors are shown as a list of human-readable messages (see Validation Rules table in Data Models).

### Chart.js Unavailability

If the Chart.js CDN script fails to load, `window.Chart` will be `undefined`. `renderChart()` guards against this with a check before instantiating:

```js
if (typeof Chart === 'undefined') {
  // show a fallback message in #chart-section
  return;
}
```

### Empty State Handling

- **Transaction list**: when `transactions.length === 0`, `renderList()` inserts a single `<li>` with the empty-state message instead of iterating.
- **Balance**: `renderBalance()` always computes the sum; with an empty array `reduce` returns `0`, which formats as `$0.00`.
- **Chart**: when `transactions.length === 0`, `renderChart()` hides the `<canvas>` and shows `#chart-placeholder`. If a `chartInstance` exists from a previous state, it is destroyed before hiding.

---
