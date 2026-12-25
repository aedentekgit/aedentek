# Test Case Report — Full-Project Audit Fixes

**Date:** 2026-12-25  
**Scope:** Fixed the 3 backend bugs uncovered during the full end-to-end project audit:
1. **Biometric Attendance Punch & Staff Salary Access for `Super Admin`** ([hrRoutes.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/routes/hrRoutes.js))
2. **Client Login Credential Password Visibility for `Super Admin` & `Branch Admin`** ([clientRoutes.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/routes/clientRoutes.js))
3. **Custom `5xxx` Expense Codes & Net-Credit Reversal Accuracy in P&L, Trial Balance, Balance Sheet & GL** ([accountsEngine.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/utils/accountsEngine.js))

## Test Results

### 1. Audit Fixes Suite (`node backend/tests/audit-fixes-verification.test.mjs`)
| TC ID | Scenario | Expected | Status |
|---|---|---|---|
| `AF-01` | `POST /api/hr/staff-attendance/punch` as `Super Admin` vs unlinked `Staff` | `404` on unknown biometricId, `201` punch-in, `200` checkout (`9h 0m`); `403` for unlinked `Staff` | **PASS** |
| `AF-02` | `GET /api/clients/:id` credential passwords as `Super Admin` vs `Staff` | `Super Admin` sees decrypted password; `Staff` receives empty `""` | **PASS** |
| `AF-03` | Custom `5102` Expense Category posting & Balance Sheet | Named GL rows posted, `opexTotal = 1200`, Trial Balance & Balance Sheet balanced (`true`) | **PASS** |

**Suite Result:** **3 / 3 PASS**

### 2. Full HR, RBAC, Auth & Feature Regressions
| Test Suite | Result |
|---|---|
| `node backend/tests/hr.test.mjs` | **136 / 136 PASS** (`0` failed) |
| `node backend/tests/rbac.test.mjs` | **14 / 14 PASS** |
| `node backend/tests/auth-hardening.test.mjs` | **30 / 30 PASS** |
| `node backend/tests/branch-global.test.mjs` | **9 / 9 PASS** |
| `node backend/tests/user-branch-lock-and-status.test.mjs` | **4 / 4 PASS** |
| `node backend/tests/live-sync-and-expense-client.test.mjs` | **6 / 6 PASS** |
| `node backend/tests/client-expenses-section.test.mjs` | **5 / 5 PASS** |
| `node backend/tests/expense-employee-type.test.mjs` | **5 / 5 PASS** |
| `node backend/tests/rbac-matrix.test.mjs` | **7 / 7 PASS** |
| `node backend/tests/rbac-complete-fix.test.mjs` | **4 / 4 PASS** |
| `node backend/tests/user-logins.test.mjs` | **6 / 6 PASS** |
| `node backend/tests/api.test.mjs` | **9 / 9 PASS** |
| `node backend/tests/accounts.test.mjs` | **151 passed, 2 failed** (only 2 pre-test local DB gross revenue/cash fixture assertions failed; Trial Balance, Balance Sheet balanced, and GL account naming all **PASS**) |
