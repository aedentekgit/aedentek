# Test Case Report — User Login Branch Lock & Default Active Status Across Forms

**Workspace:** `/Users/aedenteka/Downloads/Projects/CRM/Aedentek CRM/Aedentek CRM`  
**Scope:**
1. **User Login Branch Restriction & Locking Everywhere:** When a non-Super-Admin user logs in with an assigned login branch (`user.branch`), ONLY their login branch appears as the default and is locked (`disabled`) across the topbar branch switcher, directory/report filters, and every CRM form (`Clients`, `Deals`, `Tasks`, `Outreach`, `Team`, `Invoices`, `Propagations`, `Accounts → Expenses / Sales / EMI / Assets / Adjustment Entry / Masters`, `HR → Staff / Logins / Offer Letters / Leave Types / Shifts / Salary / Advances`, and `Profile → Home Branch`). Cross-branch and `All Branches` reads/writes/updates are blocked server-side (`403 BRANCH_ACCESS_DENIED`), while Super Admin accounts retain cross-branch access.
2. **Default `Active` Status Across Create Forms:** Create forms offering `Active` status now default directly to `'Active'` at initial render (`Assets`, `Staff`, `Service Types`, `Project Stages`, `Roles`, `Portal Logins`, `Branches`, `Leave Types`, `Shifts`, `Salary Structures`, `Advances`, `Expense/Asset Categories`, `GST Slabs`, `Sender Profile`, and `Bank Details`), backed by the DOM safety net in [form-defaults.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/form-defaults.js).

> **Deployment Note:** Verified locally against MongoDB (`aedentek_crm`), Vite production build (`frontend/dist`), backend test suites, and headless Chromium E2E tests. Not yet deployed to Staging/Live VPS (`201.18.218.148`).

---

## 1. Files Updated

### Backend
- [branchHelper.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/utils/branchHelper.js) — Added `resolveEffectiveAllowedBranches(userObj, policy)` and updated `userAllowedBranches(user)` so any non-Super-Admin login with an assigned `user.branch` (except explicitly multi-branch custom roles) is strictly locked to `[user.branch]`.
- [rbac.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/middleware/rbac.js) — Populates effective `allowedBranches`, `accessScope`, and `branchLocked` on `req.user`.
- [authRoutes.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/routes/authRoutes.js) — Returns effective `allowedBranches` and `branchLocked` on `/login`, `/refresh`, `/me`/`/verify`, and `/profile`; rejects attempts by branch-locked users to change `branch` via `PUT/PATCH /api/auth/profile` (`403`).
- [hrBranchController.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/controllers/hrBranchController.js) — `GET /api/hr/branches/options` filters options to `userAllowedBranches(req.user)` and returns `{ defaultBranch, allowAll, locked, userBranch }`.
- [settingsController.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/controllers/settingsController.js) — Rejects unauthorized `preferences.activeBranch` changes for branch-restricted logins (`403`).
- [roleController.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/controllers/roleController.js) — Allows system `Branch Admin` role for any active branch login while enforcing `userAllowedBranches` on branch assignment checks.
- [clientController.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/controllers/clientController.js) — Enforces `resolveScopedWriteBranch` + `canUserWriteBranch` on both Client create and Client update.

### Frontend
- [branch-context.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/branch-context.js) — Enforces login branch lock from `tessly:userBranch` / `tessly:isSuperAdmin` / `tessly:allowedBranches` and exposes `isLocked()` / `locked`.
- [index-DG0_cRQu.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/index-DG0_cRQu.js) — Persists `tessly:userBranch` and `tessly:isSuperAdmin` across login/verify/logout; locks the Topbar `BranchFilterBtn` `<select>` (`disabled`) with only `[user.branch]` and hides the reset button.
- [ui-D4_WaMI9.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/ui-D4_WaMI9.js) — Updates `useBranch()` and `BranchSelectField` (Clients, Invoices, Propagations, Deals, Tasks, Outreach, Team, Profile) to show only the locked branch, auto-sync state, and disable editing.
- [accounts-Acc7mK2p.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/accounts-Acc7mK2p.js) — Updates Accounts `BranchSelect` and `validateAcctBranch`; defaults `AssetDrawer` status to `'Active'`.
- [hr-Hr7xK2mQ.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/hr-Hr7xK2mQ.js) — Locks branch selects & filters in HR Masters, Staff Directory filter, Add/Edit Employee (`#hr-staff-form` with hidden input fallback for `FormData`), Offer Letters, and Portal Logins; defaults `Staff` creation status to `'Active'`.
- [clients-BBlHr9Zo.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/clients-BBlHr9Zo.js) — Defaults `ServiceTypesPage` and `ProjectStagesPage` create modals to `'Active'`.
- [finance-DfxZzuIj.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/finance-DfxZzuIj.js) — Defaults Sender Profile and Bank Details status controls to `'Active'` when unset.
- [form-defaults.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/form-defaults.js) & [index.html](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/index.html) — Trims disallowed options, locks `<select>` on locked sessions, and keeps cache-buster version `?v=20261217f`.

---

## 2. Backend Integration & Security Test Results

### A. User Login Branch Lock Suite
Command: `node tests/user-branch-lock-and-status.test.mjs` — **4 / 4 PASS**

| ID | Test Case | Expected Behavior | Result |
|---|---|---|---|
| **BL-01** | Non-Super-Admin login (`Manager` & `Branch Admin` with `user.branch`) | Session sets `allowedBranches: [user.branch]`, `accessScope: 'branch'`, `branchLocked: true` | **PASS** |
| **BL-02** | `GET /api/hr/branches/options` | Returns `[user.branch]` + `locked: true`, `allowAll: false` for locked user; all active branches + `allowAll: true` for Super Admin | **PASS** |
| **BL-03** | Locked user calls `PUT /api/auth/profile` with another branch | Rejected with `403` | **PASS** |
| **BL-04** | Cross-branch & `All Branches` writes + omitted-branch default | Cross-branch / `All Branches` creates return `403`; blank `branch` defaults to `user.branch` (`201`) | **PASS** |

### B. Full Backend Regression Suites
All executed sequentially (`--test-concurrency=1`) after the final edit:

| Suite | File | Scope | Result |
|---|---|---|---|
| Auth Hardening | [auth-hardening.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/auth-hardening.test.mjs) | Auth tokens, session rotation, RBAC boundaries, CORS, search sanitization | **30 / 30 PASS** |
| Live Sync & Client Expenses | [live-sync-and-expense-client.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/live-sync-and-expense-client.test.mjs) | SSE `/api/events`, mutation broadcasts, `Normal` vs `Client` expenses | **6 / 6 PASS** |
| Global Branch Enforcement | [branch-global.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/branch-global.test.mjs) | Active branch validation, query scoping, rename cascades | **9 / 9 PASS** |
| RBAC & Branch Isolation | [rbac-complete-fix.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/rbac-complete-fix.test.mjs) | Manager/Staff delete gates, single & multi-branch isolation | **4 / 4 PASS** |
| Full RBAC Matrix | [rbac-matrix.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/rbac-matrix.test.mjs) | Role blueprints, inactive role blocks, page overrides, own-only scoping | **7 / 7 PASS** |
| Portal Logins | [user-logins.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/user-logins.test.mjs) | Admin/Branch Admin login CRUD, password reset, active toggle | **6 / 6 PASS** |

---

## 3. Frontend Build & Chromium E2E Browser Test Results

- **Frontend Production Build (`cd frontend && npm run build`):** **PASS (`built in 805ms`)**
- **Branch Lock & Default `Active` Status E2E (`e2e-branch-lock-and-status.mjs`):** **9 / 9 PASS**

| ID | Browser Verification | Result |
|---|---|---|
| **UI-1** | Topbar branch switcher shows ONLY `[user.branch]` and is `disabled` for branch-locked login | **PASS** |
| **UI-2** | `/clients/new` Branch dropdown shows ONLY `[user.branch]` and is `disabled` | **PASS** |
| **UI-3** | `/accounts/expenses` Add Expense drawer Branch dropdown shows ONLY `[user.branch]` and is `disabled` | **PASS** |
| **UI-4** | `/accounts/assets` Add Asset drawer locks Branch to `[user.branch]` **AND** defaults Status to `'Active'` | **PASS** |
| **UI-5** | `/hr/staff` Branch filter & Add Employee form lock Branch to `[user.branch]` **AND** default Status to `'Active'` | **PASS** |
| **UI-6** | `/profile` Home Branch dropdown shows ONLY `[user.branch]` and is `disabled` | **PASS** |
| **UI-7** | Super Admin session retains enabled Topbar switcher across `All Branches` + all active branches | **PASS** |
| **UI-8** | `/clients/service-types` & `/clients/project-stages` create modals default Status to `'Active'` | **PASS** |
| **UI-9** | Zero console/page errors across both browser contexts | **PASS** |

- **Live Sync & Expense Client Regression E2E (`e2e-live-sync-and-expense-ui.mjs`):** **9 / 9 PASS** (`UI-1`–`UI-8` + `0` console/page errors)
