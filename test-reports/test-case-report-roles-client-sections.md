# Roles — Compact Inline Client Sections & Conditional Restrictions Test Case Report

**Date:** 2026-12-06  
**Environment:** Frontend `http://localhost:1234` · Backend `http://localhost:5001`  
**Automated E2E Suite:** [test-roles-client-sections-e2e.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/test/test-roles-client-sections-e2e.mjs)  
**Machine Results JSON:** [results.json](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/roles-client-sections-e2e/results.json)  
**Summary:** **8 / 8 E2E CASES PASSED (0 FAILED)**

---

## Scope Implemented & Verified
1. **Compact Inline List Under `Clients` Row Only When Accessible ([hr-Hr7xK2mQ.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/hr-Hr7xK2mQ.js), [hr-Hr7xK2mQ.css](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/hr-Hr7xK2mQ.css)):**
   - Removed the separate `Clients — Header Sections Access` card container.
   - Nested a compact inline list (`.rl-csec-inline`) directly beneath the `Clients` row (`/clients`) inside the **Workspace** card of the Page-Wise Permissions Matrix.
   - The compact list renders **only** when `Clients` View permission (`entry.view`) is checked (`All` / `Clear` mini buttons + live `X / 9` pill + compact checkbox chips for `General`, `Websites`, `Social`, `Login Credentials`, `Projects`, `Invoices`, `Payments`, `Monthly Billing`, `Contracts & Documents`), and hides immediately when `Clients` View is unchecked.
   - In the `Roles & Access` table, the `CLIENT SECTIONS` column displays `All 9` / `X / 9` when `/clients` is permitted and `—` when `/clients` is not enabled.
2. **Unlocked & Validated for All Roles Including `Super Admin` & `Universal Full Access` ([hr-Hr7xK2mQ.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/hr-Hr7xK2mQ.js), [roleController.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/controllers/roleController.js), [rbac.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/middleware/rbac.js), [index-DG0_cRQu.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/index-DG0_cRQu.js)):**
   - Removed the disabled/locked state on Client Section checkboxes and unlocked `All` / `Clear` controls for **all** roles including `Super Admin` and `Universal Full Access` (`hasFullAccess`) roles.
   - Enforced `>= 1` Client header section validation (`0 / 9` blocked with UI warning + HTTP `400`: `"Select at least 1 Client header section (0 / 9 selected)."`) for **all** roles including `Super Admin` and `Universal Full Access` when `/clients` is accessible.
   - When `/clients` View access is NOT enabled, saving with `0` Client sections is permitted cleanly (`201 Created`, storing `allowedClientSections: []`).
   - Removed `Super Admin` / `hasFullAccess` bypasses in `resolveRolePolicy()`, `clientSectionAllowed()`, and `window.getClientSections()` so configured `allowedClientSections` restrictions apply uniformly to every role.
3. **Client 360° Header, KPI & Backend API Enforcement ([clients-BBlHr9Zo.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/clients-BBlHr9Zo.js), [clientRoutes.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/routes/clientRoutes.js), [clientController.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/controllers/clientController.js), [clientSubController.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/controllers/clientSubController.js)):**
   - Only selected Client sections appear in the Client 360° header tab strip; financial & general KPI cards show `Restricted` when their section is denied; unauthorized `/api/clients/:id/...` endpoints return HTTP `403 CLIENT_SECTION_RESTRICTED`.

---

## Executed Test Cases

| Case ID | Scenario | Expected Behavior | Result | Observed Output |
| :--- | :--- | :--- | :--- | :--- |
| **TC-CS-01** | Super Admin Editable Checkboxes, Placement & Validation | Separate `.rl-csec-panel` removed; compact inline list nests under `Clients` with `9 / 9`, `All` / `Clear` controls and enabled checkboxes (`!disabled`) for `Super Admin`; clearing to `0 / 9` is blocked by UI validation & API `400`; `All` restores `9 / 9`; table `CLIENT SECTIONS` shows `All 9` | **PASS** | `separatePanels=0`, `isInsideMatrix=true`, `allCheckedAndEnabled=true`, `saClearedCount="0 / 9"`, `saBlockedInUi=true`, `saApiStatus=400`, `saRestoredCount="9 / 9"`, `saSecPill="All 9"` |
| **TC-CS-02** | Conditional Visibility & Min-1 Validation | Unchecking `Clients` View hides compact list and allows API save (`201`) with `0` Client sections; checking `Clients` shows `0 / 9` and blocks submit (`UI` + API `400`) when `0` sections checked | **PASS** | `hiddenWhenNoClients=true`, `visibleWhenClientsOn=true`, `noClientsStatus=201`, `badRoleApiStatus=400` |
| **TC-CS-03** | Subset Selection (`2 / 9`) & Save | Selecting `Websites` & `Projects` updates inline badge to `2 / 9`, saves role, and displays `2 / 9` in Roles table | **PASS** | `twoSecText="2 / 9"`, `countBadge="2 / 9"`, `savedSections=["Websites","Projects"]` |
| **TC-CS-04** | Client Directory KPI Masking | Logged-in user with `2 / 9` role sees `Portfolio Gross Billed: Restricted` and row Billed/Due `Restricted` | **PASS** | `loginAllowedSections=["Websites","Projects"]`, Directory KPI & row masked |
| **TC-CS-05** | Client 360° Tabs & KPI Masking | Renders only `['Websites', 'Projects']` tabs, defaults active tab to `Websites`, displays `2 / 9 sections` pill, and masks restricted KPIs | **PASS** | `tabs=["Websites","Projects"]`, `activeTab="Websites"`, `secPill="2 / 9 sections"`, 4 KPIs `Restricted` |
| **TC-CS-06** | Backend API Enforcement | Permitted `/lists/websites` & `/lists/projects` return `200`; `/lists/credentials`, `/lists/invoices`, `/lists/payments`, `/billing`, `POST /documents` return `403 CLIENT_SECTION_RESTRICTED`; `GET /:id` sets restricted `financialSummary` fields to `null` | **PASS** | `listWeb=200`, `listProj=200`, `listCred=403`, `listInv=403`, `listPay=403`, `getBill=403`, `postDoc=403`, `fin={totalBilled:null,totalPaid:null,totalOutstanding:null}` |
| **TC-CS-07** | Dynamic Expansion (`2 / 9` → `4 / 9`) | Adding `Invoices` & `Payments` unlocks 4 tabs, `4 / 9 sections` pill, `/lists/invoices` (`200`), and live INR totals (`₹ 50,000` / `₹ 20,000` / `₹ 30,000`) while `Account Lead` remains `Restricted` | **PASS** | `tabs=["Websites","Projects","Invoices","Payments"]`, `secPill="4 / 9 sections"`, KPIs verified |
| **TC-CS-JS-01** | Runtime Console Errors | Zero uncaught `pageerror`s during all flows | **PASS** | Zero errors |

---

## Companion Suites Re-Run After Final Edit
- [test-roles-superadmin-branch-e2e.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/test/test-roles-superadmin-branch-e2e.mjs): **7 / 7 PASSED (0 FAILED)**
- [test-zero-defaults-all-forms-e2e.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/test/test-zero-defaults-all-forms-e2e.mjs): **27 / 27 PASSED (0 FAILED)**
- [rbac.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/rbac.test.mjs): **14 / 14 PASSED**
- [rbac-matrix.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/rbac-matrix.test.mjs): **7 / 7 PASSED**
- [client.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/client.test.mjs): **10 / 10 PASSED**
- [client-modules.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/client-modules.test.mjs): **42 / 42 PASSED**
- [user-logins.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/user-logins.test.mjs): **6 / 6 PASSED**

## Visual Evidence
- Super Admin editable Client Sections (`9 / 9` + `All` / `Clear`): [00-super-admin-client-sections-enabled.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/roles-client-sections-e2e/00-super-admin-client-sections-enabled.png)
- Zero-section validation block: [01-role-validation-zero-client-sections.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/roles-client-sections-e2e/01-role-validation-zero-client-sections.png)
- Compact inline Client Sections (`2 / 9` under `Clients` row): [02-role-modal-2-of-9-sections.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/roles-client-sections-e2e/02-role-modal-2-of-9-sections.png)
- Client Directory restricted KPIs: [03-client-directory-restricted-kpis.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/roles-client-sections-e2e/03-client-directory-restricted-kpis.png)
- Client 360° (`2 / 9` tabs + `Restricted` KPIs): [04-client-360-restricted-tabs-and-kpis.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/roles-client-sections-e2e/04-client-360-restricted-tabs-and-kpis.png)
- Client 360° (`4 / 9` unlocked Financial KPIs): [05-client-360-4-of-9-unlocked.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/roles-client-sections-e2e/05-client-360-4-of-9-unlocked.png)
