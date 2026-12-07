# Zero Defaults & Static Data Removal — E2E Test Case Report

**Date:** 2026-12-06  
**Environment:** Frontend `http://localhost:1234` · Backend `http://localhost:5001`  
**Automated E2E Suite:** [test-zero-defaults-all-forms-e2e.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/test/test-zero-defaults-all-forms-e2e.mjs)  
**Machine Results JSON:** [results.json](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/zero-defaults-e2e/results.json)  
**Summary:** **27 / 27 PASSED (0 FAILED)**

---

## Scope & Implementation Verified
- Removed hardcoded initial `defaultBranch` (`'Bandra'`) and `'HDFC Bank'` / `'Aditya Singhania'` / demo dataset fallbacks across frontend state, contexts, and builders ([branch-context.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/branch-context.js), [ui-D4_WaMI9.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/ui-D4_WaMI9.js), [finance-DfxZzuIj.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/finance-DfxZzuIj.js), [clients-BBlHr9Zo.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/clients-BBlHr9Zo.js), [accounts-Acc7mK2p.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/accounts-Acc7mK2p.js), [hr-Hr7xK2mQ.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/hr-Hr7xK2mQ.js), [calendar-CIrj7nP3.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/calendar-CIrj7nP3.js), [team-CAxKfHRD.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/team-CAxKfHRD.js), [index-DG0_cRQu.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/index-DG0_cRQu.js)).
- Ensured all Create/New forms and modals initialize with empty text/date/number inputs (`value === ""`) and unselected dropdowns (`value === ""`, rendering `Select…` via [global-themed-controls.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/global-themed-controls.js)).
- Removed the demo auto-fill button (`#wz-demo`) in the Client creation wizard.

---

## Executed Test Cases

| Case ID | Module / Form | Assertion Verified | Result | Observed Output |
| :--- | :--- | :--- | :--- | :--- |
| **TC-ZD-FIN-01** | Create Tax Invoice | All dropdowns & inputs start unselected/empty | **PASS** | `nonEmptySel=[] nonEmptyInp=[]` |
| **TC-ZD-FIN-02** | Create Propagation | All dropdowns, date & qty start empty | **PASS** | `nonEmptySel=[] nonEmptyInp=[]` |
| **TC-ZD-CLI-01** | Add New Client Wizard | Zero default dropdowns/inputs & no demo auto-fill button | **PASS** | `hasDemoBtn=false nonEmptySel=[] nonEmptyInp=[]` |
| **TC-ZD-CLI-02** | Service Type Master | Status dropdown & inputs start empty | **PASS** | `nonEmptySel=[] nonEmptyInp=[]` |
| **TC-ZD-CLI-03** | Project Stage Master | Status dropdown & inputs start empty | **PASS** | `nonEmptySel=[] nonEmptyInp=[]` |
| **TC-ZD-ACC-01** | Expense Category | All dropdowns (`Select…`) & inputs start empty | **PASS** | `nonEmptySel=[] nonEmptyInp=[]` |
| **TC-ZD-ACC-02** | Asset Category | All dropdowns (`Select…`) & inputs start empty | **PASS** | `nonEmptySel=[] nonEmptyInp=[]` |
| **TC-ZD-ACC-03** | Inward Invoice | All dropdowns (`Select…`) & inputs start empty | **PASS** | `nonEmptySel=[] nonEmptyInp=[]` |
| **TC-ZD-ACC-04** | Expense Drawer | All dropdowns (`Select…`) & inputs start empty | **PASS** | `nonEmptySel=[] nonEmptyInp=[]` |
| **TC-ZD-ACC-05** | EMI Plan Drawer | All dropdowns (`Select…`) & inputs start empty | **PASS** | `nonEmptySel=[] nonEmptyInp=[]` |
| **TC-ZD-ACC-06** | Credit Note Drawer | All dropdowns (`Select…`) & inputs start empty | **PASS** | `nonEmptySel=[] nonEmptyInp=[]` |
| **TC-ZD-ACC-07** | Asset Drawer | All dropdowns (`Select…`) & inputs start empty | **PASS** | `nonEmptySel=[] nonEmptyInp=[]` |
| **TC-ZD-ACC-08** | Adjustment Entry | All dropdowns & inputs start empty | **PASS** | `nonEmptySel=[] nonEmptyInp=[]` |
| **TC-ZD-HR-01** | Branches Master | All dropdowns & inputs start empty | **PASS** | `nonEmptySel=[] nonEmptyInp=[]` |
| **TC-ZD-HR-02** | Leave Types Master | All dropdowns & inputs start empty | **PASS** | `nonEmptySel=[] nonEmptyInp=[]` |
| **TC-ZD-HR-03** | Shifts Master | All dropdowns & inputs start empty | **PASS** | `nonEmptySel=[] nonEmptyInp=[]` |
| **TC-ZD-HR-04** | Add Employee Form | Branch, Status, Employment Type, Login Role & inputs start empty | **PASS** | `nonEmptySel=[] nonEmptyInp=[]` |
| **TC-ZD-HR-05** | Log Attendance | Employee, Status dropdowns & inputs start empty | **PASS** | `nonEmptySel=[] nonEmptyInp=[]` |
| **TC-ZD-HR-06** | Generate Offer Letter | Template, Branch, Status, Department, Dates & CTC start empty | **PASS** | `nonEmptySel=[] nonEmptyInp=[]` |
| **TC-ZD-HR-07** | New Role Modal | Status dropdown & text inputs start empty | **PASS** | `nonEmptySel=[] nonEmptyInp=[]` |
| **TC-ZD-HR-08** | New Login Modal | Access Role, Branch, Status dropdowns & inputs start empty | **PASS** | `nonEmptySel=[] nonEmptyInp=[]` |
| **TC-ZD-WS-01** | New Deal Modal | Stage, Product Line, Contact, Branch & Date start empty | **PASS** | `nonEmptySel=[] nonEmptyInp=[]` |
| **TC-ZD-WS-02** | New Task Modal | Kind, Contact, Branch, Due & Time start empty | **PASS** | `nonEmptySel=[] nonEmptyInp=[]` |
| **TC-ZD-WS-03** | New Sequence Modal | Owner, Branch dropdowns & inputs start empty | **PASS** | `nonEmptySel=[] nonEmptyInp=[]` |
| **TC-ZD-WS-04** | Invite Teammate Modal | Role, Branch dropdowns & inputs start empty | **PASS** | `nonEmptySel=[] nonEmptyInp=[]` |
| **TC-ZD-WS-05** | Support Ticket Form | Topic, Branch dropdowns & inputs start empty | **PASS** | `nonEmptySel=[] nonEmptyInp=[]` |
| **TC-ZD-JS-01** | Runtime Console Check | Zero uncaught `pageerror`s across all routes | **PASS** | Zero errors |

---

## Visual Evidence
- Finance Create Tax Invoice: [01-finance-create-invoice.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/zero-defaults-e2e/01-finance-create-invoice.png)
- Client Wizard Empty Form: [02-client-wizard-empty.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/zero-defaults-e2e/02-client-wizard-empty.png)
- Accounts Expense Drawer Empty Form: [03-accounts-expense-empty.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/zero-defaults-e2e/03-accounts-expense-empty.png)
- HR Staff Form Empty Fields: [04-hr-staff-empty.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/zero-defaults-e2e/04-hr-staff-empty.png)
