# Aedentek CRM — Real-Time Live Sync & Expense Type (`Normal` / `Client`) Test Case Report

**Workspace:** `/Users/aedenteka/Downloads/Projects/CRM/Aedentek CRM/Aedentek CRM`  
**Scope:**
1. **Real-Time Live Sync Across All CRM Pages (Without Manual Refresh):** Automatic cross-component & cross-tab synchronization via authenticated SSE (`/api/events`), `BroadcastChannel('tessly-live-sync')` + `localStorage` fallback, `fetch` mutation hooks, and shared React hooks (`useLiveSync`, `usePaged`, `useCollection`, `useApi`, and module listeners).
2. **Accounts → Expenses (`Normal` vs `Client` Type & Dynamic Client Dropdown):** Conditional Client selector when `Client` is selected, strict validation, MongoDB persistence, filtering/search, badge rendering, and Inward & Expenses `party` mapping.

> **Environment Note:** Verified locally against MongoDB (`aedentek_crm`), isolated backend test servers, Vite production build (`frontend/dist`), and multi-tab headless Chromium (`e2e-live-sync-and-expense-ui.mjs`). Not yet deployed to Staging/Live VPS (`201.18.218.148`).

---

## 1. Implementation Summary

### A. Real-Time Live Sync Infrastructure
- **[liveEvents.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/utils/liveEvents.js)** & **[server.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/server.js):**
  - Added authenticated SSE endpoint `GET /api/events` (`sseHandler`) with `ready` handshake and 25s heartbeats.
  - Added `liveMutationBroadcaster` middleware on `/api` to broadcast `event: crm:changed` (`{ scope, path, method, actorId, ts }`) for every successful (`2xx`/`3xx`) `POST`/`PUT`/`PATCH`/`DELETE` mutation.
- **[ui-D4_WaMI9.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/ui-D4_WaMI9.js):**
  - Implemented `initLiveSyncRuntime` (wraps `fetch` mutations, syncs across browser tabs via `BroadcastChannel('tessly-live-sync')` + `storage` fallback, subscribes to `/api/events` with reconnect backoff, and syncs on window focus/visibility) and exported `useLiveSync`.
  - Auto-hydrates workspace modules (`deals`, `projects`, `calendar`, `outreach`, `team`, `library`, `support`) on `WS_SCOPES` changes.
- **Shared Hooks & Page Modules:**
  - Wired `useLiveSync` / `tessly:data-changed` listeners into [pager.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/pager.js) (`usePaged`), [branch-context.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/branch-context.js), [global-themed-controls.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/global-themed-controls.js), [index-DG0_cRQu.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/index-DG0_cRQu.js), [today-Ct90568H.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/today-Ct90568H.js), [inbox-CwF1R9X2.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/inbox-CwF1R9X2.js), [clients-BBlHr9Zo.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/clients-BBlHr9Zo.js), [finance-DfxZzuIj.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/finance-DfxZzuIj.js), [hr-Hr7xK2mQ.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/hr-Hr7xK2mQ.js), [accounts-Acc7mK2p.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/accounts-Acc7mK2p.js), and [settings-BaNs64Bm.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/settings-BaNs64Bm.js).

### B. Expense Type (`Normal` / `Client`) & Client Dropdown
- **[Expense.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/models/accounts/Expense.js):** Added `expenseType` (`enum: ['Normal', 'Client']`, default `'Normal'`), `clientId`, and `clientName`.
- **[acctOpsController.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/controllers/accounts/acctOpsController.js):** Added `expenseType`/`clientId` filters, `clientName` search, server-side client validation/resolution on `createExpense` and `updateExpense` (`400` if `Client` selected without client), and automatic clearing of client fields when set to `Normal`.
- **[acctInwardExpenseController.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/controllers/accounts/acctInwardExpenseController.js):** Mapped `expenseType` and conditional `party: e.expenseType === 'Client' ? (e.clientName || '') : ''`.
- **[accounts-Acc7mK2p.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/accounts-Acc7mK2p.js):**
  - Added `Expense type *` (`Normal` / `Client`) and conditional `Client *` dropdown (live-synced via `useLiveSync` from `/api/clients?limit=500`) in `ExpenseDrawer`.
  - Added `Type` and `Client` rows in `ExpenseViewDrawer`.
  - Added `All types` / `Normal` / `Client` filter and `TYPE / CLIENT` badge column (`StatusPill` with `kind: 'cobalt'` / `'slate'`) in `ExpensesPage`.

---

## 2. Backend Automated Test Results

### A. Live Sync SSE & Expense Client Suite
Command: `node tests/live-sync-and-expense-client.test.mjs` — **6 / 6 PASSED**

| ID | Test Case | Expected Behavior | Status |
|---|---|---|---|
| API-01 | Unauthenticated `GET /api/events` | Rejected with `401` | PASS |
| API-02 | Authenticated SSE stream connection | Connects and emits `ready` event | PASS |
| API-03 | Client create/update mutation | Immediately broadcasts SSE `crm:changed` event (`scope=clients`) | PASS |
| API-04 | Create expense with default `Normal` type | Stores `expenseType="Normal"` with empty `clientId`/`clientName` | PASS |
| API-05 | Create `Client` expense without client | Rejected with `400` validation error | PASS |
| API-06 | Create `Client` expense, filter/search, Inward mapping, switch to `Normal` | Resolves client details, filters by `expenseType`/`clientId`, maps Inward `party`, clears client fields on switch to `Normal` | PASS |

### B. Security, RBAC, Branch & Auth Regression Suites
Command: `node tests/auth-hardening.test.mjs && node tests/live-sync-and-expense-client.test.mjs && node --test tests/branch-global.test.mjs tests/rbac-complete-fix.test.mjs tests/rbac-matrix.test.mjs tests/user-logins.test.mjs`

| Suite | File | Scope | Result |
|---|---|---|---|
| Auth Hardening | [auth-hardening.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/auth-hardening.test.mjs) | Auth tokens, session rotation, RBAC boundaries, CORS, search sanitization | **30 / 30 PASS** |
| Global Branch Enforcement | [branch-global.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/branch-global.test.mjs) | Branch validation, scoping, rename cascades across all modules | **9 / 9 PASS** |
| RBAC & Branch Isolation | [rbac-complete-fix.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/rbac-complete-fix.test.mjs) | Role delete restrictions & single/multi-branch isolation | **4 / 4 PASS** |
| Full RBAC Matrix | [rbac-matrix.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/rbac-matrix.test.mjs) | Role blueprints, inactive role blocks, page overrides, own-only scoping | **7 / 7 PASS** |
| Portal Logins | [user-logins.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/user-logins.test.mjs) | Admin/Branch Admin login CRUD, password reset, active toggle | **6 / 6 PASS** |

---

## 3. Frontend Multi-Tab Browser E2E Test Results

Command: `node /Users/aedenteka/.gemini/antigravity/brain/183e06ec-72f1-4d41-ae1c-6586c9778e3e/scratch/e2e-live-sync-and-expense-ui.mjs` — **8 / 8 CHECKS PASSED** (0 console/page errors)

| ID | Multi-Tab Browser Verification | Result |
|---|---|---|
| UI-1 | Open **Add expense** drawer → `Expense type *` defaults to `Normal` and `Client *` dropdown is hidden | **PASS** |
| UI-2 | Change `Expense type *` to `Client` → `Client *` dropdown appears dynamically | **PASS** |
| UI-3 | Submit `Client` expense without selecting a client → submission blocked with toast validation (`Please select a client for a client expense`) | **PASS** |
| UI-4 | Create a new Client in Tab B while Tab A sits idle on `/clients` → Tab A updates live with the new Client **without reload** | **PASS** |
| UI-5 | With **Add expense** drawer already open in Tab B → newly created Client auto-populates inside `Client *` dropdown **with zero refresh** | **PASS** |
| UI-6 | Save `Client` expense (`ClientSpend_*`) → persists and renders in table with `Client` pill badge and selected client name | **PASS** |
| UI-7 | Create a `Normal` expense (`NormalOffice_*`) in Tab B while Tab A sits open on `/accounts/expenses` → Tab A automatically displays both `Client` and `Normal` expenses live **with zero reload** | **PASS** |
| UI-8 | Console & uncaught runtime error check across both synchronized Chromium tabs | **PASS (0 errors)** |

---

## 4. Overall Conclusion
- Real-time live synchronization across tabs and modules is implemented end-to-end and verified with SSE + multi-tab Playwright/Puppeteer tests (**zero refresh needed**).
- The `Expense type *` (`Normal` / `Client`) selector, conditional `Client *` dropdown, backend validation/persistence, filter dropdown, badge rendering, and Inward/Expenses mapping are complete and verified.
