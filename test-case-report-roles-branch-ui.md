# Test Case Report — Roles & Access Circular Badge UI/UX & Branch Integration

**Date:** 2026-12-04  
**Scope:** Roles & Access (`/hr/roles`), Global Branch Integration (`Role.branches`, `TesslyBranch`, `/api/roles`, `/api/auth/*`, `/api/hr/branches/:id` rename cascade), and Circular Badge Stack UI/UX  
**Overall Result:** **38 / 38 Passed (100% Pass Rate)** across Backend Integration & Frontend Headless Browser E2E Suites

---

## 1. Summary of Implemented Changes

### A. Roles & Access Circular Badge Stack UI/UX (`frontend/assets/hr-Hr7xK2mQ.js`, `frontend/assets/hr-Hr7xK2mQ.css`)
- Replaced bulky multi-line chip lists in the Roles & Access table with centered, overlapping circular badge stacks (`CircleBadgeStack` / `.rl-circle-stack` / `.rl-circle`):
  - **All Access (`ALL`)**: Single vibrant royal-blue circle (`.rl-circle--all`) with white `ALL` label, crisp `2.5px` theme-card ring border, and hover tooltip. Shown when `branches` includes `All Branches` or when all catalog pages are enabled.
  - **Specific Items (Overlapping Purple Circles)**: Overlapping vibrant purple circles (`.rl-circle--item` with `-9px` overlap margin and white ring border) showing short codes (e.g., `BA`, `AN` for branches; `DB`, `CL`, `+15` for pages) with full-list tooltips on hover.
- Updated table headers to: `S NO | ROLE | DESCRIPTION | BRANCHES | ALLOWED PAGES | USERS | STATUS | ACTIONS`.
- Added light-mode and dark-mode styling (`:root[data-theme="dark"]`) so ring borders adapt automatically to `--card`.

### B. Full Branch Integration in Role & Page Access
- **Database Schema (`backend/src/models/Role.js`)**: Added indexed `branches: { type: [String], default: ['All Branches'], index: true }`.
- **Role API (`backend/src/controllers/roleController.js`)**:
  - `seedRoles()` ensures built-in `Admin`, `Manager`, and `Staff` roles default to `['All Branches']`, keeps `Admin` aligned with all catalog pages + `['All Branches']`, and backfills any existing custom roles missing `branches`.
  - `GET /api/roles` supports `?branch=`, returns active `branchCatalog` (`name`, `code`, `isDefault`), and computes KPIs scoped to the active branch filter (roles with `All Branches` remain visible alongside branch-specific roles).
  - `GET /api/roles/options` includes `branches` on each role option for the HR Employee form (`StaffFormPage` displays role branch scope in the summary).
  - `POST /api/roles` & `PUT /api/roles/:id` validate `branches` against active `Branch` documents (`normalizeRoleBranches`), rejecting empty arrays, inactive branches, and unknown branches with HTTP `400`, while locking `Admin` to `['All Branches']`.
- **Branch Rename Cascade (`backend/src/controllers/hrBranchController.js`)**: Renaming a branch via `PUT /api/hr/branches/:id` cascades the new name into `Role.branches`.
- **Auth & Session Scope (`backend/src/middleware/rbac.js`, `backend/src/routes/authRoutes.js`, `frontend/assets/index-DG0_cRQu.js`, `frontend/assets/branch-context.js`)**:
  - `resolveRolePolicy()` returns `allowedBranches` and attaches `req.user.allowedBranches`.
  - `/api/auth/login`, `/api/auth/refresh`, `/api/auth/me`, and `/api/auth/verify` return `user.allowedBranches`.
  - Frontend persists `tessly:allowedBranches` in `sessionStorage`; `TesslyBranch` and the top header branch selector (`BranchFilterBtn`) restrict branch choices to the role's allowed branches when the role is branch-scoped.
- **Roles & Access UI (`frontend/assets/hr-Hr7xK2mQ.js`)**:
  - Synced `RolesPage` with global `useGlobalBranch()` and added a toolbar branch filter (`data-testid="role-branch-filter"`).
  - Added **Branch Access Scope** pill selector inside the Create / Edit Role modal (`.rl-branches-bar` / `.rl-branch-pills`), with `All Branches` vs. individual active branches, Admin lock enforcement, and empty-selection validation.

---

## 2. Test Execution Matrix

| Suite | Command | Passed | Failed |
|---|---|---:|---:|
| Backend Global Branch Validation | `cd backend && node tests/branch-global.test.mjs` | 9 | 0 |
| Backend RBAC Integration | `cd backend && node tests/rbac.test.mjs` | 14 | 0 |
| Frontend Role Management E2E | `cd frontend && node test/test-role-management-e2e.mjs` | 8 | 0 |
| Frontend Roles & Branch UI/UX E2E | `cd frontend && node test/test-roles-branch-ui.mjs` | 7 | 0 |
| **Total** | | **38** | **0** |

---

## 3. Detailed Test Cases

### A. Roles & Branch UI/UX E2E (`frontend/test/test-roles-branch-ui.mjs`) — 7 / 7 Passed

| ID | Category | Test Case | Expected & Observed Result | Duration | Status |
|---|---|---|---|---:|---|
| `TC-RB-01` | UI/UX | Roles table displays `BRANCHES` and `ALLOWED PAGES` columns with centered circular badges | Headers `S NO \| ROLE \| DESCRIPTION \| BRANCHES \| ALLOWED PAGES \| USERS \| STATUS \| ACTIONS`; Admin renders blue `ALL` circles for both; Manager renders overlapping purple circles `DB, CL, +15` with `-9px` overlap | 1089 ms | **PASS** |
| `TC-RB-02` | Modal & CRUD | Create custom role with multi-branch selection (`Bandra` + `Andheri`) | Modal deselected `All Branches`, persisted `branches: ["Bandra", "Andheri"]` in MongoDB, and rendered overlapping `BA`, `AN` and `DB`, `PF`, `+2` circles | 1899 ms | **PASS** |
| `TC-RB-03` | Modal & CRUD | Create single-branch role (`Bandra` only) & verify directory | Created `Bandra Lead 72604` scoped to `["Bandra"]`, rendered single `BA` purple circle | 1415 ms | **PASS** |
| `TC-RB-04` | Branch Filtering | Toolbar branch filter & global header branch selector filter roles | Toolbar `Andheri` showed 4 rows (hid `Bandra Lead`, kept `Branch Ops` & system roles); global header `Bandra` showed 5 rows | 2830 ms | **PASS** |
| `TC-RB-05` | Admin Lock & Validation | Admin branch scope is locked; clearing all branches blocks save | Admin `All Branches` pill is selected & disabled; unchecking all branches on custom role keeps modal open with validation toast | 1347 ms | **PASS** |
| `TC-RB-06` | Auth & Header Scope | Employee assigned to Bandra-only role gets restricted branch scope | `/api/auth/login` returned `allowedBranches: ["Bandra"]`; top header `select.top__branch-select` locked to `["Bandra"]` | 2102 ms | **PASS** |
| `TC-RB-07` | Dark Theme UI | Circular badges & Branch Access modal render cleanly in dark mode | `data-theme="dark"` rendered with 0 `pageerror` exceptions | 3251 ms | **PASS** |

### B. Role Management Full CRUD & RBAC E2E (`frontend/test/test-role-management-e2e.mjs`) — 8 / 8 Passed

| ID | Test Case | Result | Status |
|---|---|---|---|
| `TC-ROLE-01` | Navigate to `/hr/roles` and verify seeded system roles | Admin, Manager, Staff system roles visible | **PASS** |
| `TC-ROLE-02` | Create custom role via themed modal UI with selected pages only | Created custom role (4 pages) and persisted in MongoDB | **PASS** |
| `TC-ROLE-03` | Custom role appears in Add Employee Login Role dropdown & assigns to employee | Assigned employee to custom role | **PASS** |
| `TC-ROLE-04` | Custom role API & delete protection (`409` in-use, `400` system role) | System & in-use deletion guards verified | **PASS** |
| `TC-ROLE-05` | Custom role API RBAC enforcement | Accounts & Invoices `200`; Staff, Payroll, Roles, Settings `403` | **PASS** |
| `TC-ROLE-06` | Custom role UI sidebar restriction & 403 route guard | Sidebar restricted to 4 items; 4 non-permitted URLs showed 403 | **PASS** |
| `TC-ROLE-07` | Update custom role via `PUT /api/roles/:id` & delete after unassigning employee | Renamed, verified update, cleanly deleted | **PASS** |
| `TC-ROLE-08` | Non-Admin roles (`Manager` & `Staff`) blocked from `/api/roles` | Strictly returned `403` | **PASS** |

### C. Backend Branch & RBAC Suites (`backend/tests/branch-global.test.mjs`, `backend/tests/rbac.test.mjs`) — 23 / 23 Passed
- **Global Branch Validation (`9/9`)**: Includes new Test #9 verifying `POST /api/roles` rejects inactive branches (`400`), unknown branches (`400`), and empty `branches: []` (`400`); `GET /api/roles?branch=` filtering and `branchCatalog`; `Admin` role branch lock (`['All Branches']`); and `PUT /api/hr/branches/:id` rename cascading into `Role.branches`.
- **RBAC Backend Integration (`14/14`)**: Verified role matrix, header/token resolution, and `200` / `403` enforcement across Admin, Manager, and Staff endpoints.

---

## 4. Visual Verification Screenshots

- **Roles & Access Directory (Light Mode — Circular Badges & Branch Column):** [01_roles_directory_circle_ui.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/roles-branch-ui/01_roles_directory_circle_ui.png)
- **Create Role Modal with Branch Access Scope Pills:** [02_create_role_branch_modal.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/roles-branch-ui/02_create_role_branch_modal.png)
- **Roles Directory Filtered by Branch (`Andheri`):** [03_roles_filtered_andheri.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/roles-branch-ui/03_roles_filtered_andheri.png)
- **Branch-Restricted Role User Session (Header Locked to `Bandra`):** [04_restricted_user_branch_scope.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/roles-branch-ui/04_restricted_user_branch_scope.png)
- **Roles & Access Directory (Dark Mode):** [05_roles_dark_mode.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/roles-branch-ui/05_roles_dark_mode.png)
