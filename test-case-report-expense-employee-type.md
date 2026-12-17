# Test Case Report — Employee Expense Type & Staff-Role Dropdown

**Date:** 2026-12-17  
**Scope:** Added `Employee` to Accounts → Expenses (`Normal` | `Client` | `Employee`) with a conditional **Employee** dropdown showing each employee's name and role (`Name (Role)`), backed by branch-scoped RBAC APIs, ledger display, filters, and Edit/View drawers.

## Summary of Implementation
- **Backend Model (`backend/src/models/accounts/Expense.js`)**:
  - Extended `expenseType` enum to `['Normal', 'Client', 'Employee']` (default `'Normal'`).
  - Added `staffId`, `staffName`, and `staffRole` fields alongside `clientId` / `clientName`.
- **Backend API & Controllers (`backend/src/routes/accountsRoutes.js`, `backend/src/controllers/accounts/acctOpsController.js`, `backend/src/controllers/accounts/acctInwardExpenseController.js`)**:
  - Added `GET /api/accounts/employee-options` returning active branch-scoped employees (`_id`, `staffCode`, `name`, `role`, `branch`, `status`).
  - Updated `createExpense`, `updateExpense`, and `getAllExpenses` via shared `resolveExpenseParty()` helper to validate & resolve `staffName`/`staffRole` from `Staff`, clear stale Client/Employee fields when switching types, and support `expenseType=Employee`, `staffId`, and role search (`?q=`).
  - Updated `acctInwardExpenseController.js` (`party`) to format Employee rows as `Name (Role)`.
- **Frontend UI (`frontend/assets/accounts-Acc7mK2p.js`)**:
  - `ExpenseDrawer`: Added `Employee` option to `Expense type *`; selecting `Employee` displays the required `Employee *` dropdown formatted as `Name (Role)` (e.g., `Sabarish T (Branch Admin)`, `Jagadeesh (Developer)`) and spans `Name *` cleanly across 2 columns.
  - `ExpensesPage` & `ExpenseViewDrawer`: Added `Employee` to the type filter dropdown (`All types`, `Normal`, `Client`, `Employee`), updated table column to `Type / Party`, rendered `Employee` badge + Name + Role subtitle, and preserved selected employee on Edit.

## Test Execution Results

### 1. Backend Integration Tests (`node backend/tests/expense-employee-type.test.mjs`)
| TC ID | Scenario | Expected | Status |
|---|---|---|---|
| `EE-01` | `GET /api/accounts/employee-options` with Admin vs branch-locked Manager | Returns active employees with `role`; Manager sees only own-branch employees | **PASS** |
| `EE-02` | `POST /api/accounts/expenses` with `expenseType: 'Employee'` and no employee selected | Rejects with `400` validation error | **PASS** |
| `EE-03` | `POST /api/accounts/expenses` with valid `staffId` | Creates (`201`), resolves `staffName` & `staffRole` from `Staff`, clears `clientId`/`clientName` | **PASS** |
| `EE-04` | Filter `GET /api/accounts/expenses` by `expenseType=Employee`, `staffId`, `?q=<role>` & `/inward-expenses` | Matches exact employee expense; `inward-expenses` returns `party: "Name (Role)"` | **PASS** |
| `EE-05` | `PUT /api/accounts/expenses/:id` switching `Employee` -> `Client` -> `Normal` | Cleanly clears stale `staff*` or `client*` fields on each type transition | **PASS** |

**Suite Result:** **5 / 5 PASS**

### 2. Puppeteer Browser UI E2E Tests
| TC ID | UI Scenario | Expected | Status |
|---|---|---|---|
| `UI-01` | Open `Add expense` drawer & inspect `Expense type *` options | Dropdown contains `['Normal', 'Client', 'Employee']` | **PASS** |
| `UI-02` | Select `Employee` in `Expense type *` | `Employee *` dropdown appears listing `Ananya Sharma (Project Lead)` | **PASS** |
| `UI-03` | Submit form & inspect `Type / Party` column in ledger | Row renders `Employee` pill + `Ananya Sharma` + `Project Lead` | **PASS** |
| `UI-04` | Filter by `Employee` & click `Edit expense` | Filtered table shows row; Edit drawer pre-selects saved employee | **PASS** |

**Suite Result:** **4 / 4 PASS**

### 3. Build & Regression Verification
| Check | Scope | Result |
|---|---|---|
| `cd frontend && npm run build` | Production bundle build | **PASS** (`built in 880ms`) |
| `node backend/tests/client-expenses-section.test.mjs` | Client 360° Expenses RBAC & API regression | **PASS** (`5 / 5`) |
