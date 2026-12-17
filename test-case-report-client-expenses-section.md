# Test Case Report — Client 360° Expenses Section

**Workspace:** `/Users/aedenteka/Downloads/Projects/CRM/Aedentek CRM/Aedentek CRM`  
**Scope:** Added a dedicated **Expenses** section tab inside **Client 360°** (`/clients/c/:id`) that automatically fetches, filters, live-syncs, and displays client-tagged operating expenses (`expenseType: 'Client'`) linked to that specific client, complete with RBAC section permissions (`10 / 10 sections`).

> **Deployment Note:** Verified locally against MongoDB (`aedentek_crm`), Vite production build (`frontend/dist`), backend test suites, and multi-tab Chromium E2E tests. Not yet deployed to Staging/Live VPS (`201.18.218.148`).

---

## 1. Files Updated

- [pages.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/config/pages.js) — Registered `{ id: 'Expenses', label: 'Expenses', desc: 'Client-tagged expenses & spend ledger' }` inside `CLIENT_SECTIONS` (`10` total sections).
- [roleController.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/controllers/roleController.js) — Updated seeded role synchronization so existing roles with all previous sections automatically inherit `'Expenses'`.
- [clientSubController.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/controllers/clientSubController.js) — Added `fetchClientExpenses` + `expenses` list route (`GET /api/clients/:id/lists/expenses`) with RBAC (`CLIENT_SECTION_RESTRICTED`), branch isolation (`branchScopeMongoFilter` + `canUserAccessBranch`), strict client ID/name matching (`expenseType: 'Client'`), search (`?q=`), category filter (`?category=`), and summary KPIs (`totalAmount`, `count`, `filteredAmount`, `filteredCount`, `categories`).
- [clientController.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/controllers/clientController.js) — Populates `financialSummary.totalExpenses` & `expensesCount` on `GET /api/clients/:id` and masks them when `'Expenses'` is restricted in `scopeClientObjectByRole`.
- [hr-Hr7xK2mQ.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/hr-Hr7xK2mQ.js) — Added `'Expenses'` to `DEFAULT_CLIENT_SECTIONS` on **Roles & Access**.
- [clients-BBlHr9Zo.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/clients-BBlHr9Zo.js) — Added `'Expenses'` to `ALL_CLIENT_SECTION_IDS`, `TABS`, `usePaged` lists (auto-synced live with `accounts` & `clients` mutations), Search + Category filters, paginated Client Expenses table (`#client-exp-table`), `+ Record Expense` link, and read-only View Expense modal.

---

## 2. Backend API & RBAC Test Results

### A. Client 360 Expenses Suite
Command: `node tests/client-expenses-section.test.mjs` — **5 / 5 PASS**

| ID | Test Case | Expected Behavior | Result |
|---|---|---|---|
| **CE-01** | Roles `clientSectionCatalog` check (`GET /api/roles`) | Includes `'Expenses'` (`10` Client sections total) | **PASS** |
| **CE-02** | `GET /api/clients/:id` | Returns `'Expenses'` in `allowedClientSections` and exact `financialSummary.totalExpenses` (`2000`, count `2`) | **PASS** |
| **CE-03** | `GET /api/clients/:id/lists/expenses?page=1&limit=10` | Returns ONLY `Client`-type expenses linked to that client (excludes `Normal` & other clients' expenses) | **PASS** |
| **CE-04** | `?q=` search & `?category=` filters | Filters rows accurately and computes `filteredAmount` / `filteredCount` KPIs | **PASS** |
| **CE-05** | Role without `'Expenses'` in `allowedClientSections` | Blocked with `403 CLIENT_SECTION_RESTRICTED` on `/lists/expenses`; `totalExpenses === null` on client profile | **PASS** |

### B. Full Backend Regression Suites
Executed sequentially (`--test-concurrency=1`) after the final edit:

| Suite | File | Scope | Result |
|---|---|---|---|
| Client Expenses Section | [client-expenses-section.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/client-expenses-section.test.mjs) | Client 360 Expenses API, filtering, RBAC section gate | **5 / 5 PASS** |
| User Login Branch Lock | [user-branch-lock-and-status.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/user-branch-lock-and-status.test.mjs) | Login branch locking, profile lock, write restrictions | **4 / 4 PASS** |
| Auth Hardening | [auth-hardening.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/auth-hardening.test.mjs) | Auth tokens, session rotation, RBAC boundaries, CORS, sanitization | **30 / 30 PASS** |
| Live Sync & Client Expenses | [live-sync-and-expense-client.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/live-sync-and-expense-client.test.mjs) | SSE `/api/events`, mutation broadcasts, `Normal` vs `Client` expenses | **6 / 6 PASS** |
| Global Branch Enforcement | [branch-global.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/branch-global.test.mjs) | Active branch validation, query scoping, rename cascades | **9 / 9 PASS** |
| RBAC & Branch Isolation | [rbac-complete-fix.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/rbac-complete-fix.test.mjs) | Manager/Staff delete gates, single & multi-branch isolation | **4 / 4 PASS** |
| Full RBAC Matrix | [rbac-matrix.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/rbac-matrix.test.mjs) | Role blueprints, inactive role blocks, page overrides, own-only scoping | **7 / 7 PASS** |
| Portal Logins | [user-logins.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/user-logins.test.mjs) | Admin/Branch Admin login CRUD, password reset, active toggle | **6 / 6 PASS** |

---

## 3. Frontend Build & Multi-Tab Chromium E2E Results

- **Frontend Build (`cd frontend && npm run build`):** **PASS (`built in 834ms`)**
- **Multi-Tab Client 360° Expenses E2E (`e2e-client-expenses-tab.mjs`):** **5 / 5 PASS**

| ID | Browser Test Case | Result |
|---|---|---|
| **UI-1** | Client 360° header displays `10 / 10 sections` and includes the `Expenses` tab | **PASS** |
| **UI-2** | Clicking `Expenses` tab renders `#client-exp-table` and clean empty state initially | **PASS** |
| **UI-3** | Creating Target Client expense, Other Client expense, and Normal expense in Tab B updates Tab A's Client 360 `Expenses` tab **live without reload** with ONLY Target Client's expense & exact ₹1,450 total | **PASS** |
| **UI-4** | Clicking `View expense` opens details modal displaying Expense Type, Client, Category, Amount, Date, Branch, Payment Mode, and Notes | **PASS** |
| **UI-5** | Zero console/page errors across both browser tabs | **PASS** |
