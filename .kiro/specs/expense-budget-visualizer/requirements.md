# Requirements Document

## Introduction


## Glossary

- **App**: The Expense & Budget Visualizer web application.
- **Transaction**: A single expense entry consisting of an item name, a monetary amount, and a category.
- **Transaction_List**: The scrollable UI component that displays all recorded transactions.
- **Input_Form**: The UI form component used to enter and submit new transactions.
- **Balance_Display**: The UI component at the top of the page that shows the current total balance.
- **Chart**: The pie chart UI component that visualizes spending distribution by category.
- **Category**: A classification label for a transaction. Valid values are: Food, Transport, Fun.
- **LocalStorage**: The browser's built-in LocalStorage API used for client-side data persistence.
- **Validator**: The client-side logic responsible for validating Input_Form field values before submission.

---

## Requirements

### Requirement 1: Transaction Input Form

**User Story:** As a user, I want to fill in a form with an item name, amount, and category so that I can record a new expense transaction.

#### Acceptance Criteria

1. THE Input_Form SHALL display three fields: Item Name (text), Amount (numeric), and Category (select with options: Food, Transport, Fun).
2. THE Input_Form SHALL display a submit button labeled "Add Transaction".
3. WHEN the user submits the Input_Form with all fields filled and valid, THE App SHALL add the transaction to the transaction data store and update the Transaction_List, Balance_Display, and Chart.
4. IF the user submits the Input_Form with one or more empty fields, THEN THE Validator SHALL prevent submission and display an inline error message indicating which fields are missing.
5. IF the user enters a non-positive or non-numeric value in the Amount field, THEN THE Validator SHALL prevent submission and display an inline error message stating that the amount must be a positive number.
6. WHEN a transaction is successfully added, THE Input_Form SHALL reset all fields to their default empty/placeholder state.

---

### Requirement 2: Transaction List

**User Story:** As a user, I want to see a scrollable list of all my recorded transactions so that I can review my spending history.

#### Acceptance Criteria

1. THE Transaction_List SHALL display all recorded transactions, each showing the item name, amount, and category.
2. WHILE the number of transactions exceeds the visible area, THE Transaction_List SHALL be scrollable to allow the user to view all entries.
3. THE Transaction_List SHALL display each transaction with a delete button.
4. WHEN the user clicks the delete button on a transaction, THE App SHALL remove that transaction from the data store and update the Transaction_List, Balance_Display, and Chart.
5. WHEN no transactions exist, THE Transaction_List SHALL display a message indicating that no transactions have been recorded.

---

### Requirement 3: Total Balance Display

**User Story:** As a user, I want to see my total spending balance at the top of the page so that I can quickly understand how much I have spent in total.

#### Acceptance Criteria

1. THE Balance_Display SHALL be positioned at the top of the page and visible without scrolling.
2. THE Balance_Display SHALL show the sum of all transaction amounts formatted as a currency value (e.g., two decimal places with a currency symbol).
3. WHEN a transaction is added, THE Balance_Display SHALL update to reflect the new total within 100ms of the transaction being recorded.
4. WHEN a transaction is deleted, THE Balance_Display SHALL update to reflect the new total within 100ms of the transaction being removed.
5. WHEN no transactions exist, THE Balance_Display SHALL display a total of 0.00.

---

### Requirement 4: Spending Distribution Chart

**User Story:** As a user, I want to see a pie chart of my spending by category so that I can understand where my money is going.

#### Acceptance Criteria

1. THE Chart SHALL render as a pie chart displaying the proportional spending for each category (Food, Transport, Fun) that has at least one transaction.
2. THE Chart SHALL label each segment with the category name and its percentage of total spending.
3. WHEN a transaction is added, THE Chart SHALL update to reflect the new spending distribution within 100ms of the transaction being recorded.
4. WHEN a transaction is deleted, THE Chart SHALL update to reflect the new spending distribution within 100ms of the transaction being removed.
5. WHEN no transactions exist, THE Chart SHALL display a placeholder state indicating that no data is available.
6. WHERE Chart.js is available via CDN, THE App SHALL use Chart.js to render the pie chart.

---

### Requirement 5: Data Persistence

**User Story:** As a user, I want my transactions to be saved between browser sessions so that I do not lose my data when I close or refresh the page.

#### Acceptance Criteria

1. WHEN a transaction is added, THE App SHALL write the updated transaction list to LocalStorage before the UI update completes.
2. WHEN a transaction is deleted, THE App SHALL write the updated transaction list to LocalStorage before the UI update completes.
3. WHEN the App initializes, THE App SHALL read all transactions from LocalStorage and populate the Transaction_List, Balance_Display, and Chart with the stored data.
4. IF LocalStorage is unavailable or returns a parse error, THEN THE App SHALL initialize with an empty transaction list and display a non-blocking warning message to the user.

---

### Requirement 6: Responsive and Accessible UI

**User Story:** As a user, I want the application to be usable on different screen sizes and accessible via keyboard so that I can use it on any device.

#### Acceptance Criteria

1. THE App SHALL render correctly on viewport widths from 320px to 1920px without horizontal scrolling or content overflow.
2. THE Input_Form fields and submit button SHALL be navigable and operable using keyboard Tab and Enter keys.
3. THE App SHALL use a single CSS file located at `css/styles.css` and a single JavaScript file located at `js/app.js`.
4. THE App SHALL load and render the initial UI in under 2 seconds on a standard broadband connection.
5. WHILE the App is loading stored data from LocalStorage, THE App SHALL remain interactive and not block the main thread for more than 50ms.
