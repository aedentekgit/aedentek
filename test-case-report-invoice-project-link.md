# Tax Invoice Total Amount & Client-Based Project Linking — Root Cause & Test Case Report

**Date:** December 6, 2026  
**Workspace:** `/Users/aedenteka/Downloads/Projects/CRM/Aedentek CRM/Aedentek CRM`  
**Servers Tested:** Live Backend (`http://localhost:5001`) · Live Frontend (`http://localhost:1234`) · Database (`aedentek_crm` / isolated `aedentek_crm_test`)

---

## 1. Root Cause Analysis & Fixes Implemented

### A. Why Total Amount (`TOTAL DEMAND` & `TOTAL INVOICED`) Showed `₹ 0` in Client 360°
1. **Field-name mismatch in `GET /api/clients/:id/lists/invoices` ([clientSubController.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/controllers/clientSubController.js)):**
   - The backend mapped Finance `Invoice` documents to `amount` and `total`, omitting `totalAmount`, `paidAmount`, and `taxMode`.
   - Client 360° (`clients-BBlHr9Zo.js`) read `inv.totalAmount` (`undefined` → `₹ 0`) and defaulted `inv.taxMode` to `'B2B Registered'`.
2. **Stale `client.invoices` & `client.financialSummary` in `GET /api/clients/:id` ([clientController.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/controllers/clientController.js)):**
   - Tax invoices created in `/finance/invoices` were saved only in the `Invoice` collection, leaving `client.invoices: []` and `client.financialSummary: { totalBilled: 0, totalPaid: 0, totalOutstanding: 0 }`.
3. **Fix:** Added shared helper `mergeFinanceInvoicesForClient(client)` in [clientSubController.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/controllers/clientSubController.js) and wired it into both `getClientById` and `getClientList('invoices')`. It merges live `Invoice` records with embedded client invoices, populates `totalAmount`, `amount`, `total`, `paidAmount`, accurate `taxMode` (`B2B Registered` / `B2C Retail` / `Export LUT` / `Without GST`), resolves `projectId` from `inv.projectName`, and recomputes `financialSummary`. Updated [clients-BBlHr9Zo.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/clients-BBlHr9Zo.js) to read `lists.invoices.rows` and normalize `totalAmount ?? amount ?? total`.

### B. Client-Based Project List on Create / Edit Tax Invoice & Bidirectional Linking
1. **Dynamic client projects in Invoice Builder ([finance-DfxZzuIj.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/assets/finance-DfxZzuIj.js)):**
   - `InvoiceBuilderPage` previously read `selectedClient.projects` only from the initial `/api/clients` snapshot fetched on mount.
   - Added live fetching from `GET /api/clients/:id/lists/projects` whenever `f.clientId` changes or window focus returns, updating **Associated client project** dynamically per selected client.
2. **Finance invoice ↔ Client project linking ([clientSubController.js](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/src/controllers/clientSubController.js)):**
   - Extended `updateInvoiceLink` (`PUT /api/clients/:id/invoices/:invId`) to resolve Finance `Invoice` `_id`s in addition to embedded `client.invoices`, persisting the linked project's title to `Invoice.projectName`.

---

## 2. Test Execution Summary (Post-Final-Edit Runs)

| Suite | File | Scope | Passed | Failed | Result |
| :--- | :--- | :--- | :---: | :---: | :--- |
| Client 360 Management API | [client.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/client.test.mjs) | Client CRUD, sub-modules & financial summary regression | 10 | 0 | PASS |
| Invoices & Propagations API | [finance.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/finance.test.mjs) | Invoices, conversions & settlements regression | 10 | 0 | PASS |
| Invoice Total & Client Projects E2E | [test-invoice-client-project-e2e.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/test/test-invoice-client-project-e2e.mjs) | Total Demand, KPIs, per-client project dropdown, project linking & Print Preview | 4 | 0 | PASS |
| **TOTAL** | **3 Suites** | **Backend Integration + Live Browser E2E** | **24** | **0** | **100% PASS** |

---

## 3. Detailed Browser E2E Test Cases ([test-invoice-client-project-e2e.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/frontend/test/test-invoice-client-project-e2e.mjs))

| Test ID | Scenario Verified | Expected & Observed Outcome | Evidence | Result |
| :--- | :--- | :--- | :--- | :--- |
| `TC-INV-PROJ-01` | Client 360° (`sas`) → **Invoices** tab displays live invoice amounts & tax regime | `INV-2026-0001` displays `TOTAL DEMAND: ₹ 78,000`, `Tax Regime: Without GST`, subtitle `Showing 1 invoice · ₹ 78,000.`, and KPI `TOTAL INVOICED: ₹ 78,000`. | [01-client-invoices-total-amount.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/invoice-project-link/01-client-invoices-total-amount.png) | PASS |
| `TC-INV-PROJ-02` | **Create Tax Invoice** → **Associated client project** loads per selected client | Selecting `sas` loads `[CRM]`; switching to `Beta QA Client` updates dropdown to `[Beta Rollout Project]` (excluding `CRM`); switching back to `sas` restores `[CRM]`. | [02-invoice-builder-client-projects.png](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/test-reports/invoice-project-link/02-invoice-builder-client-projects.png) | PASS |
| `TC-INV-PROJ-03` | Create Tax Invoice linked to `sas` → `CRM` (`₹12,000`) & sync to Client 360° | `POST /api/invoices` returns `201` with `projectName: "CRM"` and `totalAmount: 12000`; reloading Client 360° binds the invoice to `CRM` (`proj-1796570796616-418`) and updates `TOTAL INVOICED` to `₹ 90,000`. | Verified via API + Browser DOM | PASS |
| `TC-INV-PROJ-04` | Link/unlink existing Finance invoice (`INV-2026-0001`) from Client 360° & Print Preview | Selecting `CRM` in Client 360° **Project** dropdown persists across full page reload (`PUT /api/clients/:id/invoices/:invId`), unlinks cleanly, and Print Preview renders `₹ 78,000` & `Without GST` with `0` JS errors. | Verified via Browser E2E | PASS |
