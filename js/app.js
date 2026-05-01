// ─── State ───────────────────────────────────────────────────────────────────

let transactions = [];
let chartInstance = null;

// ─── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Returns a unique string identifier composed of the current timestamp and a
 * random 4-character hex suffix, e.g. "1718000000000_4f2a".
 * @returns {string}
 */
function generateId() {
  const suffix = Math.random().toString(16).slice(2, 6);
  return `${Date.now()}_${suffix}`;
}

// ─── Persistence ─────────────────────────────────────────────────────────────

const STORAGE_KEY = "expense_transactions";

/**
 * Reads the transaction list from LocalStorage and populates the module-level
 * `transactions` array.  Falls back to an empty array and shows the
 * `#storage-warning` banner if the key is missing, the value is corrupt, or
 * LocalStorage itself throws (e.g. private-browsing restrictions).
 */
function loadTransactions() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    transactions = raw ? JSON.parse(raw) : [];
  } catch (_err) {
    transactions = [];
    const warning = document.getElementById("storage-warning");
    if (warning) {
      warning.hidden = false;
    }
  }
}

/**
 * Serializes the current `transactions` array to JSON and writes it to
 * LocalStorage under the key `"expense_transactions"`.  Any error (quota
 * exceeded, private-browsing restrictions, etc.) is silently swallowed so
 * that the in-memory state remains usable for the current session.
 */
function saveTransactions() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions));
  } catch (_err) {
    // Silently swallow — a failed write is non-fatal.
  }
}

// ─── Validation ───────────────────────────────────────────────────────────────

const VALID_CATEGORIES = ["Food", "Transport", "Fun"];

/**
 * Validates the three Input_Form fields before a transaction is submitted.
 *
 * Rules:
 *   - name    : non-empty after trim  → "Item name is required."
 *   - amount  : numeric and > 0       → "Amount must be a positive number."
 *   - category: one of Food / Transport / Fun → "Please select a category."
 *
 * @param {string} name
 * @param {string|number} amount
 * @param {string} category
 * @returns {{ valid: boolean, errors: string[] }}
 */
function validateForm(name, amount, category) {
  const errors = [];

  // Rule 1 — Item name must be non-empty after trimming whitespace.
  if (typeof name !== "string" || name.trim().length === 0) {
    errors.push("Item name is required.");
  }

  // Rule 2 — Amount must be numeric and strictly greater than zero.
  const numericAmount = Number(amount);
  if (amount === "" || amount === null || amount === undefined || isNaN(numericAmount) || numericAmount <= 0) {
    errors.push("Amount must be a positive number.");
  }

  // Rule 3 — Category must be one of the three valid options.
  if (!VALID_CATEGORIES.includes(category)) {
    errors.push("Please select a category.");
  }

  return errors.length === 0
    ? { valid: true, errors: [] }
    : { valid: false, errors };
}

// ─── DOM Manipulation ─────────────────────────────────────────────────────────

/**
 * Formats a numeric amount as a USD currency string with two decimal places.
 *
 * @param {number} amount
 * @returns {string}  e.g. "$12.50"
 */
function formatCurrency(amount) {
  return "$" + Number(amount).toFixed(2);
}

/**
 * Computes the sum of all transaction amounts and updates the `#balance-amount`
 * element's text content.  When `transactions` is empty the sum is 0, which
 * renders as "$0.00".
 */
function renderBalance() {
  const total = transactions.reduce((sum, t) => sum + t.amount, 0);
  const el = document.getElementById("balance-amount");
  if (el) {
    el.textContent = formatCurrency(total);
  }
}

/**
 * Clears the `#transaction-list` element and rebuilds it from the current
 * `transactions` array.
 *
 * - When `transactions` is empty, a single empty-state `<li>` is inserted.
 * - Otherwise, one `<li>` is created per transaction containing:
 *     • `.item-name`     — the transaction's item name
 *     • `.item-amount`   — the amount formatted via `formatCurrency()`
 *     • `.item-category` — the category label
 *     • `.delete-btn`    — a button with `data-id` set to the transaction's id
 *
 * Requirements: 2.1, 2.3, 2.5
 */
function renderList() {
  const list = document.getElementById("transaction-list");
  if (!list) return;

  // Clear existing content
  list.innerHTML = "";

  if (transactions.length === 0) {
    const emptyItem = document.createElement("li");
    emptyItem.className = "empty-state";
    emptyItem.textContent = "No transactions recorded yet.";
    list.appendChild(emptyItem);
    return;
  }

  transactions.forEach(function (transaction) {
    const li = document.createElement("li");

    const nameSpan = document.createElement("span");
    nameSpan.className = "item-name";
    nameSpan.textContent = transaction.name;

    const amountSpan = document.createElement("span");
    amountSpan.className = "item-amount";
    amountSpan.textContent = formatCurrency(transaction.amount);

    const categorySpan = document.createElement("span");
    categorySpan.className = "item-category";
    categorySpan.textContent = transaction.category;

    const deleteBtn = document.createElement("button");
    deleteBtn.className = "delete-btn";
    deleteBtn.textContent = "Delete";
    deleteBtn.setAttribute("data-id", transaction.id);

    li.appendChild(nameSpan);
    li.appendChild(amountSpan);
    li.appendChild(categorySpan);
    li.appendChild(deleteBtn);

    list.appendChild(li);
  });
}

// ─── Chart ───────────────────────────────────────────────────────────────────

/**
 * Computes the total spending per category from a transactions array.
 * Only categories that appear in the array are included in the result.
 *
 * @param {Array<{id: string, name: string, amount: number, category: string}>} transactions
 * @returns {Object.<string, number>}  e.g. { Food: 25.50, Transport: 8.00 }
 */
function computeCategoryTotals(transactions) {
  return transactions.reduce(function (acc, t) {
    acc[t.category] = (acc[t.category] || 0) + t.amount;
    return acc;
  }, {});
}

/**
 * Builds the Chart.js `data` object from a category-totals map.
 * Each segment is labelled with the category name; tooltips show the
 * percentage of total spending.
 *
 * @param {Object.<string, number>} totals
 * @returns {{ labels: string[], datasets: Array }}
 */
function buildChartData(totals) {
  const labels = Object.keys(totals);
  const values = labels.map(function (label) { return totals[label]; });
  const total  = values.reduce(function (sum, v) { return sum + v; }, 0);

  return {
    labels: labels,
    datasets: [{
      data: values,
      backgroundColor: [
        "#FF6384",
        "#36A2EB",
        "#FFCE56",
        "#4BC0C0",
        "#9966FF",
        "#FF9F40"
      ]
    }]
  };
}

/**
 * Updates or creates the Chart.js pie chart inside `#spending-chart`.
 *
 * Behaviour:
 *  - If Chart.js is not available (`typeof Chart === 'undefined'`), shows a
 *    fallback message inside `#chart-section` and returns early.
 *  - If `transactions` is empty, destroys any existing chart instance, hides
 *    the `<canvas>`, and shows `#chart-placeholder`.
 *  - If `transactions` is non-empty, hides `#chart-placeholder`, shows the
 *    `<canvas>`, then either creates a new `Chart` instance (first render) or
 *    updates the existing one (subsequent renders).
 *
 * Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6
 */
function renderChart() {
  const canvas      = document.getElementById("spending-chart");
  const placeholder = document.getElementById("chart-placeholder");
  const chartSection = document.getElementById("chart-section");

  // Guard: Chart.js CDN may have failed to load.
  if (typeof Chart === "undefined") {
    if (chartSection) {
      // Remove any existing fallback message before adding a new one.
      const existing = chartSection.querySelector(".chart-unavailable");
      if (!existing) {
        const msg = document.createElement("p");
        msg.className = "chart-unavailable";
        msg.textContent = "Chart unavailable: Chart.js could not be loaded.";
        chartSection.appendChild(msg);
      }
    }
    return;
  }

  // Empty state: destroy existing instance, hide canvas, show placeholder.
  if (transactions.length === 0) {
    if (chartInstance) {
      chartInstance.destroy();
      chartInstance = null;
    }
    if (canvas)      { canvas.hidden      = true;  }
    if (placeholder) { placeholder.hidden = false; }
    return;
  }

  // Non-empty state: show canvas, hide placeholder.
  if (canvas)      { canvas.hidden      = false; }
  if (placeholder) { placeholder.hidden = true;  }

  const totals = computeCategoryTotals(transactions);
  const total  = Object.values(totals).reduce(function (sum, v) { return sum + v; }, 0);

  const chartOptions = {
    plugins: {
      tooltip: {
        callbacks: {
          label: function (context) {
            const value      = context.parsed;
            const percentage = total > 0 ? ((value / total) * 100).toFixed(1) : "0.0";
            return context.label + ": " + percentage + "%";
          }
        }
      },
      legend: {
        display: true
      }
    }
  };

  if (!chartInstance) {
    const ctx = canvas.getContext("2d");
    chartInstance = new Chart(ctx, {
      type: "pie",
      data: buildChartData(totals),
      options: chartOptions
    });
  } else {
    chartInstance.data = buildChartData(totals);
    chartInstance.update();
  }
}

// ─── Orchestration ───────────────────────────────────────────────────────────

/**
 * Re-renders all three UI components in sequence from the current `transactions`
 * state.  Every state mutation (add / delete) calls this function to keep the
 * transaction list, balance display, and chart in sync at all times.
 *
 * Requirements: 1.3, 2.4, 3.3, 3.4, 4.3, 4.4
 */
function renderAll() {
  renderList();
  renderBalance();
  renderChart();
}

// ─── State Mutation Helpers ───────────────────────────────────────────────────

/**
 * Creates a new transaction from the supplied fields, appends it to the
 * in-memory `transactions` array, persists the updated array to LocalStorage,
 * and re-renders all UI components.
 *
 * The order of operations — push → saveTransactions() → renderAll() — ensures
 * LocalStorage is always written before the DOM is updated (Requirement 5.1).
 *
 * @param {string}        name      - Item name (will be trimmed)
 * @param {string|number} amount    - Expense amount (will be parsed as float)
 * @param {string}        category  - One of "Food" | "Transport" | "Fun"
 */
function addTransaction(name, amount, category) {
  const transaction = {
    id:       generateId(),
    name:     String(name).trim(),
    amount:   parseFloat(amount),
    category: category
  };

  transactions.push(transaction);
  saveTransactions();
  renderAll();
}

/**
 * Removes the transaction with the given `id` from the in-memory `transactions`
 * array, persists the updated array to LocalStorage, and re-renders all UI
 * components.
 *
 * The order of operations — filter → saveTransactions() → renderAll() — ensures
 * LocalStorage is always written before the DOM is updated (Requirement 5.2).
 *
 * @param {string} id - The unique identifier of the transaction to remove.
 */
function deleteTransaction(id) {
  transactions = transactions.filter(function (t) { return t.id !== id; });
  saveTransactions();
  renderAll();
}

// ─── Event Listeners ─────────────────────────────────────────────────────────

/**
 * Wires all DOM event listeners for the application.
 *
 * - Form submit (#transaction-form): validates input, shows errors in
 *   #form-errors, or calls addTransaction() and resets the form.
 * - List click (#transaction-list): event delegation — if the clicked element
 *   carries a data-id attribute, calls deleteTransaction() with that id.
 *
 * Requirements: 1.3, 1.4, 1.5, 1.6, 2.4, 6.2, 6.5
 */
function initEventListeners() {
  // ── Form submit ────────────────────────────────────────────────────────────
  var form = document.getElementById("transaction-form");
  if (form) {
    form.addEventListener("submit", function (event) {
      event.preventDefault();

      // Clear any previous error messages before re-validating.
      var errorsEl = document.getElementById("form-errors");
      if (errorsEl) {
        errorsEl.textContent = "";
      }

      // Read current field values.
      var name     = document.getElementById("item-name")     ? document.getElementById("item-name").value     : "";
      var amount   = document.getElementById("item-amount")   ? document.getElementById("item-amount").value   : "";
      var category = document.getElementById("item-category") ? document.getElementById("item-category").value : "";

      // Validate.
      var result = validateForm(name, amount, category);

      if (!result.valid) {
        // Display each error message in #form-errors.
        if (errorsEl) {
          errorsEl.textContent = result.errors.join("\n");
        }
        return;
      }

      // Valid — add the transaction and reset the form.
      addTransaction(name, amount, category);
      form.reset();
    });
  }

  // ── List click (event delegation for delete buttons) ──────────────────────
  var list = document.getElementById("transaction-list");
  if (list) {
    list.addEventListener("click", function (event) {
      var id = event.target.dataset.id || event.target.getAttribute("data-id");
      if (id) {
        deleteTransaction(id);
      }
    });
  }
}

// ─── Bootstrap ───────────────────────────────────────────────────────────────

// Guard: only register the DOMContentLoaded listener when running in a real
// browser context.  Test harnesses provide a minimal document mock that does
// not expose addEventListener, so this check prevents errors during unit/
// property-based test execution.
if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
  document.addEventListener("DOMContentLoaded", function () {
    loadTransactions();
    renderAll();
    initEventListeners();
  });
}
