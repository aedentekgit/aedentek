# Test Case Report — Invoice Edit Default & Pre-Selected Values Fix

**Project:** Aedentek CRM  
**Report Date:** December 17, 2026  
**Scope:** Fixing pre-selected dropdowns & default profile restoration when editing Tax Invoices in `InvoiceBuilderPage` (`frontend/assets/finance-DfxZzuIj.js`), persisting `senderProfileId` and `bankProfileId` in MongoDB (`backend/src/models/Invoice.js`, `backend/src/controllers/invoiceController.js`), and inline field validation highlighting.

---

## 1. Root Cause & Fixes Implemented

1. **Sender & Bank Profile Dropdown Reset on Edit ([finance-DfxZzuIj.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/finance-DfxZzuIj.js#L1657-L1790))**:
   - **Root Cause:** `senderSel` and `bankSel` were initialized to `'__manual'` whenever `editing === true`, and the profile-loading `useEffect` skipped matching saved profiles for existing invoices (`if (!editing)`).
   - **Fix:**
     - Added optional `senderProfileId` and `bankProfileId` fields to [Invoice.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/models/Invoice.js#L85-L86) and added both keys to the editable whitelist in `updateInvoice` ([invoiceController.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/controllers/invoiceController.js#L226-L227)).
     - When editing an existing invoice (including legacy invoices created without `senderProfileId`/`bankProfileId`), `InvoiceBuilderPage` matches `senderProfileId` / `bankProfileId` or falls back to matching saved profiles by `companyName`/`companyEmail`/`companyGst` and `accountNumber`/`bankName`/`ifsc` (or selects the default profile if those fields are blank), leaving `'__manual'` only for custom entries.
2. **Registered Client & Option Restoration on Edit ([finance-DfxZzuIj.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/finance-DfxZzuIj.js#L1730-L1745))**:
   - **Root Cause:** Editing an invoice stored with a Mongo `_id` in `clientId` or lacking an exact `c.clientId` match fell back to manual client mode (`clientMode: 'manual'`, `clientId: ''`), forcing the user to re-select the registered client.
   - **Fix:** Matches registered clients by `x.clientId`, `x._id`, or (when `clientMode !== 'manual'`) client name, normalizing `clientId` to the dropdown's canonical option value (`x.clientId || x._id`). Also preserves `projectName` with a fallback `<option>`, normalizes `gstCategory`/`gstType`/`discountType`/`accountType` casing, and fills blank company/bank subfields from the matched or default profile without overwriting saved invoice data.
3. **Inline Field Highlighting (Re-verified alongside Edit Defaults)**:
   - Invalid/missing fields across `InvoiceBuilderPage`, `CreateInvoiceModal`, and `CreatePropagationModal` show `.field.is-bad` + `.field__err` + `.ivb-err-banner`, expand/unlock sections as needed, and scroll/focus the first invalid field without stacked toast spam.
4. **Frontend Build**: Rebuilt `frontend/dist` (`cd frontend && npm run build`, `29 modules transformed`).

---

## 2. Test Execution Results (Post-Final Edit)

| Test Suite / Verification | Command | Result | Status |
| :--- | :--- | :--- | :--- |
| Browser E2E — Edit Tax Invoice Pre-Selected Defaults (`scratch/e2e-invoice-edit-defaults.mjs`) | `node .../scratch/e2e-invoice-edit-defaults.mjs` | **3 / 3 passed** | PASS |
| Backend Invoice CRUD Integration (`backend/tests/invoice-crud.test.mjs`) | `node backend/tests/invoice-crud.test.mjs` | **43 passed, 0 failed** | PASS |
| Backend Invoice Builder Create/Validation/Edit (`backend/tests/invoice-builder.test.mjs`) | `node backend/tests/invoice-builder.test.mjs` | **28 passed, 0 failed** | PASS |
| Frontend Production Build | `cd frontend && npm run build` | Exited `0` (`821ms`) | PASS |

---

## 3. Detailed E2E Test Cases (`scratch/e2e-invoice-edit-defaults.mjs`)

1. **`TC-INV-EDIT-01` — Legacy Invoice Edit Restores All Already-Selected Values**:
   - Seeded a registered client, B2B `CGST+SGST` (`INTRA`) GST settings, `percent` discount, active Branch (`Aedentek`), and snapshot company/bank values matching the default Sender (`Aedentek (default)`) and Bank (`HDFC •••• IOLK (default)`) profiles **without** `senderProfileId`/`bankProfileId`.
   - Opened Edit Tax Invoice in headless Chrome (`http://localhost:1234/invoices`) and verified:
     - `Select Registered Client` stays selected and `Billed client` pre-selects `client-1797485499864`.
     - `Branch` pre-selects `Aedentek`.
     - `GST invoicing option` pre-selects `B2B` and `Tax regime` pre-selects `INTRA`.
     - `Discount` pre-selects `percent`.
     - `Sender profile` pre-selects `Aedentek (default)` (not `Enter manually`).
     - `Bank account` pre-selects `HDFC •••• IOLK (default)` (not `Enter manually`).
2. **`TC-INV-EDIT-02` — Save Changes Persists Profile IDs**:
   - Clicked `Save changes` in the UI (`PUT /api/invoices/:id`) and verified via `GET /api/invoices/:id` that both `senderProfileId` and `bankProfileId` persisted in MongoDB.
3. **`TC-INV-EDIT-03` — Manual Custom Entries Remain Editable**:
   - Opened Edit on an invoice created with custom manual client, custom company, and custom bank details; verified `Enter Client Details Manually`, `Sender profile = __manual`, and `Bank account = __manual` stay selected with custom values preserved.
