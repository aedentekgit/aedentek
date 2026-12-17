# Expense Layout Cleanup & Conditional Name/Client — Test Case Report

**Workspace:** `/Users/aedenteka/Downloads/Projects/CRM/Aedentek CRM/Aedentek CRM`  
**Deployed Commit:** `48a9a40` (`main` → Live `https://crm.aedentek.com` & Staging `http://staging.crm.aedentek.com`)  
**Updated File:** [accounts-Acc7mK2p.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/accounts-Acc7mK2p.js)

---

## 1. Changes Implemented

1. **Removed `Description` Across Expenses UI:**
   - Removed the `Description` input field and payload field from `ExpenseDrawer`.
   - Removed the `Description` row from `ExpenseViewDrawer`.
   - Removed the `Description` column and cell from `ExpensesPage` (`AcctTable`), and updated `SearchInput` placeholder to `'Search name, client, category…'`.
2. **Reordered `Expense type *` First & Clean Conditional Layout:**
   - Placed `Expense type *` (`Normal` / `Client`) as the first field in `ExpenseDrawer`.
   - When **`Normal`** is selected (default): shows **only `Name *`** right after `Expense type *` (`[Expense type * | Name *]`), keeping `Client *` hidden.
   - When **`Client`** is selected: shows **`Client *`** right beside `Expense type *` (`[Expense type * | Client *]`), followed by `Name *` (`span-2`) cleanly paired above `Category *` / `Amount *`.

---

## 2. Multi-Tab Chromium E2E & Visual Verification

Command: `node /Users/aedenteka/.gemini/antigravity/brain/183e06ec-72f1-4d41-ae1c-6586c9778e3e/scratch/e2e-live-sync-and-expense-ui.mjs` — **9 / 9 CHECKS PASSED** (`0` console/page errors)

| ID | Test Case | Expected Behavior | Result |
|---|---|---|---|
| **UI-1** | Initial `Add expense` form (`Normal` default) | First fields are `['Expense type *', 'Name *']`; `Client *` & `Description` hidden | **PASS** |
| **UI-2** | Switch `Expense type *` → `Client` | Fields reorder dynamically to `['Expense type *', 'Client *', 'Name *']`; `Description` absent | **PASS** |
| **UI-3** | Submit `Client` expense without selecting a client | Submission blocked cleanly; validation toast displayed | **PASS** |
| **UI-4** | Create Client in Tab A while Tab A sits on `/clients` | `/clients` table updates live with zero reload | **PASS** |
| **UI-5** | Open `Add expense` drawer in Tab B receives Client live | Newly created Client appears inside `Client *` dropdown with zero refresh | **PASS** |
| **UI-6** | Save `Client` expense (`ClientSpend_*`) | Saves cleanly and renders with `Client` pill badge & client name | **PASS** |
| **UI-7** | Live sync `Normal` expense from Tab B to Tab A & check table headers | Tab A updates live with zero reload; `Description` column is absent | **PASS** |
| **UI-8** | Open `ExpenseViewDrawer` | Displays `Type`, `Client`, `Name`; `Description` row is absent | **PASS** |
| **UI-9** | Runtime console & page error audit across both tabs | Zero errors | **PASS** |

---

## 3. Backend API, Auth & Regression Suites

- [live-sync-and-expense-client.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/live-sync-and-expense-client.test.mjs): **6 / 6 PASS** (`/api/events` `401` guard, SSE `ready`, Client mutation `crm:changed`, `Normal` defaults, `Client` `400` validation, `Client` resolution/filtering/Inward `party` mapping)
- [auth-hardening.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/auth-hardening.test.mjs): **30 / 30 PASS**
- Sequential integration run (`node --test --test-concurrency=1 tests/branch-global.test.mjs tests/rbac-complete-fix.test.mjs tests/rbac-matrix.test.mjs tests/user-logins.test.mjs`): **4 / 4 suites PASS** (`9/9` branch-global, `4/4` rbac-complete-fix, `7/7` rbac-matrix, `6/6` user-logins)
  - Note: Running those 4 legacy suites concurrently without `--test-concurrency=1` caused a phone-number `409` collision in `rbac-complete-fix.test.mjs:323`; running sequentially (`--test-concurrency=1`) passes all assertions.
- Frontend production build (`cd frontend && npm run build`): **PASS (`built in 861ms`)**

---

## 4. Staging & Live VPS Deployment Verification (`48a9a40`)

| Check | Target | Outcome | Status |
|---|---|---|---|
| **DEP-1** | Pre-deploy `mongodump` backups on `201.18.218.148` | Live & Staging backups created prior to rebuild | **PASS** |
| **DEP-2** | `deploy/aedentek-crm-deploy.sh` | Staging (`127.0.0.1:5064`) & Live (`127.0.0.1:5063`) rebuilt & started (`==> Deploy OK`, 6/6 smoke checks each) | **PASS** |
| **DEP-3** | Live `https://crm.aedentek.com/api/health` | `200`, `database.name === aedentek_crm_live` | **PASS** |
| **DEP-4** | Live `https://crm.aedentek.com/assets/accounts-Acc7mK2p.js` | Updated bundle served (no `What was this spend for?`, updated search placeholder `'Search name, client, category…'`) | **PASS** |
| **DEP-5** | Staging `http://staging.crm.aedentek.com/assets/accounts-Acc7mK2p.js` | Updated bundle served cleanly via Staging Nginx | **PASS** |
