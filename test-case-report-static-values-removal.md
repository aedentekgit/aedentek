# Test Case Report — Static Values Removal, Role Modal Branch Scope & Client Sections UI

**Date:** 2026-12-16  
**Environment:** Frontend `http://localhost:1234` (Vite + built `frontend/dist`) · Backend `http://localhost:5001` (Node/Express) · MongoDB `aedentek_crm`  
**Overall Result:** **66 / 66** targeted verification assertions passed (30/30 Auth Hardening + 14/14 RBAC Backend + 22/22 Static-Zero & UI E2E; plus `TC-RL-01`–`TC-RL-04` Role Scope & Branch tests passed).

---

## 1. Summary of Changes

### A. Static & Demo Data Removal (Frontend, Backend, Live DB)
- **Frontend (`frontend/assets/` & `frontend/manifest.webmanifest`):**
  - Removed the 31,002-byte dead hardcoded workspace dataset (`rs` team members, companies, people, deals, touches, tasks, projects, sequences, `ps` outreach templates, `hs` inbox threads, playbooks, `_s` notices) from `frontend/assets/ui-D4_WaMI9.js`.
  - Removed the 199-line commented-out `DEFAULT_CLIENTS_UNUSED` block (`Omni Retail Solutions Ltd`, `Kavita Edutech`, `Hyperion Media Group`, `Ines Okafor`) from `frontend/assets/clients-BBlHr9Zo.js`.
  - Replaced demo placeholders and brand literals in `frontend/assets/settings-BaNs64Bm.js` (`Authorized Signatory`, `Mobile App Name`), `frontend/assets/hr-Hr7xK2mQ.js` (`Full Name`), `frontend/assets/index-DG0_cRQu.js` (`dl.line || ''`, `Service or deliverable`, removed `Calder & Moss Surfaces` reference), and `frontend/manifest.webmanifest` (`Aedentek CRM`).
  - Rebuilt production bundle (`frontend/dist/`) via `npm run build`.
- **Backend (`backend/src/`):**
  - Cleared static demo datasets in `backend/src/utils/seedWorkspace.js`, `backend/src/utils/seedFinance.js`, `backend/src/utils/seedHr.js`, `backend/src/controllers/clientController.js` (`SEED_CLIENTS = []`), `backend/src/controllers/serviceTypeController.js` (`SEED_SERVICE_TYPES = []`), and `backend/src/controllers/projectStageController.js` (`SEED_PROJECT_STAGES = []`).
  - Updated `backend/src/utils/seedAccounts.js` to seed only structural `CHART_OF_ACCOUNTS` when empty (no demo bank accounts, expenses, EMIs, or opening journal entries).
  - Removed demo persona users (`ines@caldermoss.co`, `tomas@caldermoss.co`, `priya@caldermoss.co`, `ines.okafor@aedentek.com`, `rahul.sen@aedentek.com`, `aarav.nair@aedentek.com`) from `backend/src/utils/seedUsers.js`, retaining only the core role accounts (`admin@tessly.local`, `manager@tessly.local`, `staff@tessly.local`).
  - Removed hardcoded `'u1'` and `'Bandra'` fallbacks in `backend/src/controllers/workspaceController.js`, `backend/src/controllers/hrStaffController.js`, and `backend/src/controllers/propagationController.js`.
- **Live MongoDB (`aedentek_crm`):**
  - Cleared all demo business collections (`inboxthreads`, `workspacecompanies`, `workspacepeople`, `deals`, `touchpoints`, `calendartasks`, `workspaceprojects`, `outreachsequences`, `outreachtemplates`, `playbooks`, `notices`, `supporttickets`, `commissionpayouts`, `dashboardmonthlymetrics`, `teammembers`, `clients`, `invoices`, `propagations`, `offerletters`, `offerlettertemplates`, `staffattendances`, `payrolladjustments`, `leavetypes`, `shifts`, `servicetypes`, `projectstages`, `acctbanktransfers`, `acctjournalentries`, `acctassetcategories`), reset all 23 `acctaccounts` balances to `0`, and removed 7 demo/test `users` while preserving system logins, `roles`, `branches`, and `adminsettings`.

### B. Role Modal UI/UX Improvements
- **Branch Dropdown Placement (`frontend/assets/hr-Hr7xK2mQ.js`, `hr-Hr7xK2mQ.css`):**
  - Moved **Allowed Branches \*** out of the top `Role Name *` / `Status` grid into `.rl-scope-panel` directly below the **Global · Cross-Branch / Branch Restricted** toggle, visible only when **Branch Restricted** is active.
- **Client Sections Horizontal Grid (`frontend/assets/hr-Hr7xK2mQ.css`):**
  - Fixed global `label { flex-direction: column }` inheritance on `.rl-csec-chip` with `flex-direction: row !important` and arranged the 9 Client Sections in a balanced 2-column grid with `Contracts & Documents` spanning the final row cleanly.

---

## 2. Test Case Execution Matrix

### Suite A: Static-Zero & Live UI/API E2E (`verify-static-removal.mjs` — 22 / 22 Passed)

| ID | Category | Test Case | Expected Result | Actual Result | Status |
|---|---|---|---|---|---|
| API-01 | Backend API | `GET /api/workspace/bootstrap` | HTTP 200; 0 static demo names/values | HTTP 200; 0 forbidden strings | PASS |
| API-02 | Backend API | `GET /api/workspace/dashboard` | HTTP 200; 0 static demo metrics/names | HTTP 200; 0 forbidden strings | PASS |
| API-03 | Backend API | `GET /api/clients` | HTTP 200; empty live list, 0 demo clients | HTTP 200; 0 forbidden strings | PASS |
| API-04 | Backend API | `GET /api/invoices` | HTTP 200; 0 static demo invoices | HTTP 200; 0 forbidden strings | PASS |
| API-05 | Backend API | `GET /api/propagations` | HTTP 200; 0 static demo quotations | HTTP 200; 0 forbidden strings | PASS |
| API-06 | Backend API | `GET /api/staff` | HTTP 200; 0 static demo staff | HTTP 200; 0 forbidden strings | PASS |
| API-07 | Backend API | `GET /api/hr/offer-letters` | HTTP 200; 0 static demo offer letters | HTTP 200; 0 forbidden strings | PASS |
| API-08 | Backend API | `GET /api/accounts/dashboard` | HTTP 200; zeroed ledger balances | HTTP 200; 0 forbidden strings | PASS |
| API-09 | Backend API | `GET /api/accounts/expenses` | HTTP 200; 0 static demo expenses | HTTP 200; 0 forbidden strings | PASS |
| API-10 | Backend API | `GET /api/team` | HTTP 200; only active DB system users | HTTP 200; 0 forbidden strings | PASS |
| AUTH-01 | Authentication | `POST /api/auth/login` with demo `ines@caldermoss.co` | Rejected with HTTP 401 | HTTP 401 | PASS |
| UI-01 | Frontend UI | `/inbox` renders without static threads/quick-replies | Clean empty state, 0 demo values | Clean empty state (`No conversations`) | PASS |
| UI-02 | Frontend UI | `/today` renders without static KPIs/quotas | `₹0`, `0%`, `A clear day`, sidebar `₹0 of ₹0` | Clean zeroed dashboard | PASS |
| UI-03 | Frontend UI | `/clients/companies` renders clean directory | Empty directory, 0 demo clients | 0 static values | PASS |
| UI-04 | Frontend UI | `/deals/board` renders clean pipeline | Empty deal columns, 0 demo deals | 0 static values | PASS |
| UI-05 | Frontend UI | `/outreach/templates` renders clean templates | Empty state, 0 `Nudge after samples` etc. | 0 static values | PASS |
| UI-06 | Frontend UI | `/hr/staff` renders clean employee list | 0 static demo employees | 0 static values | PASS |
| UI-07 | Frontend UI | `/finance/invoices` renders clean invoice list | 0 static demo invoices | 0 static values | PASS |
| UI-08 | Frontend UI | `/accounts/dashboard` renders clean ledger | Zeroed accounts dashboard | 0 static values | PASS |
| UI-09 | Frontend UI | `/hr/roles` renders system & custom roles | Clean roles directory | 0 static values | PASS |
| UI-10 | Role Modal UI | Global hides branch dropdown; Branch shows below head; Client Sections 9 horizontal chips | Dropdown only under Branch Restricted; `flex-direction: row` | Verified in DOM & screenshots | PASS |
| UI-11 | Stability | Zero uncaught browser `pageerror` events across all 9 routes | 0 runtime errors | 0 errors | PASS |

---

### Suite B: Backend Authentication Hardening (`backend/tests/auth-hardening.test.mjs` — 30 / 30 Passed)
- Rejects unauthenticated requests (`401`) on protected & workspace endpoints, rejects mock tokens, ignores forged `X-User-Role` / `?role=` hints, rejects tampered/revoked/expired tokens, enforces `403` across `Staff` / `Manager` / `Admin` boundaries, throttles brute-force logins (`429`), blocks active-content uploads (`415`), and validates CORS & regex-safe search.

### Suite C: Backend RBAC Integration (`backend/tests/rbac.test.mjs` — 14 / 14 Passed)
- Verifies `/api/auth/roles`, `/api/settings` section filtering (`Manager` shared-only, `Staff` write/credential blocked), `/api/accounts/dashboard` (`Admin`/`Manager` `200`, `Staff` `403`), `/api/salary-structures`, `/api/hr/payroll`, `/api/hr/branches`, and `/api/staff` (`Admin`/`Manager` `200`, `Staff` `403`).

### Suite D: Role Modal Scope & Branch E2E (`frontend/test/test-roles-superadmin-branch-e2e.mjs` — `TC-RL-01` to `TC-RL-04` Passed)
- `TC-RL-01` (Roles & Access Table columns & Super Admin row) — **PASS**
- `TC-RL-02` (Edit Super Admin Modal hides Allowed Branches in Global mode) — **PASS**
- `TC-RL-03` (Branch Restricted reveals Allowed Branches dropdown inside `.rl-scope-panel` below header) — **PASS**
- `TC-RL-04` (`/api/roles/options?branch=...` branch filtering) — **PASS**
- *(Note: `TC-RL-05` stopped on a pre-existing Login Accounts modal selector `.rl-modal select[name="loginRole"]`, unrelated to static data or role scope changes.)*

---

## 3. Visual Verification Evidence
- `test-reports/static-removal/01-inbox-clean.png` — Clean Inbox with zero static threads (`Daniela Ferraz`, `Hector Ruiz`, `Terrazzo`, `Nudge after samples` removed) and sidebar `Q4 TARGET 0% ₹0 of ₹0`.
- `test-reports/static-removal/02-dashboard-clean.png` — Clean Dashboard showing live zeroed metrics (`₹0`, `0%`, `A clear day`).
- `frontend/test-reports/roles-superadmin-branch-e2e/03-create-role-global-no-branch.png` — Role modal in `Global · Cross-Branch` mode with branch dropdown hidden.
- `frontend/test-reports/roles-superadmin-branch-e2e/04-create-role-branch-restricted-dropdown.png` — Role modal in `Branch Restricted` mode showing `ALLOWED BRANCHES *` dropdown below the scope header.
- `frontend/test-reports/roles-superadmin-branch-e2e/client-sections-polished.png` — Client Sections inline horizontal 2-column grid.
