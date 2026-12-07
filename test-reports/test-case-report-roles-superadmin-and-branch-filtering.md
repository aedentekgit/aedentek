# Roles & Access (`Super Admin`, Branch Scope & Branch-Filtered Role Options) — Test Case Report

**Date:** 2026-12-06  
**Environment:** Frontend `http://localhost:1234` · Backend `http://localhost:5001`  
**Automated E2E Suite:** [test-roles-superadmin-branch-e2e.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/test/test-roles-superadmin-branch-e2e.mjs)  
**Machine Results JSON:** [results.json](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/roles-superadmin-branch-e2e/results.json)  
**E2E Summary:** **7 / 7 PASSED (0 FAILED)**

---

## Changes Implemented & Verified
1. **Conditional Branch Picker in Roles Modal ([hr-Hr7xK2mQ.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/hr-Hr7xK2mQ.js)):**
   - When `Global · Cross-Branch` (`accessScope === 'global'`) is selected, `Allowed Branches *` is hidden.
   - When `Branch Restricted` (`accessScope === 'branch'`) is selected, the multi-select `Allowed Branches *` dropdown appears (with active branches selectable directly and no `All Branches` option).
2. **Branch-Filtered Available Roles (Frontend + Backend API):**
   - Backend `GET /api/roles/options?branch=<name>` ([roleController.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/controllers/roleController.js)) filters roles via `roleSupportsBranch()`.
   - `POST/PUT /api/hr/logins` ([userLoginController.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/controllers/userLoginController.js)) and `POST/PUT /api/staff` ([hrStaffController.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/controllers/hrStaffController.js)) reject assigning a branch-restricted role to an incompatible branch with HTTP `400`.
   - Frontend `Login Accounts` modal and `Add/Edit Employee` form dynamically filter available roles based on the selected branch and clear incompatible selections automatically when switching branches.
3. **Rename `Admin` → `Super Admin`:**
   - Updated system seed & auto-migration in `roleController.js` (`SYSTEM_ROLE_SEEDS` / `seedRoles()`), user count aggregation (`countUsersForRole`), and UI role displays/selectors across `hr-Hr7xK2mQ.js`, `clients-BBlHr9Zo.js`, and `index-DG0_cRQu.js`.
4. **Removed `TYPE` Table Column & Restored Page-Wise Permissions Matrix Alongside Client Header Sections:**
   - Removed the `TYPE` (`System` / `Custom`) column from the `Roles & Access` table and added `CLIENT SECTIONS`; aligned table column styling in [hr-Hr7xK2mQ.css](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/hr-Hr7xK2mQ.css).
   - Restored `.rl-presets-bar` and `.rl-perm-grid` (33 pages across all 7 module groups) inside Create/Edit Role modals right below the `Clients — Header Sections Access *` selector.

---

## E2E Test Cases Executed

| Case ID | Module / Scenario | Expected Behavior | Result | Observed Result |
| :--- | :--- | :--- | :--- | :--- |
| **TC-RL-01** | Roles & Access Table | Columns are `S NO \| ROLE \| SCOPE \| BRANCHES \| CLIENT SECTIONS \| ALLOWED PAGES \| USERS \| STATUS \| ACTIONS`; `TYPE` column & pills removed; `Admin` renamed to `Super Admin` with user count intact | **PASS** | `ths` verified without `TYPE`, `typeCells=0`, `Super Admin` row present with `5 users`, `hasOldAdmin=false` |
| **TC-RL-02** | Edit `Super Admin` Modal | Heading & input show `Super Admin`; `Allowed Branches *` hidden in `Global` mode; full `Page-Wise Permissions Matrix` (`33` pages) & `Client Sections` (`9`) rendered | **PASS** | `title="Edit Role — Super Admin"`, `roleNameVal="Super Admin"`, `hasBranchField=false`, `matrixPageRows=33`, `clientSecCount=9` |
| **TC-RL-03** | Create Role Scope & Multi-Branch Picker | Default `Global` hides `Allowed Branches *`; clicking `Branch Restricted` shows `Allowed Branches *` multi-select without `All Branches`; selecting `Andheri` saves `accessScope: 'branch'`, `branches: ['Andheri']` | **PASS** | `branchDdVisible` flips `false` → `true`, `hasAllOption=false`, saved row renders with `Branch` scope & `Andheri` |
| **TC-RL-04** | Role Options API Filtering (`GET /api/roles/options`) | `?branch=Andheri` includes branch role `BranchOps_*` + global roles (`Super Admin`, `Manager`, `Staff`, `Accountant`); `?branch=Bandra` excludes `BranchOps_*` | **PASS** | Verified both responses (`200 OK`) |
| **TC-RL-05** | Login Accounts Branch-Filtered Roles (`/hr/logins`) | Role dropdown empty (`Select branch first…`) before selecting Home Branch; lists valid roles on `Andheri`; excludes `BranchOps_*` & clears value to `""` on `Bandra`; API rejects mismatch (`400`) | **PASS** | UI cleared to `""`, `POST /api/hr/logins` mismatch returned HTTP `400` |
| **TC-RL-06** | Add Employee Branch-Filtered Roles (`/hr/staff/new`) | Role dropdown empty without branch; lists `BranchOps_*` for `Andheri`; excludes & clears on `Bandra`; API rejects mismatch (`400`) | **PASS** | UI cleared to `""`, `POST /api/staff` mismatch returned HTTP `400` |
| **TC-RL-JS-01** | Runtime Console Check | Zero uncaught `pageerror`s across Roles, Logins, and Staff pages | **PASS** | Zero errors |

---

## Backend Integration Suites Run
- `node backend/tests/rbac.test.mjs`: **14 / 14 PASSED**
- `node backend/tests/rbac-matrix.test.mjs`: **7 / 7 PASSED**
- `node backend/tests/user-logins.test.mjs`: **6 / 6 PASSED**
- `node backend/tests/employee-rbac-auth-key.test.mjs`: **14 / 14 PASSED**
- `node backend/tests/branch-global.test.mjs`: **9 / 9 PASSED**
- `node backend/tests/finance.test.mjs`: **10 / 10 PASSED**
- `node backend/tests/client.test.mjs`: **10 / 10 PASSED**

---

## Visual Verification Screenshots
- Roles & Access table (`TYPE` removed, `Super Admin` active): [01-roles-table.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/roles-superadmin-branch-e2e/01-roles-table.png)
- Edit `Super Admin` modal (no matrix, no branch field): [02-edit-super-admin-modal.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/roles-superadmin-branch-e2e/02-edit-super-admin-modal.png)
- Create New Role in `Global · Cross-Branch` mode (no branch field): [03-create-role-global-no-branch.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/roles-superadmin-branch-e2e/03-create-role-global-no-branch.png)
- Create New Role in `Branch Restricted` mode (multi-select active branches only): [04-create-role-branch-restricted-dropdown.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/roles-superadmin-branch-e2e/04-create-role-branch-restricted-dropdown.png)
- Login Accounts modal (`Andheri` showing branch-restricted role): [05-logins-branchA-roles.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/roles-superadmin-branch-e2e/05-logins-branchA-roles.png)
- Login Accounts modal (`Bandra` excluding incompatible role & clearing selection): [06-logins-branchB-filtered.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/roles-superadmin-branch-e2e/06-logins-branchB-filtered.png)
- Add Employee form (`Andheri` branch selected with zero default inputs/dropdowns): [07-staff-branchA-roles.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/roles-superadmin-branch-e2e/07-staff-branchA-roles.png)
