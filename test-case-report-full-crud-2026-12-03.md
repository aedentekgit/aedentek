# Test Case Report — Full CRUD on Every Flow

**Date:** 3 December 2026 · **Role tested:** Admin (Ines Okafor) · **Build:** current working tree (uncommitted)
**Result:** Core create / read / update / delete works across all modules. **7 app bugs** and **4 missing UI actions** were found, plus 4 outdated tests.

| | Result |
|---|---|
| Backend API suites (27 files) | **1,228 assertions passed · 5 failed · 1 suite stopped early** (all failures explained in §4) |
| Extra API CRUD checks written for this run | **57 passed** (workspace, offer letters, templates, propagations, leave); 6 first-attempt failures were wrong field names in my own scripts, corrected and re-run |
| UI CRUD through the real forms | **13 pages: full create → read → update → delete passed** in the browser; 14 more partly in the UI, with the rest covered by the API (§3.2) |
| Bugs found | 1 High · 3 Medium · 3 Low (§2) |

> ⚠️ **Read §6 first.** At the start of this run the backend test suite was executed against the local dev database `aedentek_crm`, and six of its test files **reset** clients, invoices, propagations, admin settings and all workspace data to the seeded defaults. You chose to keep the seeded data. Every later test ran on an isolated copy.

---

## 1. How the testing was done

| Layer | What ran | Where |
|---|---|---|
| Backend API | All 27 backend test files in `backend/tests/` (CRUD sweep, accounts, HR, finance, invoices, EMI, clients, RBAC, auth…) | First on `aedentek_crm` (see §6), then the failing ones again on the copy |
| Extra API checks | Scripts written for this run covering the gaps in the suites: deals, calendar tasks, projects, outreach, team, support, playbooks, inbox, notices, offer letters, offer-letter templates, propagations and leave approve/reject | QA backend `:5003` |
| UI | A harness driving the real forms in a signed-in browser ([frontend/test/ui-crud-harness.js](frontend/test/ui-crud-harness.js)). For each page it opens *New/Add*, fills the required fields, saves, finds the new row, edits it, deletes it with the confirmation dialog, and records every API call with its HTTP status. Pages with custom flows were driven by hand. | QA frontend `:1240` → QA backend `:5003` |

**Isolated test environment:** database copy `aedentek_crm_qa` (70 collections, 3,834 documents; identical to the dev database at copy time), backend on port **5003**, Vite on port **1240**. The QA app's `/api/health` was checked and reported `aedentek_crm_qa`. Your dev app (`:1234` → `:5001` → `aedentek_crm`) was not touched after the copy was made. Every record created was tagged `QA…` and deleted at the end of its flow, except where the app has no delete (§3).

---

## 2. Bugs found

| ID | Severity | Bug | Where | Evidence |
|---|---|---|---|---|
| **B1** | 🔴 High | **"Today" is hard-coded as 14 Oct 2026 (10:42).** The app compares against this fixed date instead of the real date (3 Dec 2026). The effects are listed below the table. | `ui-D4_WaMI9.js` (`ko='2026-10-14'`, `Ao='10:42'`) plus copies in `calendar-CIrj7nP3.js` (8), `index-DG0_cRQu.js` (2), `inbox-CwF1R9X2.js` (2), `projects-CQivaU41.js` (2), `deals-C-DcLBbp.js` (1) | New task form default date = `2026-10-14`; both tasks created through the UI were saved with `due: 2026-10-14` |
| **B2** | 🟠 Medium | **Deals cannot be edited or deleted in the UI.** The deal drawer only offers stage buttons, *Mark lost*, *Mark won* and *Open client*. A mistyped deal name or value can't be fixed, and a duplicate deal can't be removed. | Deal board → deal drawer | API supports `PUT/PATCH/DELETE /api/deals/:id` (all pass) |
| **B3** | 🟠 Medium | **Calendar tasks cannot be edited.** The task drawer offers *Delete*, *Move to next day* and *Mark done*, but there's no way to change a task's title, type, time or contact. | Calendar → task drawer | API `PUT /api/calendar/tasks/:id` passes |
| **B4** | 🟠 Medium | **Outreach templates cannot be deleted in the UI.** The detail panel has *Copy*, *Duplicate* and *Edit* only. | Outreach › Templates | API `DELETE /api/outreach/templates/:id` passes |
| **B5** | 🟡 Low | **The New deal form labels the value "Value (USD)", but it's stored and shown in ₹.** Entering 5000 gave a card showing **₹5,000**. | Deal board → Add deal | Card text: `QADEAL3860 The Arden Hotel ₹5,000` |
| **B6** | 🟡 Low | **An invoice can be created with a due date before its issue date, and then can never be edited.** When no issue date is sent, it defaults to today and the "due ≥ issue" check is skipped (`dueDate 2026-12-01` → 201 Created). Every later edit of that invoice fails with *"Due date cannot be earlier than the issue date"*. With both dates sent, create correctly returns 400. | `POST /api/invoices` (`invoiceController.createInvoice`) | Reproduced on the QA backend; also the cause of 3 failures in `invoice-crud.test` |
| **B7** | 🟡 Low | **A salary structure created without a branch cannot be saved back unchanged.** Create accepts a blank branch, but sending the same record back to update returns *400 "Branch is required."* | `PUT /api/salary-structures/:id` | `crud-sweep.test`: *Salary structures · UPDATE — HTTP 400 "Branch is required."* |

**B1 effects:**
- **Calendar:** highlights 14 Oct as today, its "due today / next 7 days" counts use 14 Oct, and the **New task** form defaults to 14 Oct, so new tasks land 7 weeks in the past.
- **Sidebar:** the Calendar badge counts tasks due on 14 Oct.
- **Inbox:** labels 14 Oct messages as "Today".
- **Deal board:** marks a deal **late** only if its close date is before 14 Oct, so deals overdue since then are not flagged.
- **New deal form:** the default *Expected close* is 28 Nov, already in the past.

**Smaller observations (not counted as bugs, please confirm intent):**
- **O1:** Support tickets: `PATCH` with an unknown status (e.g. `Resolved`) is silently ignored but still returns **200 success**. Valid values are `open` / `answered` / `closed`. Suggest a 400.
- **O2:** An **approved** leave request can be deleted (200). Check whether that should be blocked or should restore the leave balance.
- **O3:** Projects have no *New project* or *Delete* in the UI, and the API has no `DELETE /projects/:id`. Projects are created via the API or client flows only.

---

## 3. Test cases by module

Legend: ✅ pass through the UI · 🅰️ verified through the API (no UI action, or not driven in the UI) · ⛔ action missing in the UI (bug) · — not applicable

### 3.1 Full UI CRUD — passed end to end (13 pages)

| # | Page | Create | Read (row shown) | Update (change shown) | Delete (confirm + row gone) | API calls observed |
|---|---|---|---|---|---|---|
| U01 | Accounts › Expenses | ✅ | ✅ | ✅ | ✅ | POST 201 · PUT 200 · DELETE 200 |
| U02 | Accounts › Sales | ✅ | ✅ | ✅ | ✅ | POST 201 · PUT 200 · DELETE 200 |
| U03 | Accounts › Credit Notes | ✅ | ✅ | ✅ | ✅ | POST 201 · PUT 200 · DELETE 200 |
| U04 | Accounts › Asset Records | ✅ | ✅ | ✅ (name; Asset ID is correctly locked) | ✅ | POST 201 · PUT 200 · DELETE 200 |
| U05 | Accounts › Adjustment Entry (journal voucher) | ✅ | ✅ | ✅ | ✅ | POST 201 · PUT 200 · DELETE 200 |
| U06 | Masters › Expense Categories | ✅ | ✅ | ✅ | ✅ | POST 201 · PUT 200 · DELETE 200 |
| U07 | Masters › Asset Categories | ✅ | ✅ | ✅ | ✅ | POST 201 · PUT 200 · DELETE 200 |
| U08 | People › Employees (All-in-one form) | ✅ | ✅ | ✅ | ✅ | POST 201 · PUT 200 · DELETE 200 |
| U09 | Masters › Leave Types | ✅ | ✅ | ✅ | ✅ | POST 201 · PUT 200 · DELETE 200 (run twice) |
| U10 | Masters › Branches | ✅ | ✅ | ✅ | ✅ | POST 201 · PUT 200 · DELETE 200 |
| U11 | Masters › Shifts | ✅ | ✅ | ✅ | ✅ | POST 201 · PUT 200 · DELETE 200 |
| U12 | Masters › Service Types | ✅ | ✅ | ✅ | ✅ | POST 201 · PUT 200 · DELETE 200 |
| U13 | Masters › Project Stages | ✅ | ✅ | ✅ | ✅ | POST 201 · PUT 200 · DELETE 200 |

**Validation seen working while filling forms:**
- **EMI:** *"Initial payment must be less than the product amount"*.
- **Adjustment entry:** *"The debit and credit accounts must be different"*.
- **Attendance:** logging attendance twice for the same person and day returns **409** (duplicate blocked).

### 3.2 Partly through the UI, the rest through the API

| # | Flow | Create | Read | Update | Delete | Notes |
|---|---|---|---|---|---|---|
| P01 | Accounts › EMI | ✅ | ✅ | 🅰️ (EMI suite, 72/73) | ✅ (incl. a plan with a paid instalment) | |
| P02 | Deal board | ✅ (Add deal → card in Qualify) | ✅ | ✅ stage move · ✅ Mark lost · ⛔ edit fields (B2) | ⛔ (B2) · 🅰️ API pass | Value label (B5) |
| P03 | Calendar tasks | ✅ (but dated 14 Oct, B1) | ✅ | ✅ Move to next day · ✅ Mark done · ⛔ edit (B3) | ✅ | |
| P04 | Outreach › Templates | ✅ | ✅ | ✅ (PATCH 200, new name shown) | ⛔ (B4) · 🅰️ API pass | |
| P05 | Outreach › Sequences | ✅ | ✅ | ✅ | 🅰️ API pass | |
| P06 | Team | ✅ Invite | ✅ | 🅰️ role / quota | 🅰️ | Only role, region, branch, quota and status are editable (by design) |
| P07 | HR › Salary Structures | ✅ | 🅰️ | 🅰️ (B7) | 🅰️ | HR suite 134/134 |
| P08 | HR › Salary Advances | ✅ | 🅰️ | 🅰️ | 🅰️ | |
| P09 | HR › Payroll Adjustments | ✅ | 🅰️ | 🅰️ | 🅰️ | |
| P10 | HR › Attendance | ✅ (duplicate → 409) | 🅰️ | 🅰️ | 🅰️ | |
| P11 | HR › Offer Letters | 🅰️ | 🅰️ | 🅰️ | 🅰️ | Form opens with all fields; created/updated/deleted via API (6/6) |
| P12 | Masters › Offer Letter Templates | 🅰️ | 🅰️ | 🅰️ | 🅰️ | 5/5 via API, no backend suite existed |
| P13 | Money › Commercial Propagations | 🅰️ | ✅ list | 🅰️ | 🅰️ | 4/4 via API + finance suite |
| P14 | HR › Leave Requests | 🅰️ apply | 🅰️ | 🅰️ edit · approve · reject | 🅰️ (O2) | 6/6 via API |

### 3.3 API only (UI not driven in this run)

| # | Flow | Coverage |
|---|---|---|
| A01 | Clients: registration wizard, directory, websites, credentials, documents, social, billing, projects/stages | `client` 17/17 · `client-modules` 42/42 · `client-documents` 6/6 · CRUD sweep |
| A02 | Money › Invoices (builder, discount, payments) | `invoice-crud` 40/43 (§4) · `invoice-builder` 28/28 · `invoice-discount` 41/41 |
| A03 | Accounts › Inward stock, banking accounts and transfers | `accounts` 153/153 · `inward-expense` 42/42 · CRUD sweep |
| A04 | Payroll run / finalize / pay | `hr` 134/134 |
| A05 | Support tickets | create 201 · close (status) 200 (O1) |
| A06 | Inbox | reply message 201 |
| A07 | Playbooks | read · update 200 |
| A08 | Notices | mark all read 200 |
| A09 | Projects | create 201 · read · update 200 (O3) |
| A10 | Settings, profiles, GST rates, roles | `settings-profiles` 48/48 · `api` 12/12 · `rbac` 14/14 · `workspace` 14/14 |
| A11 | Auth, sessions, branch scoping | `auth` 14/14 · `auth-hardening` 30/30 · `employee-rbac-auth-key` 14/14 · `branch` 34/34 · `branch-global` 8/8 |

---

## 4. Backend suite results

| Suite | Passed | Failed | Verdict |
|---|---:|---:|---|
| accounts | 153 | 0 | ✅ |
| hr | 134 | 0 | ✅ |
| crud-sweep | 247 | 1 | ⚠️ Real bug B7 |
| emi / emi-date / emi-fees | 172 | 1 | ⚠️ Outdated test (start date 1 Dec is now in the past, so the plan is correctly *Overdue*, not *Active*) |
| invoice-crud | 40 | 3 | ⚠️ Outdated test (fixed due date 1 Dec < today's issue date); also exposes B6 |
| enhancements | 15 | — | ⚠️ Stops at the client step: the test uses phone `"1"`, which the new 7–15-digit rule correctly rejects. Outdated test |
| All other 20 files | 467 | 0 | ✅ |
| **Total** | **1,228** | **5 + 1 stopped** | |

---

## 5. Recommendations
1. **Fix B1 first.** Replace the fixed `2026-10-14` / `10:42` constants with the real current date and time. It affects Calendar, Inbox, the Deal board, the sidebar badges and form defaults.
2. Add **Edit** and **Delete** to the deal drawer (B2), **Edit** to the calendar task drawer (B3) and **Delete** to Outreach templates (B4). The APIs already exist.
3. Change the deal value label to ₹ (B5).
4. Apply the "due ≥ issue" check after the default issue date is set (B6), and accept an existing blank branch on salary-structure update or require a branch on create (B7).
5. Update the four outdated tests to use dates relative to today and a valid phone number.
6. **Make the backend tests safe to run** (see §6): have them refuse to start unless `MONGODB_URI` points at a `_test` or `_qa` database, or default to such a database.

---

## 6. Data incident during this run

- **What happened:** the backend suite was started with the project's `.env`, which points at the dev database `aedentek_crm`. Six test files call reset endpoints, which deleted and re-seeded these areas at **10:59 on 3 Dec 2026**:

  | Test file | Endpoint | Data reset to seeded defaults |
  |---|---|---|
  | `api.test` (and a role check in `rbac.test`) | `POST /api/settings/reset` | Admin settings: theme, invoice sender, bank, GST, SMTP and other integrations |
  | `client.test` | `POST /api/clients/reset` | Clients |
  | `finance.test` | `POST /api/propagations/reset`, `/api/invoices/reset` | Commercial propagations, invoices |
  | `workspace.test` | `POST /api/workspace/reset` | Team, companies, people, deals, touchpoints, calendar tasks, projects, commission payouts, outreach sequences and templates, inbox, playbooks, notices, support tickets, dashboard metrics |

- **Not affected:** HR, Accounts and Masters data (those tests only create and then delete their own `QA` records). Live and staging servers were not touched.
- **Recovery:** none possible. The local MongoDB keeps no history of changes and there was no backup. You chose to keep the seeded data.
- **Backup now available:** a full dump of `aedentek_crm` as it stood right after the reset is in `/tmp/crm-qa-dump`.
- **After the incident:** every test ran on `aedentek_crm_qa`.

---

## 7. Not covered
- Manager and Staff roles. Only Admin was driven in the UI; role rules are covered by the `rbac`, `auth-hardening` and `employee-rbac-auth-key` suites.
- File uploads through the UI. The API attachment suites pass.
- PDF and print output of invoices and offer letters.
- The client registration wizard and the invoice builder were tested through the API only (§3.3).
- Mobile and tablet layouts. See the separate responsive audit report.

**Leftovers on the QA copy only:** one support ticket and one project created by the API checks (the app has no delete for these). The QA servers (`backend-qa`, `frontend-qa`) and the database `aedentek_crm_qa` can be removed or reused for re-runs.

---

## 8. Fixes applied (3 Dec 2026, same day)

All bugs in §2 are fixed and re-tested on the isolated QA copy. **Backend suites: 27/27 green, 1,258 assertions, 0 failures** (run against `aedentek_crm_qa` only).

| ID | Fix | Files | Re-test |
|---|---|---|---|
| B1 | Shared UI bundle now computes **today, now, this month/week/quarter** from the real clock (`globalThis.__tsToday`, `__tsNow`, `__tsMonthKey`, `__tsWeekStart/End`, `__tsMonthEnd`, `__tsQuarterStart/End`, `__tsQuarter`, …); about 30 hard-coded October-2026 dates across 8 bundles now use them; calendar opens on the current month; dashboard "Won in <month>", greeting by time of day; sidebar/forecast "Q4" label follows the quarter; backend dashboard month-to-date uses the real month | `ui-D4_WaMI9.js`, `calendar-CIrj7nP3.js`, `index-DG0_cRQu.js`, `inbox-CwF1R9X2.js`, `projects-CQivaU41.js`, `deals-C-DcLBbp.js`, `today-Ct90568H.js`, `team-CAxKfHRD.js`, `workspaceController.js` | Calendar shows Dec 2026 with 3 Dec as today; New task defaults to today; New deal expected close = today + 45; a deal closing 30 Nov is now flagged late |
| B2 | Deal drawer: **Edit** (opens the deal form pre-filled → `PUT`) and **Delete** (confirm → `DELETE`); API now also accepts a changed client | `index-DG0_cRQu.js`, `workspaceController.js` | Edit: PUT 200, card shows new name/₹7,500 · Delete: confirm dialog, DELETE 200, card removed |
| B3 | Calendar task drawer: **Edit** (task form pre-filled → `PUT`); API now also saves a changed client | `calendar-CIrj7nP3.js`, `index-DG0_cRQu.js`, `workspaceController.js` | PUT 200; title, type, time saved |
| B4 | Outreach template panel: **Delete** (confirm → `DELETE`, next template selected) | `outreach-DEhiXTGa.js` | DELETE 200, list 9 → 8 |
| B5 | "Value (USD)" / "Unit price (USD)" → **₹**; backend "moved to Won" notices format in ₹ (were `$`) | `index-DG0_cRQu.js`, `workspaceController.js` | Label reads "Value (₹)" |
| B6 | Invoice create fills the default issue date **before** validating, so "due ≥ issue" always applies | `invoiceController.js` | Past due date with no issue date → 400; future one → 201 and editable |
| B7 | Salary structure with no branch inherits the employee's branch (else the primary branch); saving with a blank branch keeps the existing one; unknown branches still rejected | `hrMasterControllers.js` | Create → branch "Bandra"; save-back → 200; bad branch → 400 |
| O1 | Support ticket: an invalid status now returns 400 instead of a silent 200 | `workspaceController.js` | 400 for "Resolved"; valid status still 200 |

**Tests updated** (were ageing, not app bugs): `invoice-crud` uses due dates relative to today; `emi` expects *Overdue* for a start date in the past; `enhancements` uses a valid phone number. `crud-sweep` passes unchanged after B7.

**Still open (need your decision):** O2 — approved leave can be deleted; O3 — no create/delete for projects in the UI.
