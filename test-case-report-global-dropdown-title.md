# Test Case Report — Global Fix for Default Native Dropdown on Title Click

**Date:** 2026-12-16  
**Environment:** Headless Chromium via Puppeteer against `http://localhost:1234` (Vite dev/build) & `http://localhost:5001` (Express API + MongoDB)  
**Scope:** Prevent the browser's native `<select>` popup menu from opening when clicking a dropdown's `<label>` title, clicking the `<select>` directly, pressing keyboard open triggers, or invoking `select.showPicker()`, and render the application's themed `.theme-dropdown` instead.

---

## 1. Root Cause & Fix Summary

### Root Cause
1. In `frontend/assets/global-themed-controls.js`, the global `pointerdown` / `click` / `keydown` handlers only matched `e.target.closest('select')`. When a user clicked a wrapping or linked field title (`<label><span>Employment type</span><select>...</select></label>`), `ev.target` was the inner `<span>`/`<label>` rather than the `<select>`, so `pointerdown`/`click` passed through to the browser's `<label>` activation behavior and opened the native OS `<select>` menu (seen in `/hr/staff/new` for `Employment type`).
2. When adding `<label>` interception, calling `sel.focus()` without `{ preventScroll: true }` and closing `.theme-dropdown` on every global `scroll` event (including focus/anchor scroll within the first frame) caused `.theme-dropdown` to open and immediately close on scrollable pages such as `/hr/staff/new`.

### Changes Applied
- [global-themed-controls.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/global-themed-controls.js#L159-L280)
  - Added `resolveTargetSelect(target)` to resolve `<select>` elements both directly (`target.closest('select')`) and via associated `<label>` titles (`lbl.control`, `document.getElementById(lbl.htmlFor)`, or `lbl.querySelector('select')`), while ignoring non-select controls (`input`, `textarea`, `button`, `a`).
  - Added `isEligibleSelect(sel)` (`!sel.disabled && !sel.hasAttribute('multiple') && !(sel.size > 1)`).
  - Intercepted `pointerdown`, `mousedown`, `mouseup`, and `click` in capture phase on eligible `<select>` elements and their `<label>` titles using `preventDefault()` + `stopPropagation()` and `focusWithoutScroll(sel)` (`{ preventScroll: true }`), opening `.theme-dropdown`.
  - Intercepted keyboard open keys (`Space`, `Enter`, `ArrowDown`, `ArrowUp`, `F4`, `Alt+ArrowDown`) on focused `<select>` controls and overrode `HTMLSelectElement.prototype.showPicker` for eligible single `<select>` controls.
  - Hardened `openThemedSelect()` scroll handling (`onScrollClose` attached on `requestAnimationFrame`, ignoring internal `.theme-dropdown` scrolls, <120ms initial focus/open jitter, and scrolls that do not shift the `<select>` anchor by `>= 3px`) and replaced `selectedItem.scrollIntoView()` with internal `dropdown.scrollTop` positioning so opening a scrolled page dropdown never triggers outer container scroll close.
- Rebuilt `frontend/dist` (`cd frontend && npm run build`, Vite production build succeeded cleanly).

---

## 2. Executed Test Cases

### A. Global Dropdown Title & Native Suppression Suite (`verify-dropdown-title-global.mjs`) — **11 / 11 Passed**

| ID | Test Case | Observed Result | Status |
|---|---|---|---|
| `TC-DD-01` | Clicking `"Employment type"` title on `/hr/staff/new` prevents native popup & opens single `.theme-dropdown` | `pointerPrevented: true`, `clickStoppedOrPrevented: true`, `ddCount: 1`, items `["Select","Full-time","Part-time","Contract","Intern"]` | PASS |
| `TC-DD-02` | Clicking option `"Full-time"` inside title-triggered `.theme-dropdown` updates `<select>` value & closes menu | `val: "Full-time"`, `ddOpen: false` | PASS |
| `TC-DD-03a` | Clicking `"Salutation"` title on `/hr/staff/new` opens single `.theme-dropdown` | `ddCount: 1` | PASS |
| `TC-DD-03b` | Clicking `"Gender"` title on `/hr/staff/new` opens single `.theme-dropdown` | `ddCount: 1` | PASS |
| `TC-DD-03c` | Clicking `"Shift"` title on `/hr/staff/new` opens single `.theme-dropdown` | `ddCount: 1` | PASS |
| `TC-DD-03d` | Clicking `"Status"` title on `/hr/staff/new` opens single `.theme-dropdown` | `ddCount: 1` | PASS |
| `TC-DD-04` | Non-select `<label>` (`"First Name *"`) focuses its `<input>` normally without opening `.theme-dropdown` | `ddCount: 0`, `focusedTag: "INPUT"` | PASS |
| `TC-DD-05` | Keyboard `ArrowDown` and `sel.showPicker()` on focused `<select>` block native menu & open `.theme-dropdown` | `arrowPrevented: true`, `openedByArrow: true`, `pickerOk: true` | PASS |
| `TC-DD-06` | Clicking `"Status"` title inside Create Role modal on `/hr/roles` opens single `.theme-dropdown` | `ddCount: 1`, items `["Select…","Active","Inactive"]` | PASS |
| `TC-DD-08` | Header global branch `<select>` opens single `.theme-dropdown` on click | `ddCount: 1` | PASS |
| `TC-DD-07` | Zero uncaught browser `pageerror` exceptions across all flows | `0 errors` | PASS |

### B. Global Date/Month Picker Regression Suite (`verify-date-picker-global.mjs`) — **8 / 8 Passed**

| ID | Test Case | Observed Result | Status |
|---|---|---|---|
| `TC-DP-01` | Global native date/month picker indicator CSS & `showPicker` override present | `indicatorPointerNoneRules` active, `hasCustomShowPicker: true` | PASS |
| `TC-DP-02` | Clicking Date of Birth icon on `/hr/staff/new` blocks native popup & opens single `.theme-calendar` | `calCount: 1`, header `December 2026` | PASS |
| `TC-DP-03` | Day click, Today, and Clear update input value & close calendar | `2026-12-10`, `2026-12-16`, `""` | PASS |
| `TC-DP-04` | `showPicker()` & `F4` on date input open themed calendar & prevent default | `openedByShowPicker: true`, `f4Prevented: true`, `openedByF4: true` | PASS |
| `TC-DP-05` | Joining Date input on `/hr/staff/new` opens single `.theme-calendar` | `calCount: 1` | PASS |
| `TC-DP-06` | Month input on `/hr/payroll` opens single monthly `.theme-calendar` | `calCount: 1`, `monthsCount: 12` | PASS |
| `TC-DP-07` | Date input in `/hr/attendance` modal opens single `.theme-calendar` | `calCount: 1` | PASS |
| `TC-DP-08` | Zero uncaught browser `pageerror` exceptions across date/month picker flows | `0 errors` | PASS |

---

## 3. Visual Evidence

- [01-hr-staff-employment-type-title-click.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/dropdown-title-fix/01-hr-staff-employment-type-title-click.png) — `/hr/staff/new` after clicking the `"Employment type"` label title: themed `.theme-dropdown` opens cleanly below the field (`Select`, `Full-time`, `Part-time`, `Contract`, `Intern`) with no native OS menu.
- [02-hr-roles-status-title-click.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/dropdown-title-fix/02-hr-roles-status-title-click.png) — `/hr/roles` Create New Role modal after clicking `"Status"` title: themed `.theme-dropdown` opens cleanly (`Select…`, `Active`, `Inactive`).
