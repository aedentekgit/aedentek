import mongoose from 'mongoose';
import Invoice from '../models/Invoice.js';
import { GstTaxRate } from '../models/GstTaxRate.js';
import Client from '../models/Client.js';
import { getOrInitSettings } from './settingsController.js';
import { liveInvoices } from '../utils/seedFinance.js';
import { generateNextInvoiceNumber } from './propagationController.js';
import { computeDiscount, discountError } from '../utils/invoiceDiscount.js';
import {
  replaceJournalForSource,
  removeJournalForSource,
  round2,
  CASH_ACCOUNT_FOR_MODE
} from '../utils/accountsEngine.js';
import { omitFields } from '../middleware/sanitize.js';
import {
  validateBranchSelection,
  branchScopeMongoFilter,
  canUserAccessBranch,
  canUserWriteBranch,
  resolveScopedWriteBranch,
  denyBranchAccess
} from '../utils/branchHelper.js';
import { demoSeedEnabled } from '../utils/demoSeed.js';

/** Sync Finance Invoice with the General Ledger in Accounts */
export const syncFinanceInvoiceJournal = async (invoice) => {
  try {
    if (!invoice || invoice.status === 'Draft') {
      await removeJournalForSource('FinanceInvoice', invoice?._id?.toString() || '');
      return;
    }

    const grandTotal = round2(invoice.totalAmount || 0);
    const tax = round2(invoice.tax || invoice.gstAmount || 0);
    const revenue = round2(Math.max(0, grandTotal - tax));
    const paid = round2(invoice.paidAmount || 0);

    const lines = [
      { accountCode: '1100', debit: grandTotal, credit: 0 },
      { accountCode: '4000', debit: 0, credit: revenue }
    ];
    if (tax > 0) {
      lines.push({ accountCode: '2200', debit: 0, credit: tax });
    }
    if (paid > 0) {
      const cashAcct = CASH_ACCOUNT_FOR_MODE[invoice.paymentMode] || '1020';
      lines.push({ accountCode: cashAcct, debit: paid, credit: 0 });
      lines.push({ accountCode: '1100', debit: 0, credit: paid });
    }

    const payload = {
      date: invoice.issueDate || new Date().toISOString().slice(0, 10),
      description: `Finance invoice ${invoice.invoiceNumber} — ${invoice.clientName}`,
      sourceModule: 'FinanceInvoice',
      sourceId: invoice._id.toString(),
      reference: invoice.invoiceNumber,
      branch: invoice.branch || 'All Branches',
      lines
    };

    await replaceJournalForSource('FinanceInvoice', invoice._id.toString(), payload);
  } catch (err) {
    console.error('Failed to sync finance invoice to GL:', err.message);
  }
};

async function resolveInvoiceMasterRefs(target, body, isNoGst) {
  if (isNoGst) {
    target.gstTaxRateId = null;
  } else if (body.gstTaxRateId !== undefined) {
    if (!body.gstTaxRateId) {
      target.gstTaxRateId = null;
    } else {
      if (!mongoose.Types.ObjectId.isValid(String(body.gstTaxRateId))) {
        return 'Selected GST tax slab ID is invalid';
      }
      const slab = await GstTaxRate.findById(body.gstTaxRateId).lean();
      if (!slab) return 'Selected GST tax slab does not exist';
      if (slab.status === 'Inactive' && String(target.gstTaxRateId || '') !== String(slab._id)) {
        return `GST tax slab '${slab.hsnCode || slab.serviceName}' is inactive`;
      }
      target.gstTaxRateId = slab._id;
      if (body.gstRate === undefined) target.gstRate = Number(slab.gstRate) || 0;
      if (body.hsn === undefined && slab.hsnCode) target.hsn = slab.hsnCode;
    }
  } else if (!target.gstTaxRateId && (Number(target.gstRate) > 0 || target.hsn)) {
    const q = { status: 'Active' };
    if (Number(target.gstRate) > 0) q.gstRate = Number(target.gstRate);
    if (target.hsn) q.hsnCode = String(target.hsn).trim();
    const matchedSlab = (await GstTaxRate.findOne(q).sort({ isDefault: -1 }).lean())
      || (Number(target.gstRate) > 0 ? await GstTaxRate.findOne({ status: 'Active', gstRate: Number(target.gstRate) }).sort({ isDefault: -1 }).lean() : null);
    if (matchedSlab) target.gstTaxRateId = matchedSlab._id;
  }

  const cid = body.clientId !== undefined ? body.clientId : target.clientId;
  const pid = body.projectId !== undefined ? body.projectId : target.projectId;
  const pname = body.projectName !== undefined ? body.projectName : target.projectName;
  if (cid && (pid || pname)) {
    const cl = await Client.findOne({
      $or: [{ clientId: cid }, ...(mongoose.Types.ObjectId.isValid(String(cid)) ? [{ _id: cid }] : [])]
    }).select('clientId projects').lean();
    if (cl && Array.isArray(cl.projects)) {
      const prj = pid
        ? cl.projects.find((p) => String(p.id) === String(pid))
        : cl.projects.find((p) => String(p.title || '').trim().toLowerCase() === String(pname || '').trim().toLowerCase());
      if (prj) {
        target.projectId = prj.id;
        target.projectName = prj.title;
      }
    }
  } else if (body.projectId === '' || (!cid && body.projectId === '')) {
    target.projectId = '';
  }
  return null;
}

// GET /api/invoices
export const getInvoices = async (req, res, next) => {
  try {
    const { q, status, from, to, startDate, endDate, date, gstTaxRateId, projectId } = req.query;
    const effFrom = from || startDate || date || '';
    const effTo = to || endDate || date || '';
    const brCheck = branchScopeMongoFilter(req.user, req.query.branch);
    if (brCheck.unauthorized) {
      return res.status(200).json({ success: true, count: 0, data: [] });
    }
    const query = {};
    if (status && status !== 'all' && status !== 'All') query.status = new RegExp(`^${String(status).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
    if (brCheck.filter) query.branch = brCheck.filter;
    if (gstTaxRateId && mongoose.Types.ObjectId.isValid(String(gstTaxRateId))) query.gstTaxRateId = gstTaxRateId;
    if (projectId) query.projectId = String(projectId);
    if (effFrom || effTo) {
      query.issueDate = {};
      if (effFrom) query.issueDate.$gte = effFrom;
      if (effTo) query.issueDate.$lte = effTo;
    }
    if (q && String(q).trim()) {
      const rx = new RegExp(String(q).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [{ invoiceNumber: rx }, { clientName: rx }, { title: rx }, { branch: rx }];
    }
    const invoices = await Invoice.find(query).sort({ issueDate: 1, createdAt: 1 });
    res.status(200).json({
      success: true,
      count: invoices.length,
      data: invoices,
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/invoices/next-number
export const getNextNumber = async (req, res, next) => {
  try {
    const nextNumber = await generateNextInvoiceNumber();
    res.status(200).json({ success: true, nextNumber });
  } catch (error) {
    next(error);
  }
};

// GET /api/invoices/:id
export const getInvoiceById = async (req, res, next) => {
  try {
    const invoice = await Invoice.findById(req.params.id);
    if (!invoice) {
      return res.status(404).json({ success: false, message: 'Invoice not found' });
    }
    if (!canUserAccessBranch(req.user, invoice.branch)) {
      return denyBranchAccess(res, req, invoice.branch, 'invoice');
    }
    res.status(200).json({ success: true, data: invoice });
  } catch (error) {
    next(error);
  }
};

// POST /api/invoices
export const createInvoice = async (req, res, next) => {
  try {
    // Payments are only recorded through POST /:id/payment (which also posts the journal);
    // a new invoice can never arrive pre-paid, and totals/balance are recomputed on save.
    const payload = omitFields(req.body, ['paidAmount', 'balance', 'paymentRef', 'paymentMode', 'payments']);

    // The issue date defaults to today (same as the model default). Fill it in BEFORE validating so the
    // "due date cannot be earlier than the issue date" rule also applies when the caller omits it —
    // otherwise an invoice could be created that every later edit rejects.
    if (!payload.issueDate) payload.issueDate = new Date().toISOString().split('T')[0];

    // Validate advance payment inputs on create
    const isYmdDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v)) && !Number.isNaN(Date.parse(v));
    if (payload.advanceAmount !== undefined && payload.advanceAmount !== '') {
      const adv = Number(payload.advanceAmount);
      if (!Number.isFinite(adv) || adv < 0) {
        return res.status(400).json({ success: false, message: 'Advance amount must be zero or more' });
      }
      payload.advanceAmount = Math.round(adv * 100) / 100;
      payload.paidAmount = payload.advanceAmount;
    } else {
      payload.advanceAmount = 0;
    }
    if (payload.advanceDate !== undefined && String(payload.advanceDate || '').trim()) {
      const advDateStr = String(payload.advanceDate).trim();
      if (!isYmdDate(advDateStr)) {
        return res.status(400).json({ success: false, message: 'Advance date must be a valid date (YYYY-MM-DD)' });
      }
      payload.advanceDate = advDateStr;
    } else {
      payload.advanceDate = '';
    }

    // Validate what the CALLER supplied (settings-derived defaults are filled in afterwards).
    const formatError = validateInvoiceFields(payload);
    if (formatError) return res.status(400).json({ success: false, message: formatError });
    {
      const sub = Array.isArray(payload.items) && payload.items.length
        ? payload.items.reduce((a, it) => a + (Number(it.price) || 0) * (Number(it.qty === undefined ? 1 : it.qty) || 0), 0)
        : undefined;
      const dErr = discountError(payload.discountType, payload.discountValue, sub);
      if (dErr) return res.status(400).json({ success: false, message: dErr });
    }

    // Allow manual invoice number or auto-generate if missing/blank
    const manualInvNo = payload.invoiceNumber !== undefined ? String(payload.invoiceNumber || '').trim() : '';
    if (manualInvNo) {
      const dupInv = await Invoice.findOne({ invoiceNumber: manualInvNo }).select('_id').lean();
      if (dupInv) {
        return res.status(400).json({ success: false, message: `Invoice number "${manualInvNo}" already exists` });
      }
      payload.invoiceNumber = manualInvNo;
    } else {
      payload.invoiceNumber = await generateNextInvoiceNumber();
    }

    if (!payload.clientName) {
      return res.status(400).json({
        success: false,
        message: 'clientName is required',
      });
    }

    const branchRes = await validateBranchSelection(resolveScopedWriteBranch(req.user, payload.branch), { allowAll: false, defaultToPrimary: true });
    if (!branchRes.ok) return res.status(400).json({ success: false, message: branchRes.message });
    payload.branch = branchRes.branch;
    if (!canUserWriteBranch(req.user, payload.branch)) {
      return denyBranchAccess(res, req, payload.branch, 'invoice');
    }

    const isCreateNoGst = payload.gstCategory === 'Export LUT' || payload.gstType === 'Export LUT' || payload.gstType === 'Exempted';
    const refErr = await resolveInvoiceMasterRefs(payload, payload, isCreateNoGst);
    if (refErr) return res.status(400).json({ success: false, message: refErr });

    // New invoices snapshot the DEFAULT invoice-sender and bank profile (Settings) unless the caller
    // supplied its own values, so every new document carries the current defaults.
    try {
      const settings = await getOrInitSettings();
      const s = settings.invoiceSender && settings.invoiceSender.toObject ? settings.invoiceSender.toObject() : (settings.invoiceSender || {});
      const b = settings.bankDetails && settings.bankDetails.toObject ? settings.bankDetails.toObject() : (settings.bankDetails || {});
      const issuer = {
        companyName: s.companyName, companyAddress: s.companyAddress, companyGst: s.companyGst, companyPan: s.companyPan,
        companyEmail: s.companyEmail, companyPhone: s.companyPhone, companyLogo: s.companyLogo,
        signatoryName: s.signatoryName, signatoryDesignation: s.signatoryDesignation, signatorySeal: s.signatorySeal
      };
      for (const [k, v] of Object.entries(issuer)) {
        if (payload[k] === undefined && String(v || '').trim()) payload[k] = v;
      }
      if (payload.bankDetails === undefined && String(b.accountNumber || b.bankName || '').trim()) {
        payload.bankDetails = { ...b };
      }
    } catch (e) { /* settings unavailable: fall back to model defaults */ }

    const invoice = new Invoice(payload);
    invoice.validateSync();
    // Run total calculation before validating advance against computed grand total
    const previewSub = Array.isArray(invoice.items) ? invoice.items.reduce((a, it) => a + (Number(it.price) || 0) * (Number(it.qty === undefined ? 1 : it.qty) || 0), 0) : Number(invoice.subtotal || 0);
    const previewDisc = computeDiscount(previewSub, invoice.discountType, invoice.discountValue);
    const previewTaxable = Math.max(0, previewSub - previewDisc);
    const previewZeroGst = isCreateNoGst || invoice.gstCategory === 'Without GST' || invoice.gstCategory === 'Exempt' || (!(Number(invoice.gstRate) > 0) && invoice.gstCategory !== 'B2B' && invoice.gstCategory !== 'B2C' && invoice.gstType !== 'CGST+SGST' && invoice.gstType !== 'IGST');
    const previewTax = previewZeroGst ? 0 : Math.round((previewTaxable * Number(invoice.gstRate || 0)) / 100);
    const previewTotal = previewTaxable + previewTax;
    if (Number(invoice.advanceAmount || 0) > previewTotal + 0.001) {
      return res.status(400).json({ success: false, message: 'Advance amount cannot exceed the invoice total' });
    }
    const saved = await invoice.save();
    await syncFinanceInvoiceJournal(saved);

    res.status(201).json({
      success: true,
      message: 'Tax invoice created successfully',
      data: saved,
    });
  } catch (error) {
    next(error);
  }
};

// Shared field-format checks (GSTIN / PAN / e-mail / date order).
const GSTIN_RX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN_RX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const validateInvoiceFields = (inv) => {
  if (inv.buyerGstin && !GSTIN_RX.test(String(inv.buyerGstin).toUpperCase())) return 'Buyer GSTIN must be a valid 15-character GSTIN';
  if (inv.buyerPan && !PAN_RX.test(String(inv.buyerPan).toUpperCase())) return 'Buyer PAN must be a valid 10-character PAN';
  if (inv.clientEmail && !EMAIL_RX.test(inv.clientEmail)) return 'Client email is not a valid email address';
  if (inv.companyEmail && !EMAIL_RX.test(inv.companyEmail)) return 'Company email is not a valid email address';
  if (inv.companyGst && !GSTIN_RX.test(String(inv.companyGst).toUpperCase())) return 'Company GSTIN must be a valid 15-character GSTIN';
  if (inv.companyPan && !PAN_RX.test(String(inv.companyPan).toUpperCase())) return 'Company PAN must be a valid 10-character PAN';
  if (inv.issueDate && inv.dueDate && String(inv.dueDate) < String(inv.issueDate)) return 'Due date cannot be earlier than the issue date';
  return null;
};

// PUT /api/invoices/:id
export const updateInvoice = async (req, res, next) => {
  try {
    const invoice = await Invoice.findById(req.params.id);
    if (!invoice) {
      return res.status(404).json({ success: false, message: 'Invoice not found' });
    }
    if (!canUserAccessBranch(req.user, invoice.branch)) {
      return denyBranchAccess(res, req, invoice.branch, 'invoice');
    }

    const body = req.body || {};
    const bad = (message) => res.status(400).json({ success: false, message });
    const isYmd = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v)) && !Number.isNaN(Date.parse(v));

    // Editable invoice fields (including manual invoice number with uniqueness check); payments are separate.
    if (body.invoiceNumber !== undefined) {
      const nextInvNo = String(body.invoiceNumber || '').trim();
      if (!nextInvNo) return bad('Invoice number is required');
      if (nextInvNo !== invoice.invoiceNumber) {
        const dupInv = await Invoice.findOne({ invoiceNumber: nextInvNo, _id: { $ne: invoice._id } }).select('_id').lean();
        if (dupInv) return bad(`Invoice number "${nextInvNo}" already exists`);
        invoice.invoiceNumber = nextInvNo;
      }
    }
    const prevAdvance = Number(invoice.advanceAmount || 0);
    const nonAdvancePaid = Math.max(0, Number(invoice.paidAmount || 0) - prevAdvance);

    const editable = ['clientName', 'title', 'issueDate', 'dueDate', 'gstCategory', 'gstType', 'buyerGstin', 'buyerPan',
      'buyerAddress', 'hsn', 'gstTaxRateId', 'notes', 'lutNumber', 'exemptionReason', 'status',
      'clientId', 'branch', 'clientMode', 'clientEmail', 'clientPhone', 'projectId', 'projectName',
      'companyName', 'companyTagline', 'companyContactPerson', 'companyEmail', 'companyPhone', 'companyGst', 'companyPan',
      'companyAddress', 'companyLogo', 'signatoryName', 'signatoryDesignation', 'signatorySeal',
      'senderProfileId', 'bankProfileId', 'discountType', 'discountValue', 'advanceAmount', 'advanceDate'];
    if (body.branch !== undefined) {
      const branchRes = await validateBranchSelection(body.branch, { allowAll: false, required: true, defaultToPrimary: false });
      if (!branchRes.ok) return bad(branchRes.message);
      if (!canUserWriteBranch(req.user, branchRes.branch)) {
        return denyBranchAccess(res, req, branchRes.branch, 'invoice');
      }
      body.branch = branchRes.branch;
    }
    for (const key of editable) {
      if (body[key] !== undefined) invoice[key] = typeof body[key] === 'string' ? body[key].trim() : body[key];
    }
    if (body.advanceAmount !== undefined) {
      const advVal = body.advanceAmount === '' || body.advanceAmount === null ? 0 : Number(body.advanceAmount);
      if (!Number.isFinite(advVal) || advVal < 0) return bad('Advance amount must be zero or more');
      invoice.advanceAmount = Math.round(advVal * 100) / 100;
      invoice.paidAmount = Math.round((nonAdvancePaid + invoice.advanceAmount) * 100) / 100;
    }
    if (body.advanceDate !== undefined) {
      const advDateStr = String(body.advanceDate || '').trim();
      if (advDateStr && !isYmd(advDateStr)) return bad('Advance date must be a valid date (YYYY-MM-DD)');
      invoice.advanceDate = advDateStr;
    }
    if (body.bankDetails && typeof body.bankDetails === 'object') {
      const bankKeys = ['bankName', 'accountName', 'accountType', 'accountNumber', 'ifsc', 'swiftCode', 'branch', 'upiId', 'qrCode', 'bankAddress'];
      const nextBank = { ...(invoice.bankDetails && invoice.bankDetails.toObject ? invoice.bankDetails.toObject() : (invoice.bankDetails || {})) };
      for (const k of bankKeys) if (body.bankDetails[k] !== undefined) nextBank[k] = String(body.bankDetails[k] ?? '').trim();
      invoice.bankDetails = nextBank;
    }

    const formatError = validateInvoiceFields(invoice);
    if (formatError) return bad(formatError);

    const isUpdateNoGst = invoice.gstCategory === 'Export LUT' || invoice.gstType === 'Export LUT' || invoice.gstType === 'Exempted';
    const refErr = await resolveInvoiceMasterRefs(invoice, body, isUpdateNoGst);
    if (refErr) return bad(refErr);

    if (!String(invoice.clientName || '').trim()) return bad('Client name is required');
    if (invoice.issueDate && !isYmd(invoice.issueDate)) return bad('Issue date must be a valid date (YYYY-MM-DD)');
    if (invoice.dueDate && !isYmd(invoice.dueDate)) return bad('Due date must be a valid date (YYYY-MM-DD)');

    if (body.items !== undefined) {
      if (!Array.isArray(body.items) || body.items.length === 0) return bad('At least one line item is required');
      const items = [];
      for (const [i, raw] of body.items.entries()) {
        const description = String(raw.description || '').trim();
        const price = Number(raw.price);
        const qty = raw.qty === undefined || raw.qty === '' ? 1 : Number(raw.qty);
        if (!description) return bad(`Line item ${i + 1}: description is required`);
        if (!Number.isFinite(price) || price < 0) return bad(`Line item ${i + 1}: price must be zero or more`);
        if (!Number.isFinite(qty) || qty < 0) return bad(`Line item ${i + 1}: quantity must be zero or more`);
        items.push({ sNo: i + 1, description, hsn: raw.hsn || invoice.hsn, price, qty, total: Math.round(price * qty * 100) / 100 });
      }
      invoice.items = items;
    }

    // Totals are always recomputed on the server from the line items.
    if (invoice.items && invoice.items.length) {
      const subtotal = Math.round(invoice.items.reduce((s, it) => s + (Number(it.price) || 0) * (Number(it.qty) || 0), 0) * 100) / 100;
      const rate = invoice.gstCategory === 'Export LUT' || invoice.gstType === 'Export LUT' || invoice.gstType === 'Exempted'
        ? 0
        : Number(body.gstRate ?? (Number(invoice.gstRate) > 0 ? invoice.gstRate : 18));
      const dErr = discountError(invoice.discountType || 'none', invoice.discountValue || 0, subtotal);
      if (dErr) return bad(dErr);
      const discountAmount = computeDiscount(subtotal, invoice.discountType, invoice.discountValue);
      const taxable = subtotal - discountAmount;
      const gstAmount = Math.round((taxable * rate) / 100);
      const total = taxable + gstAmount;
      const paid = Number(invoice.paidAmount || 0);
      if (paid > total + 0.001) return bad('The total cannot be lower than the amount already paid');
      invoice.subtotal = subtotal;
      invoice.discountAmount = discountAmount;
      if (!invoice.discountType || invoice.discountType === 'none') invoice.discountValue = 0;
      invoice.gstRate = rate;
      invoice.gstAmount = gstAmount;
      invoice.tax = gstAmount;
      invoice.cgstAmount = invoice.gstType === 'CGST+SGST' ? Math.round(gstAmount / 2) : 0;
      invoice.sgstAmount = invoice.gstType === 'CGST+SGST' ? gstAmount - Math.round(gstAmount / 2) : 0;
      invoice.igstAmount = invoice.gstType === 'IGST' ? gstAmount : 0;
      invoice.totalAmount = total;
      invoice.balance = Math.max(0, total - paid);
      if (total > 0 && invoice.balance === 0) invoice.status = 'Paid';
      else if (paid > 0 && invoice.balance > 0) invoice.status = 'Partially Paid';
      else if (invoice.status === 'Paid' || invoice.status === 'Partially Paid') invoice.status = 'Sent';
    } else if (body.advanceAmount !== undefined) {
      const total = Number(invoice.totalAmount || 0);
      const paid = Number(invoice.paidAmount || 0);
      if (paid > total + 0.001) return bad('Advance / paid amount cannot exceed the invoice total');
      invoice.balance = Math.max(0, total - paid);
      if (total > 0 && invoice.balance === 0) invoice.status = 'Paid';
      else if (paid > 0 && invoice.balance > 0) invoice.status = 'Partially Paid';
      else if (invoice.status === 'Paid' || invoice.status === 'Partially Paid') invoice.status = 'Sent';
    }

    const saved = await invoice.save();
    await syncFinanceInvoiceJournal(saved);
    res.status(200).json({
      success: true,
      message: 'Invoice updated successfully',
      data: saved,
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/invoices/:id/payment (Record settlement)
export const recordPayment = async (req, res, next) => {
  try {
    const invoice = await Invoice.findById(req.params.id);
    if (!invoice) {
      return res.status(404).json({ success: false, message: 'Invoice not found' });
    }
    if (!canUserAccessBranch(req.user, invoice.branch)) {
      return denyBranchAccess(res, req, invoice.branch, 'invoice');
    }

    const amount = Number(req.body.amount || 0);
    if (amount <= 0) {
      return res.status(400).json({ success: false, message: 'Payment amount must be greater than zero' });
    }

    const newPaid = Number(invoice.paidAmount || 0) + amount;
    invoice.paidAmount = Math.min(newPaid, invoice.totalAmount);
    invoice.balance = Math.max(0, invoice.totalAmount - invoice.paidAmount);

    if (req.body.paymentRef) {
      invoice.paymentRef = req.body.paymentRef;
    }
    if (req.body.paymentMode) {
      invoice.paymentMode = req.body.paymentMode;
    }

    invoice.status = invoice.balance === 0 ? 'Paid' : 'Partially Paid';

    const saved = await invoice.save();
    await syncFinanceInvoiceJournal(saved);

    res.status(200).json({
      success: true,
      message: `Recorded payment of ₹ ${amount.toLocaleString('en-IN')}`,
      data: saved,
    });
  } catch (error) {
    next(error);
  }
};

// DELETE /api/invoices/:id
export const deleteInvoice = async (req, res, next) => {
  try {
    const existing = await Invoice.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Invoice not found' });
    }
    if (!canUserAccessBranch(req.user, existing.branch)) {
      return denyBranchAccess(res, req, existing.branch, 'invoice');
    }
    await Invoice.findByIdAndDelete(req.params.id);
    await removeJournalForSource('FinanceInvoice', req.params.id);

    res.status(200).json({
      success: true,
      message: 'Invoice deleted successfully',
      id: req.params.id,
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/invoices/reset
export const resetInvoices = async (req, res, next) => {
  try {
    if (!demoSeedEnabled()) {
      return res.status(403).json({ success: false, message: 'Demo reset is disabled unless SEED_DEMO_DATA=true' });
    }
    await Invoice.deleteMany({});
    try {
      await removeJournalForSource('FinanceInvoice', '', { sourceIdPrefix: true });
    } catch (e) {}
    for (const inv of liveInvoices) {
      const created = await Invoice.create(inv);
      await syncFinanceInvoiceJournal(created);
    }
    const fresh = await Invoice.find().sort({ issueDate: 1, createdAt: 1 });
    res.status(200).json({
      success: true,
      message: 'Invoices reset to live records',
      count: fresh.length,
      data: fresh,
    });
  } catch (error) {
    next(error);
  }
};

