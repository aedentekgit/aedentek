# Responsive UI/UX Audit & Optimisation — Report

**Date:** 2026-12-01 · **Scope:** every page of the frontend plus each page's main create form/builder · **Result:** all 46 pages render without horizontal overflow, overlapping controls or clipped content at all 13 tested widths (details and the few known leftovers below).

---

## 1. How the audit was done

Instead of eyeballing a handful of screens, an automated harness measures every page at every width:

* **Tool:** [`frontend/test/responsive-audit.js`](frontend/test/responsive-audit.js). It mounts the signed-in app in a same-origin `<iframe>`, resizes that iframe to each test viewport (so the app's media queries respond exactly as on a real device) and measures the live layout.
* **What it measures per page × width:**
  | Check | Meaning |
  |---|---|
  | `overflow` | any element extending past the screen edge (outside intentional scroll areas) |
  | `pageOverflow` | content sticking out of the page column (eats the gutter / misaligns edges) |
  | `overlap` | interactive controls (buttons, inputs, links, chips) covering each other |
  | `clipped` | text cut off with no ellipsis (content silently lost) |
  | `brokenWord` | a single word or number split across lines (`OUTSTANDI│NG`, `₹48,225.5│8`) |
  | `tinyText` | text under 11px |
  | `tap` | controls under 28px on phone widths |
* **Forms pass:** on each page it also opens the main *New / Create / Add / Register / Log* action, measures the drawer/modal/builder at every width, then closes it with Cancel (nothing is ever submitted).
* **Visual checks:** key screens were also inspected by screenshot at 320, 375, 768, 1024, 1440 and 1920px.
* Re-run any time from a signed-in tab: `const a = await import('/test/responsive-audit.js'); await a.run({ label: 'my-run' }); a.summary()`.

### Screen sizes tested

| Group | Widths × heights |
|---|---|
| Mobile | 320×640, 375×812, 390×844, 430×932 |
| Tablet | 768×1024, 820×1180, 1024×768 |
| Laptop | 1280×800, 1366×768, 1440×900 |
| Desktop | 1600×900, 1920×1080, 2560×1440 |

### Pages covered (46) and forms (29)

* **Workspace:** Dashboard · New Clients (wizard) · Client Directory · Projects · Deals Board · Deals Forecast
* **Reach:** Inbox · Calendar · Outreach Sequences · Outreach Templates
* **Money:** Invoices (+ invoice builder) · Commercial Propagations · Commissions · Tax & Banking · Invoice Templates
* **Accounts:** Overview · Inward · Expenses · Inward & Expenses · EMI · Credit Notes · Asset Records · Adjustment Entry · Financial Reports
* **People (HR):** Employees · Offer Letters · Attendance · Leave Requests · Salary Structures · Salary Advances · Payroll Adjustments · Payroll & Payslips
* **Masters:** Service Types · Project Stages · Expense Categories · Asset Categories · Leave Types · Branches · Shifts · Roles & Access · Offer Letter Templates
* **Studio:** Profile · Team · Playbooks · Settings · Support
* **Forms/builders measured:** every page above that has a primary create action (29 of them — e.g. New EMI plan, Add expense, Create Tax Invoice builder, Register New Client, Add employee, Log attendance, New task, New deal, New sequence, Invite teammate…).

**Total:** 975 page/form × viewport layouts measured in the final run.

---

## 2. Results

Same 46 pages × 13 widths (598 layouts), before vs after. Known non-issues are filtered identically in both runs (content scrolling under the fixed phone tab bar, open forms sitting over the page, icon-only buttons with `font-size:0`, avatar initials).

| Check (layouts with ≥ 1 problem) | Before | After |
|---|---:|---:|
| Controls overlapping | **56** | **13**¹ |
| Text clipped without ellipsis | 13 | **0** |
| Text under 11px | 61 | 39² |
| Overflow past the screen edge | 0 | 0 |
| Content past the page column | n/m³ | 0 |
| Word/number split across lines | n/m³ | 13⁴ |
| **Layouts with no layout problems** | **473 / 598** | **543 / 598** |

¹ All 13 are the Settings logo-upload control, where the "Upload" button deliberately sits on top of its hidden file input.
² Remaining small text is inside the miniature A4 previews (invoice template & offer letter paper), which are scaled print documents by design, plus the 10.5px "DEFAULT" branch badge.
³ These checks were added during the audit, after the baseline had run.
⁴ Long email addresses wrapping inside phone cards (acceptable); one "DESIGNATION" label inside the scaled offer-letter preview at 768px; and two items fixed after the final run and verified in a real tab at 320px (the Accounts overview figures and the offer-letter reference, see §4).

---

## 3. Changes implemented

All new rules live in **one** stylesheet loaded last, so they are easy to review or revert. Theme, colours, business logic, APIs, data and workflows are untouched.

| File | Change |
|---|---|
| `frontend/assets/responsive.css` *(new)* | All responsive rules, grouped by breakpoint (global → ≤1024 → ≤760 phones → ≤430 → ≤360). |
| `frontend/assets/responsive.js` *(new)* | Presentation-only helper: adds `data-*` attributes and shrinks oversized figures. Never changes text, data or handlers. |
| `frontend/index.html` | Loads the two files above (2 lines). |
| `frontend/assets/signin-styles.css` | One breakpoint corrected: `max-width: 768px` → `760px` on the "native mobile" block (see 3.1). |
| `frontend/test/responsive-audit.js` *(new)* | The audit harness (dev tool; not loaded by the app). |

### 3.1 Tablet layout fixed (iPad portrait, 761–768px) — the most serious bug
The app switches to its phone layout at **760px**, but a large "native mobile" block in `signin-styles.css` started at **768px**. Between them (iPad portrait is exactly 768px) the app ran its tablet **icon rail**, but that block forced the sidebar to the 320px phone-drawer width *and* showed the phone tab bar. Result: a dark panel covering ~40% of every page, the logo colliding with the menu button, and two navigations at once. Aligning the breakpoint to 760px fixes it on every page.

### 3.2 Data tables → labelled cards on phones (28 pages, 30 tables)
On phones every 6–17 column ledger was squeezed into an unlabelled two-column grid — you could not tell "₹50" (Txn fee) from "₹1,800" (Processing), and the first action button was cut off at the screen edge.
Now each row is a card with a label per value (`AMOUNT ………… ₹1,80,000`), multi-line values right-aligned, long tags allowed to wrap, empty states full width, and the row actions grouped bottom-right. `responsive.js` copies each column header onto its cells (`data-label`); the existing purple header row is hidden on phones only.

### 3.3 Wide tables on tablet/laptop
Horizontal scrollbars are hidden app-wide, so a table wider than the screen gave no hint that more columns exist. Scrollable tables now get a soft fade on the edge(s) that have more content.

### 3.4 KPI tiles and summary figures (all pages)
* Figures no longer break mid-number (`₹ 48,225.5 │ 8`): they stay on one line and `responsive.js` steps the size down until the figure fits its tile (applies to KPI tiles and 8 other summary-figure components: Inward & Expenses totals, client tiles, deal column totals, forecast, leaderboard, outreach and dashboard revenue figures).
* Labels wrap by word, not mid-word (`OUTSTANDI│NG`): smaller label tracking and icon on ≤430px.
* KPI footers/pills wrap instead of clipping ("Institutiona…").
* ≤360px: KPI grid becomes one column.
* Accounts overview: the cash-flow summary stacks on small phones; the telemetry strip uses as many columns as fit (≥250px) so "RECEIVABLES" no longer breaks over 3 lines at 1024–1366px.

### 3.5 List toolbars (21 pages)
On phones the search, filters and "New …" button were stacked at random widths and centred. Now: search on its own row, filters share a row and stretch, icon buttons (export) keep their natural size, and the primary action spans the full width. Works for every toolbar variant (Accounts, HR, Finance, Clients), including the Clients toolbar that contains hidden chip filters.

### 3.6 Forms, drawers, modals and builders
* **Phone bottom sheets now span the full width.** An Accounts rule (`.drawer:has(#acct-…)`) forced `100vw − 24px` at every size, leaving a gap on the right on phones.
* **One grab handle instead of two** on phone sheets, and the title is no longer pushed sideways by the duplicate.
* **Invoice builder (Create Tax Invoice):** the header bar squeezed the invoice title to 0px — it rendered **one letter per line** on phones and tablets. Back + actions now sit on top and the title gets its own line (≤1024px). Section headers ("GST invoicing option") wrap the same way.
* **Modals re-centre after rotation:** a modal opened as a phone bottom sheet and then widened past 760px (e.g. rotating a tablet) kept its phone position; it now re-centres.

### 3.7 Navigation & header
* Sidebar "N more" pill: the menu items under the pill now fade out fully instead of showing a half-visible label colliding with it ("Mas │ 6 more").
* Phone top bar: long page titles use the full free width and fade at the end instead of being hard-cut at 170px ("Client Directory Maste").
* Phone tab bar labels 10.5px → 11px.
* Earlier in this session (same work stream): sidebar no longer jumps/scrolls on navigation, sticky top bar restored, page can no longer over-scroll into blank space, horizontal scrolling hidden globally.

### 3.8 Typography & readability
* 10px meta text raised to an 11px floor (calendar event times, deal-card meta lines, template badges).
* Reference codes and short labels never split ("OL-2026-│0001", "RA│NK").
* Card headers wrap their tools under the title instead of squeezing subtitles ("Won + commit" was 8 lines tall at 820px).
* Deals page: KPI captions may wrap so the 2-up grid fits the column (it was 7px wider than the page, removing the right gutter).

---

## 4. Remaining issues & caveats

| Item | Status |
|---|---|
| Accounts overview hero figures and the offer-letter reference at 320px | Fixed after the final full run; verified in a real tab (each renders on one line). Not re-run through the full harness. |
| Long email addresses in phone table cards | Wrap onto a second line. Acceptable; truncating would hide data. |
| Miniature A4 previews (invoice templates, offer letters) | Use 10–10.5px text because they are scaled print documents; left as designed. |
| Touch-target sizes | The harness runs with a mouse pointer, so it reports some 22–30px controls on phones. The app already enlarges these to 40–44px on real touch devices (`@media (pointer: coarse)`), so on phones they meet the target. Not independently verified on a physical device. |
| Large desktops (1920 / 2560px) | Layouts stay fluid (tables use the full width, KPIs in one row). No max-width cap added; say if you'd prefer content capped at ~1600px on ultra-wide screens. |
| **Concurrent edits** | Another tool (Antigravity IDE) was editing this project during the audit — including `signin-styles.css` (a KPI card redesign), several page bundles and **`responsive.css` itself** (it restyled the phone KPI icon as a pill and pinned phone KPI figures to 20px). Those edits were left in place. Because two tools were changing the same CSS at once, re-run the audit after that work settles. |
| Not covered | Print layouts, dark theme, the login page beyond a visual check, and edit/detail drawers other than each page's main create form. |
