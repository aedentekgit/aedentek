# Test Case Report — Masters Full CRUD & 5-Value Population (Frontend -> Backend API -> MongoDB)

**Date:** 2026-12-16  
**Environment:** Headless Chromium via Puppeteer against `http://localhost:1234` (Vite) -> `http://localhost:5001` (Express API) -> MongoDB `aedentek_crm`  
**Authenticated As:** `admin@tessly.local` (`System Administrator`, Role: `Admin`)  
**Suite Result:** **28 / 28 Passed** (`0` failures, `0` browser `pageerror`s)

---

## 1. Executive Summary

Populated **5 values on each of the 9 Masters pages** entirely through real browser UI interactions (modals, drawers, forms, themed dropdowns, confirmation dialogs) backed by Express REST endpoints and verified directly against the `aedentek_crm` MongoDB collections:

| # | Masters Page | Route | MongoDB Collection | Added | Verified CRUD | Final DB Count | Screenshot |
|---|---|---|---|---:|---|---:|---|
| 1 | **Service Types** | `/clients/service-types` | `servicetypes` | 5 | Create, Read + Reload, Update, Delete | 5 | [01-service-types.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/masters-crud/01-service-types.png) |
| 2 | **Project Stages** | `/clients/project-stages` | `projectstages` | 5 | Create, Read + Reload, Update, Delete | 5 | [02-project-stages.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/masters-crud/02-project-stages.png) |
| 3 | **Expense Categories** | `/accounts/expense-categories` | `acctexpensecategories` | 5 | Create, Read + Reload, Update, Delete | 5 | [03-expense-categories.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/masters-crud/03-expense-categories.png) |
| 4 | **Asset Categories** | `/accounts/asset-categories` | `acctassetcategories` | 5 | Create, Read + Reload, Update, Delete | 5 | [04-asset-categories.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/masters-crud/04-asset-categories.png) |
| 5 | **Leave Types** | `/hr/leave-types` | `leavetypes` | 5 | Create, Read + Reload, Update, Delete | 5 | [05-leave-types.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/masters-crud/05-leave-types.png) |
| 6 | **Branches** | `/hr/branches` | `branches` | 5 | Create, Read + Reload, Update, Delete | 7 *(2 existing + 5 added)* | [06-branches.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/masters-crud/06-branches.png) |
| 7 | **Shifts** | `/hr/shifts` | `shifts` | 5 | Create, Read + Reload, Update, Delete | 5 | [07-shifts.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/masters-crud/07-shifts.png) |
| 8 | **Roles & Access** | `/hr/roles` | `roles` | 5 | Create, Read + Reload, Update, Delete | 11 *(6 existing + 5 custom added)* | [08-roles-access.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/masters-crud/08-roles-access.png) |
| 9 | **Offer Letter Templates** | `/hr/offer-letter-templates` | `offerlettertemplates` | 5 | Create, Read + Reload, Update, Delete | 5 | [09-offer-letter-templates.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/masters-crud/09-offer-letter-templates.png) |

---

## 2. Detailed CRUD Test Cases (28 / 28 Passed)

| Test ID | Page | Operation | Execution & Observed Assertion | Status |
|---|---|---|---|---|
| `M1-C/R` | Service Types | Create 5 & Read | Created 5 records via `#svc-add` / `#svc-form`; reloaded page; DB count = `5` | PASS |
| `M1-U` | Service Types | Update | Edited `UI/UX Design` description -> `Product interface, prototyping & design systems`; verified in UI & DB | PASS |
| `M1-D` | Service Types | Delete | Created `Temp Audit Service` (`TMP-AUD`), deleted via Delete action + `themedConfirm`; DB count = `5` | PASS |
| `M2-C/R` | Project Stages | Create 5 & Read | Created 5 ordered stages (`seq 1–5`) via `#stg-add` / `#stg-form`; DB count = `5` | PASS |
| `M2-U` | Project Stages | Update | Edited `QA & UAT Testing` description -> `Automated QA, UAT sign-off & release readiness`; verified in UI & DB | PASS |
| `M2-D` | Project Stages | Delete | Created `Temp Stage`, deleted via Delete action + `themedConfirm`; DB count = `5` | PASS |
| `M3-C/R` | Expense Categories | Create 5 & Read | Created 5 categories via Drawer `#acct-master-form`; DB count = `5` | PASS |
| `M3-U` | Expense Categories | Update | Edited `Marketing & Events` (`EXP-MKT`) account code -> `5199`; verified in UI & DB | PASS |
| `M3-D` | Expense Categories | Delete | Created `Temp Expense Head`, deleted via Delete action + `confirmModal`; DB count = `5` | PASS |
| `M4-C/R` | Asset Categories | Create 5 & Read | Created 5 categories via Drawer `#acct-master-form`; DB count = `5` | PASS |
| `M4-U` | Asset Categories | Update | Edited `Power & UPS Backup` (`AST-PWR`) description -> `Enterprise UPS, inverters & surge systems`; verified in UI & DB | PASS |
| `M4-D` | Asset Categories | Delete | Created `Temp Asset Class`, deleted via Delete action + `confirmModal`; DB count = `5` | PASS |
| `M5-C/R` | Leave Types | Create 5 & Read | Created 5 leave types via inline HR form; DB count = `5` | PASS |
| `M5-U` | Leave Types | Update | Edited `Casual Leave` annual quota `12` -> `15`; verified in UI & DB | PASS |
| `M5-D` | Leave Types | Delete | Created `Temp Study Leave`, deleted via Delete action + `confirmModal`; DB count = `5` | PASS |
| `M6-C/R` | Branches | Create 5 & Read | Created 5 branches (`Chennai`, `Bengaluru`, `Hyderabad`, `Pune`, `Delhi NCR`); DB total = `7` (preserving `Bandra` default & `Aedentek`) | PASS |
| `M6-U` | Branches | Update | Edited `Delhi NCR` city `Gurugram` -> `New Delhi`; verified in UI & DB | PASS |
| `M6-D` | Branches | Delete | Created `Temp Branch Hub`, deleted via Delete action + `confirmModal`; DB total = `7` | PASS |
| `M7-C/R` | Shifts | Create 5 & Read | Created 5 shifts via inline HR form; DB count = `5` | PASS |
| `M7-U` | Shifts | Update | Edited `General Day Shift` `shiftAllowance` `0` -> `50`; verified in UI & DB | PASS |
| `M7-D` | Shifts | Delete | Created `Temp Weekend Shift`, deleted via Delete action + `confirmModal`; DB count = `5` | PASS |
| `M8-C/R` | Roles & Access | Create 5 & Read | Created 5 custom roles via `[data-testid="new-role-btn"]` `.rl-modal`; DB total = `11` (6 existing + 5 custom) | PASS |
| `M8-U` | Roles & Access | Update | Edited `Support Specialist` from `Minimal` preset to `Staff Preset` (`Save Role Changes`); DB `allowedPages` = `10` | PASS |
| `M8-D` | Roles & Access | Delete | Created `Temp Auditor Role`, deleted via `[aria-label="Delete Temp Auditor Role"]` + `confirmModal`; DB total = `11` | PASS |
| `M9-C/R` | Offer Letter Templates | Create 5 & Read | Created 5 templates via `New Template` drawer (`Standard Corporate Offer` marked Default); DB count = `5` | PASS |
| `M9-U` | Offer Letter Templates | Update | Edited `Engineering & Tech Offer` (`OLT-TECH`) via `Edit Clauses`; updated description verified in UI & DB | PASS |
| `M9-D` | Offer Letter Templates | Delete | Created `Temp Trial Offer` (`OLT-TEMP`), deleted via card `Delete` + `confirmModal`; DB count = `5` | PASS |
| `M-ERR` | All 9 Masters Pages | Browser Runtime | Verified `0` uncaught `pageerror` exceptions across all navigation, form, modal, drawer & confirm flows | PASS |

---

## 3. Persisted MongoDB Records by Collection

1. **`servicetypes` (5):** `Web Hosting & DNS` (`HOST-DNS`), `Digital Marketing` (`DIG-MKT`), `SEO Optimization` (`SEO-OPT`), `UI/UX Design` (`UIUX-DES`), `CRM Implementation` (`CRM-IMP`).
2. **`projectstages` (5):** `Discovery & Brief` (`seq 1`), `Architecture & Design` (`seq 2`), `Development Sprint` (`seq 3`), `QA & UAT Testing` (`seq 4`), `Production Launch` (`seq 5`).
3. **`acctexpensecategories` (5):** `Travel & Conveyance` (`EXP-TRV`, `5101`), `Office Supplies` (`EXP-OFC`, `5102`), `Software Subscriptions` (`EXP-SFT`, `5103`), `Utilities & Internet` (`EXP-UTL`, `5104`), `Marketing & Events` (`EXP-MKT`, `5199`).
4. **`acctassetcategories` (5):** `IT & Laptops` (`AST-IT`), `Office Furniture` (`AST-FUR`), `Networking Gear` (`AST-NET`), `Audio & Video Equipment` (`AST-AV`), `Power & UPS Backup` (`AST-PWR`).
5. **`leavetypes` (5):** `Casual Leave` (`1/mo`, `15/yr`, Paid), `Sick Leave` (`1/mo`, `12/yr`, Paid), `Earned Privilege Leave` (`1.5/mo`, `18/yr`, Paid), `Compensatory Off` (`2/mo`, `24/yr`, Paid), `Loss of Pay` (`0/mo`, `0/yr`, Unpaid).
6. **`branches` (5 added + 2 existing = 7):** `Chennai`, `Bengaluru`, `Hyderabad`, `Pune`, `Delhi NCR` (`New Delhi`) alongside existing `Bandra` (Default) & `Aedentek`.
7. **`shifts` (5):** `General Day Shift` (`09:30–18:30`, allowance `50`), `Morning Early Shift` (`07:00–16:00`, allowance `150`), `Afternoon Shift` (`13:00–22:00`, allowance `250`), `UK EMEA Shift` (`14:30–23:30`, allowance `400`), `Night Operations Shift` (`21:00–06:00`, allowance `600`).
8. **`roles` (5 custom added + 6 existing = 11):** `Sales Executive`, `HR Coordinator`, `Project Lead`, `Finance Executive`, `Support Specialist` (all Active custom roles) alongside `Super Admin`, `Manager`, `Staff`, `Branch Admin`, `Accountant`, `Developer`.
9. **`offerlettertemplates` (5):** `Standard Corporate Offer` (`OLT-CORP`, Default), `Engineering & Tech Offer` (`OLT-TECH`), `Executive Leadership Offer` (`OLT-EXEC`), `Sales & Growth Offer` (`OLT-SALE`), `Internship & Trainee Offer` (`OLT-INTN`).

- Raw JSON results & DB snapshot: [results.json](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/masters-crud/results.json)
