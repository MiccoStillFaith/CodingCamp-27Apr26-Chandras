# Implementation Plan: Expense & Budget Visualizer

## Overview

Build the complete single-page expense tracker in three files: `index.html`, `css/styles.css`, and `js/app.js`. The implementation follows a bottom-up approach — HTML structure first, then CSS layout and styles, then JavaScript layers in dependency order (state → persistence → validation → DOM → event wiring). Each step produces a runnable, incrementally more complete application.

## Tasks

- [x] 1. Create `index.html` with full page structure
  - Create `index.html` at the project root
  - Add `<header>` containing the app title `<h1>` and the `#balance-display` / `#balance-amount` elements
  - Add `<main>` with three `<section>` elements: `#form-section`, `#list-section`, `#chart-section`
  - Inside `#form-section`, add `<form id="transaction-form">` with `#item-name` (text), `#item-amount` (number), `#item-category` (select with Food / Transport / Fun options), the "Add Transaction" submit button, and `#form-errors` div with `aria-live="polite"`
  - Inside `#list-section`, add `<ul id="transaction-list"></ul>`
  - Inside `#chart-section`, add `<canvas id="spending-chart"></canvas>` and `<p id="chart-placeholder" hidden>No data available.</p>`
  - Add `<div id="storage-warning" hidden aria-live="polite">` below `<main>`
  - Add the Chart.js CDN `<script>` tag (`https://cdn.jsdelivr.net/npm/chart.js`) followed by `<script src="js/app.js"></script>` at the end of `<body>`
  - Add standard `<meta charset>`, `<meta name="viewport">`, and `<link rel="stylesheet" href="css/styles.css">` in `<head>`
  - _Requirements: 1.1, 1.2, 2.1, 2.3, 3.1, 4.1, 4.5, 4.6, 6.2, 6.3_

- [x] 2. Create `css/styles.css` with layout and visual styles
  - [x] 2.1 Implement base reset, typography, and CSS custom properties
    - Create `css/styles.css`
    - Add a minimal box-sizing reset and base font styles
    - Define CSS custom properties for colors, spacing, and border-radius
    - _Requirements: 6.1, 6.3_

  - [x] 2.2 Implement responsive page layout
    - Style `<header>` to be sticky/fixed at the top and always visible without scrolling
    - Style `<main>` with a responsive single-column layout that works from 320px to 1920px
    - Ensure no horizontal scrolling or content overflow at any viewport width in that range
    - _Requirements: 3.1, 6.1_

  - [x] 2.3 Style the Input Form section
    - Style `#form-section` and `#transaction-form` fields (text input, number input, select, submit button) with clear visual affordances
    - Style `#form-errors` to display inline error messages visibly (e.g., red text)
    - Ensure form fields and button have visible focus indicators for keyboard navigation
    - _Requirements: 1.1, 1.2, 1.4, 1.5, 6.2_

  - [x] 2.4 Style the Transaction List section
    - Style `#list-section` with a fixed max-height and `overflow-y: auto` so it scrolls when entries exceed the visible area
    - Style each transaction list item to display item name, amount, category, and delete button in a readable row layout
    - Style the empty-state message to be visually distinct
    - _Requirements: 2.1, 2.2, 2.3, 2.5_

  - [x] 2.5 Style the Chart section and storage warning
    - Style `#chart-section` so the `<canvas>` is appropriately sized and centered
    - Style `#chart-placeholder` to be visible when shown
    - Style `#storage-warning` to appear as a non-blocking banner (e.g., top or bottom of page) when shown
    - _Requirements: 4.5, 5.4_

- [x] 3. Implement `js/app.js` — State and Persistence layers
  - Create `js/app.js`
  - Declare the module-level `let transactions = []` array and `let chartInstance = null`
  - Implement `generateId()` returning a unique string using `Date.now()` and a random suffix
  - Implement `loadTransactions()`: read `"expense_transactions"` from `localStorage`, parse JSON into `transactions`, fall back to `[]` on any error, and make `#storage-warning` visible on error
  - Implement `saveTransactions()`: serialize `transactions` to JSON and write to `localStorage` under `"expense_transactions"`, silently swallowing errors
  - _Requirements: 5.1, 5.2, 5.3, 5.4_

  - [x] 3.1 Write property test for LocalStorage round-trip (Property 8)
    - **Property 8: LocalStorage round-trip preserves all transaction data**
    - For any array of transaction objects, `saveTransactions()` followed by `loadTransactions()` should produce an array deeply equal to the original, preserving all `id`, `name`, `amount`, and `category` fields
    - **Validates: Requirements 5.3**

- [x] 4. Implement `js/app.js` — Validation layer
  - Implement `validateForm(name, amount, category)` as a pure function returning `{ valid: boolean, errors: string[] }`
  - Apply rules: name non-empty after trim → `"Item name is required."`; amount numeric and > 0 → `"Amount must be a positive number."`; category one of Food/Transport/Fun → `"Please select a category."`
  - Return `{ valid: true, errors: [] }` only when all three fields pass
  - _Requirements: 1.4, 1.5_

  - [x] 4.1 Write property test for validation rejecting invalid inputs (Property 2)
    - **Property 2: Validation rejects any combination of invalid inputs**
    - For any combination where at least one field is empty/whitespace, amount is non-positive or non-numeric, or category is not a valid option, `validateForm` must return `{ valid: false }` with a non-empty `errors` array
    - **Validates: Requirements 1.4, 1.5**

- [x] 5. Implement `js/app.js` — DOM Manipulation layer
  - [x] 5.1 Implement `formatCurrency(amount)` and `renderBalance()`
    - Implement `formatCurrency(amount)` returning a string like `"$12.50"` (currency symbol + two decimal places)
    - Implement `renderBalance()` to sum all `transactions` amounts and set `#balance-amount` text content using `formatCurrency`; display `$0.00` when the array is empty
    - _Requirements: 3.2, 3.3, 3.4, 3.5_

  - [x] 5.2 Write property test for balance display (Property 5)
    - **Property 5: Balance display shows correctly formatted sum for any transaction set**
    - For any array of transactions with known amounts, `renderBalance()` should update `#balance-amount` to the exact sum formatted as `$X.XX`; empty array → `$0.00`
    - **Validates: Requirements 3.2, 3.5**

  - [x] 5.3 Implement `renderList()`
    - Implement `renderList()` to clear `#transaction-list` and rebuild it from `transactions`
    - Each `<li>` must show item name, formatted amount, category, and a delete `<button>` with a `data-id` attribute set to the transaction's `id`
    - When `transactions` is empty, insert a single `<li>` with the empty-state message
    - _Requirements: 2.1, 2.3, 2.5_

  - [x] 5.4 Write property test for list rendering (Property 3)
    - **Property 3: Transaction list renders all transactions with required fields and delete buttons**
    - For any non-empty array of transactions, `renderList()` should produce exactly one `<li>` per transaction, each containing the item name, formatted amount, category, and a delete button
    - **Validates: Requirements 2.1, 2.3**

  - [x] 5.5 Implement `computeCategoryTotals(transactions)` and `renderChart()`
    - Implement `computeCategoryTotals(transactions)` using `reduce` to return an object with only the categories present in the array, each mapped to the sum of amounts for that category
    - Implement `renderChart()`: when `transactions` is empty, destroy any existing `chartInstance`, hide `<canvas>`, and show `#chart-placeholder`; guard against `typeof Chart === 'undefined'` and show a fallback message if Chart.js is unavailable
    - When transactions exist, build chart data from `computeCategoryTotals`, create a new `Chart` instance if `chartInstance` is null, otherwise update `chartInstance.data` and call `chartInstance.update()`
    - Configure the pie chart to label each segment with category name and percentage
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6_

  - [x] 5.6 Write property test for chart category totals (Property 6)
    - **Property 6: Chart data reflects only present categories with correct proportions**
    - For any array of transactions, `computeCategoryTotals` should return keys matching only the categories present, with each value equal to the sum of amounts for that category, and all values summing to total spending
    - **Validates: Requirements 4.1, 4.2**

  - [x] 5.7 Implement `renderAll()`
    - Implement `renderAll()` as a single call that invokes `renderList()`, `renderBalance()`, and `renderChart()` in sequence
    - _Requirements: 1.3, 2.4, 3.3, 3.4, 4.3, 4.4_

- [x] 6. Implement `js/app.js` — State mutation helpers
  - [x] 6.1 Implement `addTransaction(name, amount, category)`
    - Build a new transaction object using `generateId()`, the trimmed name, parsed numeric amount, and category
    - Push it onto `transactions`, call `saveTransactions()`, then call `renderAll()`
    - _Requirements: 1.3, 5.1_

  - [x] 6.2 Write property test for valid transaction add (Property 1)
    - **Property 1: Valid transaction submission updates state and resets the form**
    - For any valid (name, amount, category), `addTransaction` should increase `transactions.length` by exactly 1, the new entry should appear in the rendered list with correct fields, and the balance should reflect the updated sum
    - **Validates: Requirements 1.3, 1.6**

  - [x] 6.3 Implement `deleteTransaction(id)`
    - Filter `transactions` to remove the entry with the matching `id`
    - Call `saveTransactions()`, then call `renderAll()`
    - _Requirements: 2.4, 5.2_

  - [x] 6.4 Write property test for delete (Property 4)
    - **Property 4: Deleting a transaction removes it from state and all UI components**
    - For any transaction present in `transactions`, `deleteTransaction(id)` should remove exactly that entry from the array, remove its `<li>` from the DOM, and update balance and chart to reflect the new state
    - **Validates: Requirements 2.4**

  - [x] 6.5 Write property test for persistence ordering (Property 7)
    - **Property 7: Any mutation persists to LocalStorage before render completes**
    - For any valid add or delete, `saveTransactions()` should be called with the updated array before `renderAll()` is invoked
    - **Validates: Requirements 5.1, 5.2**

- [x] 7. Checkpoint — Core logic complete
  - Verify that `loadTransactions`, `saveTransactions`, `validateForm`, `addTransaction`, `deleteTransaction`, `renderList`, `renderBalance`, and `renderChart` are all implemented and wired to the correct DOM element IDs from `index.html`
  - Ensure all tests pass, ask the user if questions arise.

- [x] 8. Implement `js/app.js` — Event listeners and bootstrap
  - Implement `initEventListeners()`:
    - Attach a `submit` listener on `#transaction-form`: call `validateForm`, display errors in `#form-errors` if invalid, otherwise call `addTransaction` and reset the form (`form.reset()`)
    - Attach a `click` listener on `#transaction-list` using event delegation: if `event.target` has a `data-id` attribute, call `deleteTransaction(event.target.dataset.id)`
  - Inside a `DOMContentLoaded` listener: call `loadTransactions()`, `renderAll()`, then `initEventListeners()`
  - Ensure form reset clears all fields to their default empty/placeholder state after a successful add
  - _Requirements: 1.3, 1.4, 1.5, 1.6, 2.4, 6.2, 6.5_

- [x] 9. Final checkpoint — Full integration
  - Open `index.html` directly in a browser (no server needed) and verify:
    - The balance display is visible at the top without scrolling
    - Adding a valid transaction updates the list, balance, and chart immediately
    - Validation errors appear inline for empty fields and invalid amounts
    - Deleting a transaction updates all three UI components
    - Refreshing the page restores all transactions from LocalStorage
    - The transaction list scrolls when entries overflow the visible area
    - The chart placeholder appears when no transactions exist
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation at logical boundaries
- Property tests (Properties 1–8) validate universal correctness guarantees; unit tests validate specific edge cases
- All three files (`index.html`, `css/styles.css`, `js/app.js`) must be created — no subdirectories, no build artifacts, no package.json
