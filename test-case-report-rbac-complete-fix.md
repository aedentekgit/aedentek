# Test Case Report — Complete Role-Based & Branch-Isolation RBAC Hardening

**Project:** Aedentek CRM  
**Report Date:** December 17, 2026  
**Scope:** End-to-end backend & frontend fixes closing role-based method restrictions (`DELETE`), single/multi-branch data isolation across all operational modules (HR, Finance, Accounts, Workspace, Clients), and frontend UI gating parity.

---

## 1. Summary of Implemented Fixes

### 1.1 Centralized Branch-Scoping Helpers (`backend/src/utils/branchHelper.js`)
Added uniform helpers used across all domain controllers:
- `canUserWriteBranch(user, targetBranch)` — rejects `'All Branches'` or unauthorized branches on write/mutation requests from branch-scoped users.
- `resolveScopedWriteBranch(user, requestedBranch)` — defaults omitted branch fields on creation to `user.allowedBranches[0]` for branch-scoped users.
- `branchScopeMongoFilter(user, requestedBranch, { includeAllBranchesDocs })` — constructs Mongoose case-insensitive `RegExp` / `$in` branch predicates supporting single-branch and multi-branch-restricted roles (`['Bandra', 'Chennai']`), returning `unauthorized: true` on explicit unauthorized queries.
- `denyBranchAccess(res, req, targetBranch, entityLabel)` — returns consistent `403 Forbidden` JSON (`code: 'BRANCH_ACCESS_DENIED'`).

### 1.2 Built-In Role Method-Level `DELETE` Enforcement (`backend/src/middleware/rbac.js` & `frontend/assets/index-DG0_cRQu.js`)
- **`backend/src/middleware/rbac.js` (`requireRole`)**: When evaluating built-in role fallback (`allowedRoles.includes(currentRole)`), `action === 'delete'` is now denied (`403`) when `!hasFullAccessGrant(req.user) && !pageAccess(req.user, page, 'delete')`, enforcing `RBAC_PERMISSIONS` (`Manager` blocked on `hr`, `finance`, `accounts`; allowed on `workspace` such as `/deals` and `/clients`; `Staff` blocked on `delete` across modules).
- **`frontend/assets/index-DG0_cRQu.js` (`canPage`)**: Aligned client-side action fallback when no explicit per-page matrix override is present so `canPage(path, 'delete')` returns `false` for `Staff` on all pages and returns `false` for `Manager` on `finance`, `accounts`, `hr`, `masters`, `settings`, and `team`, while remaining `true` on `deals`/`clients`/workspace pages. Rebuilt `frontend/dist` (`vite build`).

### 1.3 Module-by-Module Branch Isolation Enforcement
- **HR (`hrCrud.js`, `hrStaffController.js`, `hrAttendanceController.js`, `hrLeaveController.js`, `hrPayrollController.js`, `hrMasterControllers.js`, `offerLetterController.js`)**: Scoped list queries, KPI aggregations, single-record GET/PUT/DELETE, approve/reject/finalize/pay/balance routes, and POST creation checks with `branchScopeMongoFilter`, `canUserAccessBranch`, `canUserWriteBranch`, and `resolveScopedWriteBranch` (`branchScoped: 'shared'` on Leave Types & Shifts; `branchScoped: true` on Salary Structures, Salary Advances, and Payroll Adjustments).
- **Finance (`invoiceController.js`, `propagationController.js`)**: Enforced `branchScopeMongoFilter`, `canUserAccessBranch`, `canUserWriteBranch`, and `resolveScopedWriteBranch` across Propagations (including `/convert` to Invoice) and Tax Invoices.
- **Accounts (`accountsEngine.js`, `acctCoreController.js`, `acctSalesController.js`, `acctOpsController.js`, `acctAssetsController.js`, `acctBankingController.js`, `acctEmiController.js`, `acctInwardExpenseController.js`)**: Updated `loadLedger({ from, to, branch, user })` and all Accounts dashboard, financial reports (Trial Balance, P&L, Balance Sheet, General Ledger), Journal Entries, Sales Invoices, Credit Notes, Expenses, Stock Inward, Assets, Adjustment Vouchers (JV), Bank Accounts/Transfers/Cash Book, and EMI endpoints to reject cross-branch requests (`403`) and scope list/KPI/report calculations strictly to allowed branches.
- **Workspace & Clients (`clientController.js`, `workspaceController.js`)**: Fixed multi-branch `kpiScope` in `clientController.js` (`canUserAccessBranch`), branch/own-only enforcement on `getWorkspaceDashboard`, `createWorkspacePerson`, `deleteWorkspacePerson`, `listTouches`, `createTouch`, `getProject`, `createProject`, `updateProject`, `listThreads`, `getThread`, `updateThread`, `appendThreadMessage`, `createTask`, `updateTask`, `deleteTask`, `listSequences`, `createSequence`, `updateSequence`, `deleteSequence`, `listTemplates`, `createTemplate`, `updateTemplate`, `deleteTemplate`, `listPlaybooks`, `updatePlaybook`, `listTickets`, `createTicket`, `updateTicket`, `listTeam`, `inviteTeamMember`, `updateTeamMember`, and `deleteTeamMember`.

---

## 2. Test Execution Results (Post-Final Edit)

| Suite / Command | Scope Covered | Result | Status |
| :--- | :--- | :--- | :--- |
| `node backend/tests/rbac.test.mjs` | Core role matrix (`GET /api/auth/roles`, `/api/settings`, `/api/accounts/dashboard`, `/api/salary-structures`, `/api/hr/payroll`, `/api/hr/branches`, `/api/staff`) | **14 / 14 passed** | PASS |
| `node backend/tests/rbac-matrix.test.mjs` | Role blueprints, Branch Admin restrictions, Inactive custom role lockout (`ROLE_INACTIVE`), `hasFullAccess` per-page overrides, Own-Only scoping, privilege ceilings, delete guard | **7 / 7 passed** | PASS |
| `node backend/tests/auth-hardening.test.mjs` | Fail-closed JWT auth, header spoof rejection, session revocation/logout isolation, expired refresh, rate limiting, active-upload blocking, CORS, regex safety | **30 / 30 passed** | PASS |
| `node backend/tests/branch-global.test.mjs` | Active branch validation, preference persistence, Clients/Finance/Workspace/HR/Accounts/Roles branch filtering & branch rename cascade | **9 / 9 passed** | PASS |
| `node backend/tests/employee-rbac-auth-key.test.mjs` | Staff login provisioning, bcrypt/authKey lifecycle, role-mapped token permissions, password reset revocation, employee disable/delete cleanup | **14 / 14 passed** | PASS |
| `node backend/tests/user-logins.test.mjs` | Super Admin & Branch Admin login isolation, password reset rotation, self-protection, Own-Only `/hr/logins` | **6 / 6 passed** | PASS |
| `node backend/tests/rbac-complete-fix.test.mjs` | New regression suite: Built-in `Manager`/`Staff` method-level `DELETE` denial across 12+ HR/Finance/Accounts/Workspace routes, single-branch `Branch Admin` isolation across all modules, and multi-branch custom role (`[branchA, branchB]` vs `branchC`) aggregation & blocking | **4 / 4 passed** | PASS |
| Headless Puppeteer UI Verification (`scratch/e2e-rbac-ui.mjs`) against FE `:1234` & BE `:5001` | Browser E2E: Super Admin `/hr/roles` & Global `All Branches` access; Built-in Manager `canPage(..., 'delete')` UI gating (`false` on `/hr/staff`, `/accounts`, `/finance`; `true` on `/deals`, `/clients`); Branch Admin header branch lock (`[Bandra]`) & Admin-only route gating | **3 / 3 passed** | PASS |
| `cd frontend && npm run build` | Vite production bundle build (`dist/`) | Exited 0 (`29 modules transformed`, built in `814ms`) | PASS |

### Legacy Pre-Existing Suites Run Earlier Against Non-Seeded DB (For Transparency)
Earlier runs of legacy fixture-dependent suites against the non-demo-seeded MongoDB (`SEED_DEMO_DATA=false`) encountered failures unrelated to RBAC regressions:
- `backend/tests/workspace.test.mjs`: failed at line 102 (`404 !== 403`) on `PATCH /api/support/tickets/tk1` because static demo ticket `tk1` no longer exists.
- `backend/tests/finance.test.mjs`: failed at line 71 (`0 !== 2`) expecting pre-seeded propagations after `/api/propagations/reset`.
- `backend/tests/accounts.test.mjs`: 152/153 passed (1 assertion failure on `Current assets are reported` due to pre-existing DB ledger state).
- `backend/tests/branch.test.mjs`: 36/37 passed (1 assertion failure checking for legacy seeded branch name `'Andheri'`, which is no longer in the active branch master).
- `backend/tests/hr.test.mjs`: 61/64 passed (3 assertions on unauthenticated biometric webhook route `POST /api/hr/staff-attendance/punch` blocked by `restrictPunchToSelf`).

---

## 3. Detailed Regression Cases Verified (`rbac-complete-fix.test.mjs` & `scratch/e2e-rbac-ui.mjs`)

1. **TC-RBAC-FIX-01 — Built-In `Manager` Method-Level `DELETE` Denial:**
   - Verified `Manager` can `GET` `/api/staff`, `/api/invoices`, and `/api/accounts/expenses`, and can `DELETE` `/api/deals/:id` (`200`).
   - Verified `Manager` receives `403` on `DELETE` against `/api/staff/:id`, `/api/hr/staff-attendance/:id`, `/api/hr/leave/:id`, `/api/hr/offer-letters/:id`, `/api/invoices/:id`, `/api/propagations/:id`, `/api/accounts/sales/:id`, `/api/accounts/expenses/:id`, `/api/accounts/assets/:id`, `/api/accounts/emi/:id`, `/api/accounts/banking/accounts/:id`, and `/api/accounts/adjustment-entry/:id`.
2. **TC-RBAC-FIX-02 — Built-In `Staff` Method-Level `DELETE` Denial:**
   - Verified `Staff` receives `403` on `DELETE /api/deals/:id` and `DELETE /api/clients/:id`.
3. **TC-RBAC-FIX-03 — Single-Branch `Branch Admin` Cross-Branch Isolation:**
   - Pinned `Branch Admin` to primary active branch (`branchA`, e.g. `Bandra`) and seeded cross-branch records in secondary active branch (`branchB`).
   - Verified list endpoints exclude `branchB` records and direct cross-branch `GET / POST / PUT / PATCH / DELETE` requests return `403` across HR (`staff`, `staff-attendance`, `leave`, `offer-letters`, `salary-structures`), Finance (`propagations`, `/convert`, `invoices`), Accounts (`dashboard`, `reports/profit-loss`, `sales`, `expenses`, `assets`, `adjustment-entry/:id/post`, `banking/accounts`, `emi`), and Workspace (`projects`, `inbox`, `calendar/tasks`, `outreach/sequences`, `support/tickets`, `team`, `workspace/dashboard`).
4. **TC-RBAC-FIX-04 — Multi-Branch Restricted Custom Role (`[branchA, branchB]` excluding `branchC`):**
   - Verified list APIs without `?branch=` return records from both `branchA` and `branchB` while excluding `branchC` (`clients`, `accounts/expenses`, `staff`).
   - Verified direct `GET /api/clients/:branchCId` returns `403`, `?branch=<branchC>` returns empty client list, and `POST /api/accounts/expenses` targeting `branchC` or `'All Branches'` returns `403`.
5. **TC-UI-01..03 — Browser E2E UI RBAC & Header Branch Scope Lock:**
   - Verified `/hr/roles` renders system & custom roles with Global `All Branches` access for `Super Admin`.
   - Verified `window.canPage` for logged-in `Manager` returns `false` on `delete` for `/hr/staff`, `/accounts`, `/finance` and `true` on `/deals`, `/clients` (with `view`/`edit` allowed on `/hr/staff` and `/settings` denied).
   - Verified logged-in `Branch Admin` has `TesslyBranch.allowAll() === false`, branch dropdown restricted to `[Bandra]`, and `canPage` returns `false` for `/hr/roles`, `/settings`, and `/hr/branches` edits.
