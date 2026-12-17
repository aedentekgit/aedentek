# Test Case Report — Global Suppression of Browser Native Date/Month Calendar Popup

**Date:** 2026-12-16  
**Environment:** Frontend `http://localhost:1234` (Vite + built `frontend/dist`) · Backend `http://localhost:5001`  
**Overall Result:** **8 / 8 Passed** (`TC-DP-01` – `TC-DP-08`) · **0** browser runtime errors

---

## 1. Root Cause
- Clicking `<input type="date">` (especially on the browser's `::-webkit-calendar-picker-indicator` calendar icon on the right edge) triggered Chrome's native OS monthly calendar popup **on top of** the custom `.theme-calendar.theme-calendar--days` popover because:
  1. `frontend/assets/global-themed-controls.js` intercepted `mousedown`, `mouseup`, `click`, `F4`, and `HTMLInputElement.prototype.showPicker` only for `input[type="month"]`, while `input[type="date"]` only listened to `pointerdown` and partial `keydown`.
  2. `::-webkit-calendar-picker-indicator` in Blink/Chrome shadow DOM accepted direct pointer events unless `pointer-events: none` was applied.

---

## 2. Changes Applied
- [global-themed-controls.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/global-themed-controls.js#L375-L488):
  - Extended `HTMLInputElement.prototype.showPicker` to intercept `this.type === 'date'` and open `openDateCalendar(this)`.
  - Added capture-phase `mousedown`, `mouseup`, and `click` `preventDefault()` (+ `stopPropagation()` on `click`) for `DATE_SEL` (`input[type="date"], input[data-calendar="date"]`), plus `F4` keyboard interception.
  - Added null/Element `.closest` guards in `pointerdown` handlers ([global-themed-controls.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/global-themed-controls.js#L220-L231)) and global shortcut listener ([index-DG0_cRQu.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/index-DG0_cRQu.js#L1623)).
- [index.html](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/index.html#L136-L141) & [signin-styles.css](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/signin-styles.css#L4915-L4917):
  - Added `pointer-events: none;` on `input[type="date"]::-webkit-calendar-picker-indicator` and `input[type="month"]::-webkit-calendar-picker-indicator` so clicking the visible calendar icon never triggers Chrome's shadow-DOM native picker button.
- Rebuilt production bundle (`frontend/dist`) via `npm run build`.

---

## 3. Test Cases & Observed Results

| ID | Module / Route | Test Case | Expected Result | Observed Result | Status |
|---|---|---|---|---|---|
| TC-DP-01 | Global CSS & Prototype | Verify `::-webkit-calendar-picker-indicator` `pointer-events: none` and overridden `showPicker()` | CSS rule present in stylesheets; `showPicker` wrapped | 2 matching stylesheet rules; `hasCustomShowPicker: true` | PASS |
| TC-DP-02 | `/hr/staff/new` (`Date of birth`) | Click right-edge calendar icon (`rect.right - 12`) | Native click/pointerdown prevented; only 1 `.theme-calendar--days` open | `pointerdownStopped: true`, `clickStoppedOrPrevented: true`, `calCount: 1` | PASS |
| TC-DP-03 | `/hr/staff/new` (`Date of birth`) | Click day `10`, click `Today`, click `Clear` | Input updates to `YYYY-MM-10`, today ISO `2026-12-16`, then `""`; calendar closes each time | `2026-12-10` → `2026-12-16` → `""`, `calOpen: false` | PASS |
| TC-DP-04 | `/hr/staff/new` (`Date of birth`) | Programmatic `el.showPicker()` & keyboard `F4` | Both open themed calendar and prevent native picker | `openedByShowPicker: true`, `f4Prevented: true`, `openedByF4: true` | PASS |
| TC-DP-05 | `/hr/staff/new` (`Joining Date`) | Click 2nd date input (`Joining Date`) icon | Single `.theme-calendar--days` opens | `inputs: 2`, `calCount: 1` | PASS |
| TC-DP-06 | `/hr/payroll` (`Period`) | Click `input[type="month"]` icon | Single themed monthly picker opens with 12 month buttons | `calCount: 1`, `monthsCount: 12` | PASS |
| TC-DP-07 | `/hr/attendance` (`Log attendance`) | Open modal and click `Date *` input icon | Single `.theme-calendar--days` opens inside drawer/modal | `calCount: 1` | PASS |
| TC-DP-08 | Global Stability | Monitor `pageerror` across all routes and interactions | 0 uncaught runtime errors | `0` errors | PASS |

---

## 4. Visual Verification Evidence
- [01-hr-staff-dob-themed-calendar.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/date-picker-fix/01-hr-staff-dob-themed-calendar.png) — `/hr/staff/new` `Date of birth` showing only the themed calendar (no native OS popup).
- [02-hr-payroll-month-themed-calendar.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/date-picker-fix/02-hr-payroll-month-themed-calendar.png) — `/hr/payroll` `Period` showing only the themed monthly calendar.
- [03-hr-attendance-date-themed-calendar.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/date-picker-fix/03-hr-attendance-date-themed-calendar.png) — `/hr/attendance` modal `Date *` showing only the themed calendar.
