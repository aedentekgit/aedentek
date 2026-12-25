# Test Case Report — Branch Support Added to Remaining Masters & Tax/Banking Pages

**Date:** 2026-12-25  
**Scope:** Added full per-record `branch` storage, global branch filtering (`?branch=` + `All Branches` support), branch-locked RBAC isolation (`branchScopeMongoFilter` / `canUserAccessBranch` / `canUserWriteBranch`), startup backfill (`backfillMissingBranches`), and UI `Branch` columns + selectors across every remaining configurable page:
1. **Service Types** (`/clients/service-types` — [ServiceType.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/models/ServiceType.js), [serviceTypeController.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/controllers/serviceTypeController.js), [clients-BBlHr9Zo.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/clients-BBlHr9Zo.js))
2. **Project Stages** (`/clients/project-stages` — [ProjectStage.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/models/ProjectStage.js), [projectStageController.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/controllers/projectStageController.js), [clients-BBlHr9Zo.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/clients-BBlHr9Zo.js))
3. **Offer Letter Templates** (`/hr/offer-letter-templates` — [OfferLetterTemplate.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/models/OfferLetterTemplate.js), [offerLetterTemplateController.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/controllers/offerLetterTemplateController.js), [hr-Hr7xK2mQ.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/hr-Hr7xK2mQ.js))
4. **GST Tax Slabs & Saved Sender/Bank Profiles** (`/finance/settings` — [GstTaxRate.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/models/GstTaxRate.js), [gstTaxRateController.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/controllers/gstTaxRateController.js), [SettingsProfile.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/models/SettingsProfile.js), [settingsProfileController.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/controllers/settingsProfileController.js), [finance-DfxZzuIj.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/finance-DfxZzuIj.js))

## Test Results

### 1. Backend Integration Suite (`node backend/tests/all-pages-branch-scoping.test.mjs`)
| TC ID | Module & Scenario | Expected | Status |
|---|---|---|---|
| `BR-01` | Service Types create (`Branch A`, `Branch B`, `All Branches`) + GET as Branch A user | Returns `Branch A` + `All Branches`; hides `Branch B`; direct GET on `Branch B` returns `403` | **PASS** |
| `BR-02` | Project Stages create across branches + GET as Branch A user | Returns own branch; direct GET on `Branch B` returns `403` | **PASS** |
| `BR-03` | Offer Letter Templates create across branches + GET as Branch A user | Filters to `Branch A`; blocks `Branch B` (`403`) | **PASS** |
| `BR-04` | GST Tax Slabs (`GET ?branch=`, cross-branch `POST` by Branch-A user) | Filter excludes other branches; cross-branch write rejected (`403`) | **PASS** |
| `BR-05` | Invoice Sender & Bank Details Profiles (`POST` + `GET ?branch=`) | Persists `branch` on both profile types and filters accurately | **PASS** |

**Suite Result:** **5 / 5 PASS**

### 2. Puppeteer Browser UI E2E (`e2e-branches-every-page.mjs`)
| TC ID | UI Page | Verified Elements | Status |
|---|---|---|---|
| `UI-01` | Service Types (`/clients/service-types`) | Table renders `Branch` column; Add/Edit modal renders `#svc-branch` selector | **PASS** |
| `UI-02` | Project Stages (`/clients/project-stages`) | Table renders `Branch` column; Add/Edit modal renders `#stg-branch` selector | **PASS** |
| `UI-03` | Offer Letter Templates (`/hr/offer-letter-templates`) | Template drawer includes `Branch` dropdown (`All Branches` + active branches) | **PASS** |
| `UI-04` | Tax & Banking Settings (`/finance/settings`) | Sender Profiles, Bank Accounts, and GST Slabs tables & forms all show `Branch` column & selector | **PASS** |

**Suite Result:** **4 / 4 PASS**

### 3. Regressions & Build
| Check / Suite | Result |
|---|---|
| `node backend/tests/client-modules.test.mjs` | **42 / 42 PASS** |
| `node backend/tests/api.test.mjs` | **9 / 9 PASS** |
| `node backend/tests/user-branch-lock-and-status.test.mjs` | **4 / 4 PASS** |
| `node backend/tests/branch-global.test.mjs` | **9 / 9 PASS** |
| `cd frontend && npm run build` | **PASS** (`built in 853ms`) |
