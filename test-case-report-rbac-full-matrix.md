# Role-Based Access Control (RBAC) — Integration & Test Case Report

**Date:** December 6, 2026  
**Workspace:** `/Users/aedenteka/Downloads/Projects/CRM/Aedentek CRM/Aedentek CRM`  
**Servers Tested:** Backend (`http://localhost:5001` / isolated `:5011`) · Frontend (`http://localhost:1234` / isolated `:1244`) · Database (`aedentek_crm`)

---

## 1. Summary of Implemented RBAC Architecture

The full two-layer RBAC specification has been integrated symmetrically across the backend (`backend/`) and frontend (`frontend/`):

1. **Page Catalog & Rules ([pages.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/config/pages.js)):**
   - Defines `PAGE_CATALOG`, `ALL_CATALOG_PATHS`, `ADMIN_ONLY_PAGES` (`/settings`, `/hr/roles`), `READ_ONLY_PAGES` (`/today`), `SHARED_MASTER_PAGES`, `OWN_SCOPABLE_PAGES` (`/today`, `/clients`, `/projects`, `/deals`, `/inbox`, `/calendar`, `/outreach`, `/hr/logins`), and `RESERVED_ROLE_NAMES`.
   - Enforces matrix normalization via `normalizeAccess()`, `navFromAccess()`, and `buildAccessFromPages()`.
2. **Role Data Model ([Role.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/models/Role.js)):**
   - Added `key` (auto-derived stable machine identifier), `isActive`, `accessScope` (`'global' | 'branch'`), `branches`, `branchUniversalAccess`, `hasFullAccess`, `permissionTokens`, and `access` (`{ [path]: { view, edit, delete, own? } }`).
   - `pre('validate')` and `pre('save')` hooks keep `key`, `status`/`isActive`, `accessScope`/`branches`, and `*` token synchronized.
3. **Backend Authorization & Auth Token Claims ([rbac.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/middleware/rbac.js), [authRoutes.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/routes/authRoutes.js)):**
   - `isSuperAdminUser()` separates true **Super Admin** (`key: 'admin'`, cross-branch, full access) from **Branch Admin** (`key: 'branchadmin'`, branch-scoped full operational access excluding `/settings`, `/hr/roles`, and Shared Master writes) and from custom `hasFullAccess` roles (whose explicit `access` restrictions always win).
   - `pageAccess()` enforces the exact precedence order: Inactive check -> Admin-only gate -> Read-only gate -> Shared Master write gate -> Explicit `access[page]` entry -> Universal `hasFullAccess` fallback -> Legacy `allowedPages` fallback.
   - `authenticateUser()` and `/api/auth/login` / `/api/auth/refresh` immediately reject inactive roles with `403 ROLE_INACTIVE`.
   - Exposes `checkPage()`, `requireSuperAdmin()`, and `isPageOwnOnly()` across route and controller layers ([roleRoutes.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/routes/roleRoutes.js), [settingsRoutes.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/routes/settingsRoutes.js), [clientRoutes.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/routes/clientRoutes.js)).
4. **Privilege Ceilings, Branch Scope & Own-Only Enforcement ([roleController.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/controllers/roleController.js), [branchHelper.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/utils/branchHelper.js), [hrStaffController.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/controllers/hrStaffController.js), [clientController.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/controllers/clientController.js), [workspaceController.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/controllers/workspaceController.js)):**
   - Seeded blueprints: `Admin`, `Branch Admin`, `Manager`, `Staff`, `Accountant`.
   - Enforces `grantDenial`, `roleBranchesDenial`, `roleAssignDenial`, `RESERVED_ROLE_NAMES`, system lockout protection on root `Admin`, and delete protection (`409` when assigned users exist, `400` on system roles).
   - `resolveUserBranchScope()`, `canUserAccessBranch()`, and `isPageOwnOnly()` isolate branch and own-only records on Clients, Deals, Projects, and Tasks.
5. **Frontend RBAC Engine, Auto UI Action Gating & Redesigned Roles Matrix UI ([index-DG0_cRQu.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/index-DG0_cRQu.js), [hr-Hr7xK2mQ.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/hr-Hr7xK2mQ.js), [hr-Hr7xK2mQ.css](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/hr-Hr7xK2mQ.css), [index.html](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/index.html)):**
   - Added `window.canPage()`, `window.isPageOwnOnly()`, `window.isSuperAdminSession()`, and `rbacApplyUi()` (`MutationObserver` on `#main`) to hide unauthorized Delete buttons (`.rbac-hide`) and lock unauthorized New/Edit/Submit buttons (`data-rbac-locked="1"`).
   - Upgraded `RolesPage` directory with Scope pills (`Global` / `Branch` / `Full` / `Own`), Scope filter dropdown, inline Active/Inactive toggle switch (`PATCH /api/roles/:id/toggle-active`), while preserving the overlapping circular badge stacks (`ALL` blue circle and purple code circles).
   - Redesigned the Role Editor Modal header & scope controls: replaced the modal `Description` input inside `.rl-identity-card` with a theme-based `Allowed Branches *` multi-select dropdown (`.rl-branch-dd` using native `.select` & `.theme-dropdown` tokens with circular `ALL` / branch code badges), simplified the `.rl-scope-panel` with single-line segmented controls (`Global · Cross-Branch` / `Branch Restricted`) and compact single-line horizontal toggle rows (`.rl-toggle-card` with `.rl-switch` for `Universal Full Access` and `Branch-Wide Record Default`), and domain matrix cards featuring `All | View | Edit | Del` bulk controls and per-page `V | E | D | OWN` checkboxes.
6. **Portal Login Accounts Directory (`/hr/logins` — [userLoginController.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/controllers/userLoginController.js), [hrRoutes.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/routes/hrRoutes.js), [hr-Hr7xK2mQ.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/hr-Hr7xK2mQ.js)):**
   - Added `/hr/logins` (`Login Accounts`) under **Studio & System** (`ownScopable: true`) with full `view`, `edit`, `delete`, and `own` RBAC controls seeded for `Admin` and `Branch Admin`.
   - Exposed `GET /api/hr/logins`, `POST /api/hr/logins`, `PUT /api/hr/logins/:id`, `PATCH /api/hr/logins/:id/toggle-active`, and `DELETE /api/hr/logins/:id` with branch isolation, own-only filtering, privilege-escalation guards (`grantDenial`), `authKey` rotation on password change, and self-protection checks.
   - Added the **Login Accounts** link under **STUDIO** in the sidebar ([index-DG0_cRQu.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/index-DG0_cRQu.js)) and built `UserLoginsPage` with KPIs, filters, inline Active toggle, and Create/Edit/Password-Reset modals.

---

## 2. Test Execution Summary (Post-Final-Edit Runs)

| Suite | File | Scope | Passed | Failed | Result |
| :--- | :--- | :--- | :---: | :---: | :--- |
| RBAC Core API | [rbac.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/rbac.test.mjs) | Auth roles, settings, accounts, payroll, staff gates | 14 | 0 | PASS |
| Full RBAC Matrix API | [rbac-matrix.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/rbac-matrix.test.mjs) | Branch Admin, `ROLE_INACTIVE`, `hasFullAccess` overrides, Own-Only, privilege ceilings, delete guards | 7 | 0 | PASS |
| Global Branch Scoping API | [branch-global.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/branch-global.test.mjs) | Cross-module branch validation, filtering & cascade | 9 | 0 | PASS |
| Auth Hardening API | [auth-hardening.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/auth-hardening.test.mjs) | JWT signature, spoofing rejection, revocation, upload & CORS checks | 30 | 0 | PASS |
| Client 360 Management API | [client.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/client.test.mjs) | Client CRUD & sub-modules regression check | 10 | 0 | PASS |
| Invoices & Propagations API | [finance.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/finance.test.mjs) | Invoices & proposals regression check | 10 | 0 | PASS |
| HR & Payroll API | [hr.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/hr.test.mjs) | Employees, biometric punch, leaves, salary & payroll regression | 134 | 0 | PASS |
| Portal Login Accounts API | [user-logins.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/user-logins.test.mjs) | Login accounts CRUD, branch/own-only scope, privilege ceilings, password reset | 6 | 0 | PASS |
| Role CRUD & API E2E | [test-role-management-e2e.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/test/test-role-management-e2e.mjs) | Role modal creation, employee assignment, sidebar/API enforcement | 8 | 0 | PASS |
| Roles & Branch UI/UX E2E | [test-roles-branch-ui.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/test/test-roles-branch-ui.mjs) | Circular badges, multi-branch pills, header branch lock, dark mode | 7 | 0 | PASS |
| Full RBAC Matrix E2E | [test-rbac-full-matrix-e2e.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/test/test-rbac-full-matrix-e2e.mjs) | Directory matrix, V/E/D/Own modal, Branch Admin, View-Only UI gating, Own-Only, Inactive role toggle | 6 | 0 | PASS |
| Role Restrictions E2E | [test-role-based-restrictions.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/test/test-role-based-restrictions.mjs) | Admin/Manager/Staff sidebar, 403 views, client-switch server defense | 44 | 0 | PASS |
| Portal Login Accounts E2E | [test-user-logins-e2e.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/test/test-user-logins-e2e.mjs) | Studio sidebar Login Accounts navigation, create/edit/toggle-active/delete UI, password reset | 4 | 0 | PASS |
| **TOTAL** | **13 Automated Test Suites** | **Backend Integration + Browser E2E** | **289** | **0** | **100% PASS** |

---

## 3. Detailed Test Cases Verified

### 3.1 Backend RBAC Matrix & Enforcement (`backend/tests/rbac-matrix.test.mjs`)

| Test ID | Scenario Verified | Expected Behavior | Result |
| :--- | :--- | :--- | :--- |
| `RBAC-BE-01` | Seeded Role Blueprints & Catalog Metadata | `GET /api/roles` returns `admin`, `branchadmin`, `manager`, `staff`, `accountant` plus `ownScopablePages`, `readOnlyPages`, `sharedMasterPages`, and `adminOnlyPages`. | PASS |
| `RBAC-BE-02` | Super Admin vs Branch Admin Boundary | Branch Admin (`Bandra`) gets `200` on branch clients, `/api/accounts/dashboard`, `/api/hr/payroll`; sees only `Bandra` clients; gets `403` on `/api/roles`, `GET /api/settings/smtp`, `PUT /api/settings`, `POST /api/hr/branches`, `POST /api/hr/leave-types`. | PASS |
| `RBAC-BE-03` | Inactive Role Immediate Rejection | Toggling a role inactive via `PATCH /api/roles/:id/toggle-active` rejects both active JWTs and `/api/auth/login` with `403` (`code: 'ROLE_INACTIVE'`); re-activating restores login (`200`). | PASS |
| `RBAC-BE-04` | Explicit Matrix Override vs `hasFullAccess` | With `hasFullAccess: true`, explicit `/accounts: { view: false }` returns `403`, `/today` strips `edit`/`delete`, `/clients` & `/deals` allow `GET` (`200`) and deny `POST`/`DELETE` (`403`). | PASS |
| `RBAC-BE-05` | Own-Only Scoping (`/clients`, `/deals`) | Same-branch users with `own: true` see only own records in list responses and receive `403` on direct `GET`/`DELETE` of other users' records; switching `own: false` restores branch-wide visibility. | PASS |
| `RBAC-BE-06` | Privilege Ceilings & Lockout Guards | Creating a role with reserved name `Super Admin` fails (`400`); stripping `/hr/roles` or `/settings` from root `Admin` fails (`400`); deactivating root `Admin` fails (`400`); deleting `Admin` or `Branch Admin` is blocked. | PASS |
| `RBAC-BE-07` | Custom Role Delete Guard | Deleting a custom role assigned to a user returns `409 Conflict`; once unassigned, deletion succeeds (`200`). | PASS |

### 3.2 Frontend RBAC Matrix E2E (`frontend/test/test-rbac-full-matrix-e2e.mjs`)

| Test ID | Scenario Verified | Screenshot Evidence | Result |
| :--- | :--- | :--- | :--- |
| `TC-RBAC-UI-01` | Super Admin views `/hr/roles` directory with Scope pills (`Global`/`Branch`/`Full`), Image-1 circular badges, Scope filter, and inline Active toggle switches. | [01-roles-directory-matrix.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/rbac-full-matrix/01-roles-directory-matrix.png) | PASS |
| `TC-RBAC-UI-02` | Create Role Matrix modal exposes Access Scope (`Global` vs `Branch`), Universal Full Access, Branch-wide Default, read-only `/today` locks (`RO`), and `V/E/D/Own` columns. | [02-role-matrix-modal.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/rbac-full-matrix/02-role-matrix-modal.png) | PASS |
| `TC-RBAC-UI-03` | Submitting the Role Matrix modal persists `accessScope: 'branch'`, `branches: ['Bandra']`, and per-page `{ view, edit, delete, own }` flags into MongoDB. | Verified via DB & API round-trip | PASS |
| `TC-RBAC-UI-04` | Branch Admin user renders `403 Access Restricted` on `/settings` and `/hr/roles`, while loading `/accounts` normally in branch scope (`Bandra`). | [03-branch-admin-settings-blocked.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/rbac-full-matrix/03-branch-admin-settings-blocked.png) / [04-branch-admin-accounts-allowed.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/rbac-full-matrix/04-branch-admin-accounts-allowed.png) | PASS |
| `TC-RBAC-UI-05` | View-Only & Own-Only user on `/clients` sees only own client records, has New/Create controls locked (`data-rbac-locked="1"`), and Delete buttons hidden (`.rbac-hide`). | [05-view-only-ui-gating.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/rbac-full-matrix/05-view-only-ui-gating.png) | PASS |
| `TC-RBAC-UI-06` | Toggling the custom role to `Inactive` in `/hr/roles` blocks login on `/login` with the inactive role error banner. | [06-inactive-role-login-blocked.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/rbac-full-matrix/06-inactive-role-login-blocked.png) | PASS |

### 3.3 Portal Login Accounts Backend & E2E ([user-logins.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/user-logins.test.mjs) & [test-user-logins-e2e.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/test/test-user-logins-e2e.mjs))

| Test ID | Scenario Verified | Evidence / Scope | Result |
| :--- | :--- | :--- | :--- |
| `LOGINS-BE-01..06` | Catalog presence of `/hr/logins`, Admin & Branch Admin seeding, branch-scoped & own-only filtering, Admin assignment ceiling (`403`), password reset (`authKey` rotation), toggle-active & self-deletion guards | Backend API assertions (`6/6`) | PASS |
| `TC-LOGINS-01..04` | Sidebar `STUDIO -> Login Accounts` navigation with collapsed HR menu, Create Login modal, Edit & password reset, inline Active toggle & deletion | [02-login-accounts-directory.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/user-logins/02-login-accounts-directory.png) / [03-create-login-modal.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/user-logins/03-create-login-modal.png) (`4/4`) | PASS |
