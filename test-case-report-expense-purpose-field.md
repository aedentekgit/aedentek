# Test Case Report — Conditional Name & Purpose on Expenses

**Date:** 2026-12-17  
**Scope:**
- **`Normal` expense type**: Shows both **`Name *`** (vendor/item) and **`Purpose *`** (reason for expense).
- **`Client` expense type**: Shows **`Client *`** dropdown + **`Purpose *`** only (manual **`Name`** input removed because client is selected from dropdown).
- **`Employee` expense type**: Shows **`Employee *`** dropdown (`Name (Role)`) + **`Purpose *`** only (manual **`Name`** input removed because employee is selected from dropdown).

## Files Modified
- [Expense.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/models/accounts/Expense.js): Added `purpose` field.
- [acctOpsController.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/controllers/accounts/acctOpsController.js): Added shared `resolveExpenseNameAndPurpose()` helper, `?q=` search across `purpose`, and create/update validation.
- [clientSubController.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/controllers/clientSubController.js): Included `purpose` in Client 360° Expenses search.
- [accounts-Acc7mK2p.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/accounts-Acc7mK2p.js): Conditional `Name *` (Normal only) + `Purpose *` (all types) in `ExpenseDrawer`, updated `ExpensesPage` ledger (`Date | Type | Name | Purpose | Category | ...`), and `ExpenseViewDrawer`.
- [clients-BBlHr9Zo.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/clients-BBlHr9Zo.js): Updated Client 360° Expenses table & detail modal to show **`Purpose`**.

## Test Results

### 1. Backend Integration Suite (`node backend/tests/expense-employee-type.test.mjs`)
| TC ID | Scenario | Expected | Status |
|---|---|---|---|
| `EE-01` | `GET /api/accounts/employee-options` role labels & Manager branch scoping | Admin gets all active staff with roles; Manager gets own branch only | **PASS** |
| `EE-02` | `Normal` missing `name` vs `Normal` with `name + purpose`; `Employee` missing `staffId` or `purpose` | Missing `name`/`staffId`/`purpose` rejected (`400`); `Normal` saves `name` & `purpose` (`201`) | **PASS** |
| `EE-03` | `Employee` created with `{ purpose, staffId }` (no manual `name`) | Creates (`201`), stores `purpose`, resolves `staffName` & `staffRole` | **PASS** |
| `EE-04` | Query filters `expenseType=Employee`, `staffId`, `?q=<role>` & `/inward-expenses` | Accurate matches and `party: "Kiran Rao (Lead Developer)"` | **PASS** |
| `EE-05` | `PUT` switching `Employee` → `Client` → `Normal` | Clears stale party fields cleanly and updates `name`/`purpose` | **PASS** |

### 2. Puppeteer Browser UI E2E (`4 / 4 PASS`)
| TC ID | UI Scenario | Expected | Status |
|---|---|---|---|
| `UI-01` | Open `Add expense` on `Normal` | Both `Name` input and `Purpose` input render | **PASS** |
| `UI-02` | Select `Client` | `Client` dropdown + `Purpose` render; `Name` input is removed | **PASS** |
| `UI-03` | Select `Employee`, pick `Ananya Sharma (Project Lead)`, enter `Purpose` & submit | `Name` input absent; ledger displays `Employee` pill, `Ananya Sharma`, `Project Lead`, and `Purpose` | **PASS** |
| `UI-04` | Open `Edit expense` on saved Employee row | `Name` input absent; selected `Employee` & `Purpose` preserved | **PASS** |

### 3. Regressions & Build
- `node backend/tests/client-expenses-section.test.mjs`: **5 / 5 PASS**
- `node backend/tests/user-branch-lock-and-status.test.mjs`: **4 / 4 PASS**
- `cd frontend && npm run build`: **PASS** (`built in 836ms`)
