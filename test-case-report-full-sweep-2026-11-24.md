# Test Case Report: Full Page Workflow, Functionality & Validation Sweep

**Date:** 24 November 2026
**Application:** Aedentek CRM (Tessly)
**Environments:** Vite dev `http://localhost:1234` + API `http://localhost:5001` (MongoDB `aedentek_crm`); isolated full-stack `http://localhost:5002` (DB `aedentek_crm_e2e`) for browser role sweeps.
**Roles used:** Admin, Manager, Staff (seed users).

---

## 1. Executive summary

| Area | Checks | Pass | Fail | Result |
| :--- | :---: | :---: | :---: | :---: |
| Backend integration suites (`npm test` in `backend`) | 590 | 590 | 0 | PASS |
| Browser page sweep, 3 roles x 43 routes (`e2e-all-pages.mjs`) | 143 | 143 | 0 | PASS (48 expected 403 screens) |
| Full-flow CRUD + UI walkthrough (`test-comprehensive-e2e-crud-all-flows.mjs`) | 50 | 48 | 2 | See finding F1 |
| API validation probe (new, 26 cases) | 26 | 26 | 0 | PASS |
| Client wizard UI validation (new, 8 cases) | 8 | 7 | 1 | See note N1 |
| Offer letters module UI (`test-offer-letters-module.mjs`) | 44 | 44 | 0 | PASS |
| Auth refresh / auto-logout UI (`test-token-refresh-and-auto-logout.mjs`) | 26 | 26 | 0 | PASS |
| Uncaught frontend JS errors during sweeps | 0 | | | PASS |

Legacy UI scripts that could not run meaningfully (see section 6) are **not counted** as passes or product failures.

---

## 2. Backend suites (all passed)

| Suite | Result |
| :--- | :--- |
| Auth | 14/14 |
| RBAC | 14/14 |
| Auth hardening | 21/21 |
| API integration | 9/9 |
| Invoices & propagations | 10/10 |
| Client 360 | 10/10 |
| HR & payroll | 134/134 |
| Accounts & finance (GL postings, credit notes, assets) | 153/153 |
| HR branches | 34/34 |
| EMI | 73/73 |
| Inward & expense | 42/42 |
| Dashboard range | 15/15 |
| EMI fees | 61/61 |

---

## 3. Page workflow sweep (browser, per role)

Each role logs in through the real login form and visits every route, recording JS errors, failed API calls, error screens and blank pages.

Routes covered: `/today`, `/clients/companies`, `/clients/new`, `/clients/service-types`, `/clients/project-stages`, `/deals/board`, `/deals/forecast`, `/projects`, `/inbox`, `/calendar`, `/outreach/sequences`, `/finance/invoices`, `/finance/propagations`, `/finance/settings`, all `/accounts/*` pages (dashboard, sales, credit-notes, expenses, expense-categories, inward-expenses, assets, asset-categories, emi, adjustment-entry, reports), all `/hr/*` pages (staff, staff/new, employees, attendance, leave, leave-types, shifts, branches, salary, payroll, advances, adjustments, offer-letters, offer-letter-templates), `/team`, `/library`, `/settings`, `/settings/theme`, `/support`, `/profile`.

Result across all three roles: **143 checks, 0 failed.** 48 of those were pages a role is correctly blocked from (access-restricted screen). Admin reaches every page; Manager is blocked from the HR masters/payroll pages and Settings; Staff is limited to the sales workspace (dashboard, clients, deals, projects, inbox, calendar, outreach), library, support and profile.

Also verified: unauthenticated deep link redirects to login; no page crashed or rendered blank; zero uncaught JS errors.

---

## 4. Functionality (CRUD flows, API + UI)

| Module | Cases | Result |
| :--- | :--- | :---: |
| Auth: login for 3 roles, JWT, token refresh, refreshed token valid | 7 | PASS |
| Clients: create, read, update, add website with expiry, social, document, list sub-collections, delete | 11 | PASS |
| Invoices: create, update status to paid, delete | 3 | PASS |
| Expenses: create, delete | 2 | PASS (see note N2) |
| EMI: create with custom date and fees, update with recalculated schedule, delete | 3 | PASS |
| HR: branch create/update/delete, employee create/delete | 5 | PASS |
| Masters: GST slab (auto CGST/SGST/IGST), project stage, service type create/delete | 6 | PASS |
| UI: login, directory rows, Client 360 with 9 tabs, invoices register, HR branches, deals board and toolbar | 9 | PASS |

---

## 5. Validation

### 5.1 API validation (all return the correct 4xx)

| ID | Case | Result |
| :--- | :--- | :--- |
| V-01 | Login with wrong password | 401 |
| V-02 | Login with empty body | 400 |
| V-03 | Request with no token / garbage token | 401 / 401 |
| V-04 | Create client with empty body | 400 "Company Name, Contact Person, and Email are required" |
| V-05 | Client agreement end before start | 400 "Agreement end date cannot be before the start date" |
| V-06 | Create invoice empty | 400 "clientName is required" |
| V-07 | Create expense empty / negative / non-numeric amount | 400 / 400 / 400 |
| V-08 | Create employee empty | 400 "First name is required" |
| V-09 | Create branch / GST slab / service type / project stage empty | 400 each |
| V-10 | EMI, credit note, asset, propagation empty | 400 each |
| V-11 | Unknown client id / delete unknown expense | 404 / 404 |
| V-12 | Staff: create GST slab, list expenses, list staff | 403 each |
| V-13 | Manager: write settings | 403 |
| V-14 | Manager: list invoices | 200 (allowed by design) |

### 5.2 UI validation (client wizard, new)

| ID | Case | Result |
| :--- | :--- | :---: |
| L-01 | Empty login submit stays on login | PASS |
| L-02 | Valid login reaches workspace | PASS |
| W-01 | Next with empty required fields stays on step 1 (blocked by browser required-field validation, no custom error summary shown) | PASS (see N1) |
| W-02 | Invalid email and short phone blocked at step 1 | PASS |
| W-03 | Valid step 1 advances to step 2 | PASS |
| W-04 | Previous returns to step 1, data kept | PASS |
| W-05 | No uncaught JS errors | PASS |

---

## 6. Findings and notes

| # | Severity | Finding |
| :--- | :--- | :--- |
| F1 | Low (test is stale) | `test-comprehensive-e2e-crud-all-flows.mjs` expects Manager and Staff to get 403 from `GET /api/settings`. The API intentionally returns 200 with only the shared sections (theme, invoice sender, bank details, GST) so every role can render pages and print invoices; write access is still Admin-only (confirmed 403). The test assertion should be updated, not the API. |
| F2 | Medium (FIXED) | The client create API accepted an invalid email and a 2-digit phone and saved the record (the GSTIN part of the original probe used the wrong field name, `gstin` instead of `gstNumber`, so it was not actually proven). Server-side checks now reject a bad email, a phone with fewer than 7 or more than 15 digits, and a malformed GSTIN (exempt/unregistered markers allowed) on both create and update; verified live and existing client suites still pass. |
| N1 | Info | Empty required fields are caught by native browser validation rather than the wizard's own error summary, so no styled error list appears. |
| N2 | Info | In the first run of the CRUD suite, two expense cases failed. They passed on re-run and by direct API call, so they were a transient clash with the backend suite running at the same time against the same database. |
| N3 | Info | Several older UI scripts are not runnable as written and were excluded: `test-suite`, `test-login`, `test-header`, `test-finance-pages`, `test-settings-pages`, `test-hr-module`, `test-accounts-module`, `test-templates-page`, `test-role-based-restrictions` (wrong ports or old harness, outdated selectors such as `input[type=email]` since the email field is `type=text`) and `test-client-360`, `test-wizard-ui`, `test-propagations-ui` (hardcoded `localhost:3000`). `test-wizard-ui` also still expects the old progress-bar layout removed in the recent stepper redesign. These need maintenance before they can gate releases. |

## 6b. Browser end-to-end flows (run against the isolated stack on port 5002)

Driven by a real headless browser as Admin. Each flow tests the empty/invalid case, then the valid case, then verifies the result and cleans up where the UI allows.

| ID | Flow | Result |
| :--- | :--- | :---: |
| F1.1-F1.7 | Client wizard: fill step 1, advance, agreement To-before-From blocked, valid step 2 with monthly billing, submit, appears in directory, delete via UI | PASS (7/7) |
| F2.1-F2.2 | Invoice builder: empty submit blocked; with registered client, B2B regime, line item and manual issuer, invoice is created and listed | PASS (2/2) |
| F3.1-F3.2 | Calendar: empty task blocked; valid task created and shown | PASS (2/2) |
| F4.1-F4.2 | Outreach: empty sequence blocked; valid sequence created and listed | PASS (2/2) |
| F5.1-F5.2 | Deals board: Add deal form opens, empty submit does not close it; deal created and shown on board | PASS (2/2) |
| F6.1-F6.2 | HR attendance: empty entry blocked; valid entry saved (dialog closes, record visible) | PASS (see note) |
| F7.1 | Payroll: run payroll for a period produces payroll run rows | PASS |
| F8.1-F8.3 | Leave: empty request shows "Employee, leave type and both dates are required"; To before From rejected ("To date must not be before the from date"); valid request saved (confirmed in the API as Pending) | PASS (see note) |
| F9.1 | Employee wizard: Next blocked on empty step 1 | PASS |
| F10.1 | Inbox: reply sent and shown | PASS |
| E | Uncaught JS errors across all flows | 0 |

Notes: in two cases my first assertion counted table rows or looked on page 1 of a paginated list (attendance shows 10 rows per page; leave has 6 pages), which made them look failed. The records themselves were saved, confirmed by the closed dialog and, for leave, by reading the API. These were test-script issues, not app bugs.

Observations from this run:
- **New deal button:** the page header with the "New deal" button was removed from the Deal board earlier. Deals can still be added with "+ Add deal" in each column, but there is no top-level button.
- **Invoice issuer:** with no saved sender profile, the invoice cannot be created until the collapsed "Company details" section is opened and a company name entered. The error says "Company / issuer name is required" but the field is hidden, which is easy to miss.
- **Not tested end to end:** employee wizard beyond the first-step block, payroll mark-paid/delete, drag-and-drop of deals between stages, invoice preview/print/PDF, document uploads in the client wizard, settings saves, and roles other than Admin in these write flows.
- Test records from these runs (E2E clients, invoice, task, sequence, deal, attendance, leave, payroll run) were created only in the isolated test database `aedentek_crm_e2e`, not in your main database. The client and invoice were deleted through the UI; the rest remain there.

### 6c. Second browser pass: previously untested flows (all PASS, 24/24)

| ID | Flow | Result |
| :--- | :--- | :---: |
| G1 | Employee wizard: all 5 steps (Personal, Employment, Salary, Bank, Portal) with required fields filled, submit, listed in HR directory, delete via UI | PASS (3/3) |
| G2 | Payroll: run for a new period creates a Draft run, View opens details, Finalize moves it to Finalized, Delete removes it | PASS (4/4) |
| G3 | Deals: mouse drag of a card to another column changes its stage (qualify to proposal), persists after reload; keyboard ArrowLeft moves it back one stage; original stage restored | PASS (3/3) |
| G4 | Invoice preview: shows invoice with totals and offers "Print / Save PDF" | PASS (3/3) |
| G5 | Client documents: add document row, attach file, submit, document listed under "Contracts & Documents" on Client 360; test client removed | PASS (4/4) |
| G6 | Settings: edit SMTP host, save, persists after reload; restored afterwards | PASS (2/2) |
| Manager / Staff | Each can create a client via the UI and remove it; each gets HTTP 403 when creating a GST slab (admin-only) | PASS (8/8) |
| E | Uncaught JS errors in all of the above | 0 |

Observations:
- **Staff and Manager could delete clients (FIXED).** Client deletion is now Admin-only: the API returns 403 for Manager and Staff, and the delete controls are hidden for them on the Client Directory and the client detail page. Verified in the browser per role and against the API; existing client, RBAC and CRUD suites still pass.
- The print/PDF control was confirmed present, but the actual PDF output was not opened or inspected.
- The browser automation could not click or type with real mouse/keyboard events in the Manager and Staff sessions (events never reached the page), while Admin worked. Those two roles were driven with scripted clicks and character insertion instead. This looks like a test-harness quirk, since links and typing worked with that method and no JS errors appeared, but I did not confirm it in a normal browser window.
- Still not covered: Manager/Staff access to every write flow (only client create/remove and one blocked admin API), Razorpay/SMTP connection tests (they need external services), and visual/print layout of the PDF.

## 7. Not covered

Pages were checked for loading, access and errors per role; deep per-field validation was probed on the API for every major module but through the UI only for login and the client wizard. Remaining wizard steps (agreement, billing, documents), invoice builder, payroll runs and calendar/inbox interactions were exercised only through the backend suites and the page sweep.

## 8. Cleanup needed

Three test clients named **ZZ Val Co** were created in the main `aedentek_crm` database while probing finding F2. My attempt to delete them was blocked by a safety check, so they are still there (ids `6b048e9284888bb998f0c424`, `...c428`, `...c42c`). Please delete them from the Client Directory.
