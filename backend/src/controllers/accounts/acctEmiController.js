import Emi from '../../models/accounts/Emi.js';
import ExpenseCategory from '../../models/accounts/ExpenseCategory.js';
import {
  nextEntryNumber, round2,
  resolveCategoryRef, buildCategoryQueryFilter
} from '../../utils/accountsEngine.js';
import { computeEmi, progressOf, validateEmiInput } from '../../utils/emiEngine.js';
import {
  validateBranchSelection,
  branchScopeMongoFilter,
  canUserAccessBranch,
  canUserWriteBranch,
  resolveScopedWriteBranch,
  denyBranchAccess
} from '../../utils/branchHelper.js';

const escapeRx = (v) => new RegExp(String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');

const FIELDS = ['productName', 'category', 'categoryId', 'principal', 'emiCount', 'interestRate', 'startDate', 'emiDate', 'paidCount', 'initialPayment', 'processingCharges', 'transactionFee', 'branch', 'notes', 'attachments'];

/** Plain object with the live progress fields merged in (derived money is always recomputed, so older records without fees stay correct). */
const decorate = (doc) => {
  const { schedule, ...calc } = computeEmi(doc); // eslint-disable-line no-unused-vars
  return { ...doc.toObject(), ...calc, ...progressOf(doc) };
};

/** Pick + normalise writable fields from a request body. */
const clean = (body, base = {}) => {
  const out = { ...base };
  FIELDS.forEach((f) => { if (body[f] !== undefined) out[f] = body[f]; });
  if (out.paidCount === undefined || out.paidCount === '') out.paidCount = 0;
  ['initialPayment', 'processingCharges', 'transactionFee'].forEach((k) => {
    if (out[k] === undefined || out[k] === '' || out[k] === null) out[k] = 0;
  });
  if (typeof out.productName === 'string') out.productName = out.productName.trim();
  if (typeof out.category === 'string') out.category = out.category.trim();
  if (out.emiDate !== undefined && typeof out.emiDate === 'string') out.emiDate = out.emiDate.trim();
  if (body.startDate && !body.emiDate && (!base.emiDate || base.emiDate === base.startDate)) {
    out.emiDate = out.startDate;
  } else if (!out.emiDate && out.startDate) {
    out.emiDate = out.startDate;
  }
  if (!out.branch || !String(out.branch).trim()) out.branch = 'All Branches';
  return out;
};

const derived = (v) => {
  const { schedule, ...rest } = computeEmi(v); // eslint-disable-line no-unused-vars
  return rest;
};

const badRequest = (res, errors) =>
  res.status(400).json({ success: false, message: errors[0], errors });

// GET /api/accounts/emi?category=&status=&branch=&q=
export const getAllEmis = async (req, res, next) => {
  try {
    const { category, categoryId, status, branch, q } = req.query;
    const brCheck = branchScopeMongoFilter(req.user, branch);
    if (brCheck.unauthorized) {
      return res.status(200).json({
        success: true,
        message: 'EMI plans retrieved successfully',
        data: [],
        kpis: { totalPlans: 0, activeEmis: 0, monthlyOutflow: 0, totalCharges: 0, outstanding: 0 }
      });
    }
    const query = {};
    const catFilter = buildCategoryQueryFilter({ categoryId, category });
    if (catFilter) {
      if (catFilter.$or) {
        query.$and = query.$and || [];
        query.$and.push(catFilter);
      } else {
        Object.assign(query, catFilter);
      }
    }
    if (brCheck.filter) query.branch = brCheck.filter;
    if (q && q.trim()) {
      const rx = escapeRx(q.trim());
      query.$or = [{ emiNumber: rx }, { productName: rx }, { category: rx }];
    }
    const kpiFilter = brCheck.filter ? { branch: brCheck.filter } : {};
    const [docs, all] = await Promise.all([Emi.find(query).sort({ startDate: 1, createdAt: 1 }), Emi.find(kpiFilter)]);
    let data = docs.map(decorate);
    if (status && status !== 'All') data = data.filter((d) => d.status === status);
    const live = all.map(decorate);
    const open = live.filter((d) => d.status !== 'Completed');
    return res.status(200).json({
      success: true,
      message: 'EMI plans retrieved successfully',
      data,
      kpis: {
        totalPlans: live.length,
        activeEmis: open.length,
        monthlyOutflow: round2(open.reduce((s, d) => s + d.monthlyOutflow, 0)),
        totalCharges: round2(live.reduce((s, d) => s + d.totalCharges, 0)),
        outstanding: round2(live.reduce((s, d) => s + d.outstandingAmount, 0))
      }
    });
  } catch (error) {
    return next(error);
  }
};

// POST /api/accounts/emi/calculate — preview only, nothing is saved
export const calculateEmi = (req, res) => {
  const body = clean(req.body);
  const errors = validateEmiInput(body);
  if (errors.length) return badRequest(res, errors);
  return res.status(200).json({ success: true, message: 'EMI calculated', data: computeEmi(body) });
};

// GET /api/accounts/emi/:id — includes the full instalment schedule
export const getEmiById = async (req, res, next) => {
  try {
    const doc = await Emi.findById(req.params.id);
    if (!doc) return res.status(404).json({ success: false, message: 'EMI plan not found' });
    if (!canUserAccessBranch(req.user, doc.branch)) return denyBranchAccess(res, req, doc.branch, 'EMI plan');
    const { schedule } = computeEmi(doc);
    return res.status(200).json({
      success: true,
      message: 'EMI plan retrieved successfully',
      data: { ...decorate(doc), schedule }
    });
  } catch (error) {
    return next(error);
  }
};

export const createEmi = async (req, res, next) => {
  try {
    const rawBranch = resolveScopedWriteBranch(req.user, req.body?.branch);
    const branchRes = await validateBranchSelection(rawBranch, { allowAll: true, defaultToPrimary: true, fallbackAll: true });
    if (!branchRes.ok) return res.status(400).json({ success: false, message: branchRes.message });
    if (!canUserWriteBranch(req.user, branchRes.branch)) return denyBranchAccess(res, req, branchRes.branch, 'EMI plan');
    const catDoc = await resolveCategoryRef(ExpenseCategory, req.body || {});
    const body = clean({
      ...(req.body || {}),
      branch: branchRes.branch,
      ...(catDoc ? { categoryId: catDoc._id, category: catDoc.name } : {})
    });
    const errors = validateEmiInput(body);
    if (errors.length) return badRequest(res, errors);
    const emiNumber = await nextEntryNumber(Emi, 'EMI', 'emiNumber');
    const doc = await Emi.create({ ...body, emiNumber, ...derived(body) });
    return res.status(201).json({ success: true, message: 'EMI plan created successfully', data: decorate(doc) });
  } catch (error) {
    return next(error);
  }
};

export const updateEmi = async (req, res, next) => {
  try {
    const doc = await Emi.findById(req.params.id);
    if (!doc) return res.status(404).json({ success: false, message: 'EMI plan not found' });
    if (!canUserAccessBranch(req.user, doc.branch)) return denyBranchAccess(res, req, doc.branch, 'EMI plan');
    if (req.body?.branch !== undefined) {
      const branchRes = await validateBranchSelection(req.body.branch, { allowAll: true, required: true, defaultToPrimary: false });
      if (!branchRes.ok) return res.status(400).json({ success: false, message: branchRes.message });
      if (!canUserWriteBranch(req.user, branchRes.branch)) return denyBranchAccess(res, req, branchRes.branch, 'EMI plan');
      req.body.branch = branchRes.branch;
    }
    const catDoc = (req.body?.categoryId !== undefined || req.body?.category !== undefined)
      ? await resolveCategoryRef(ExpenseCategory, req.body || {})
      : null;
    const merged = clean({
      ...(req.body || {}),
      ...(catDoc ? { categoryId: catDoc._id, category: catDoc.name } : {})
    }, {
      productName: doc.productName, category: doc.category, categoryId: doc.categoryId || null, principal: doc.principal, emiCount: doc.emiCount,
      interestRate: doc.interestRate, startDate: doc.startDate, emiDate: doc.emiDate || doc.startDate, paidCount: doc.paidCount,
      initialPayment: doc.initialPayment || 0, processingCharges: doc.processingCharges || 0, transactionFee: doc.transactionFee || 0,
      branch: doc.branch, notes: doc.notes, attachments: doc.attachments || []
    });
    if (req.body?.branch !== undefined) {
      merged.branch = req.body.branch;
    }
    const errors = validateEmiInput(merged);
    if (errors.length) return badRequest(res, errors);
    Object.assign(doc, merged, derived(merged));
    await doc.save();
    return res.status(200).json({ success: true, message: 'EMI plan updated successfully', data: decorate(doc) });
  } catch (error) {
    return next(error);
  }
};

const adjustPaidCount = async (req, res, next, delta) => {
  try {
    const doc = await Emi.findById(req.params.id);
    if (!doc) return res.status(404).json({ success: false, message: 'EMI plan not found' });
    if (!canUserAccessBranch(req.user, doc.branch)) return denyBranchAccess(res, req, doc.branch, 'EMI plan');
    const currentPaid = Number(doc.paidCount) || 0;
    const totalCount = Number(doc.emiCount) || 0;
    if (delta > 0 && currentPaid >= totalCount) {
      return res.status(409).json({ success: false, message: 'All EMIs for this plan are already paid' });
    }
    if (delta < 0 && currentPaid <= 0) {
      return res.status(409).json({ success: false, message: 'No paid EMIs to reduce' });
    }
    doc.paidCount = Math.min(totalCount, Math.max(0, currentPaid + delta));
    await doc.save();
    const message = delta > 0
      ? `EMI ${doc.paidCount} of ${doc.emiCount} marked as paid`
      : `Paid EMI count reduced to ${doc.paidCount} of ${doc.emiCount}`;
    return res.status(200).json({ success: true, message, data: decorate(doc) });
  } catch (error) {
    return next(error);
  }
};

// POST /api/accounts/emi/:id/pay — record the next instalment as paid (or reduce when action='reduce')
export const payEmi = (req, res, next) => {
  const delta = req.body?.action === 'reduce' || Number(req.body?.delta) === -1 ? -1 : 1;
  return adjustPaidCount(req, res, next, delta);
};

// POST /api/accounts/emi/:id/unpay — reduce paid EMI count by 1
export const unpayEmi = (req, res, next) => adjustPaidCount(req, res, next, -1);

export const deleteEmi = async (req, res, next) => {
  try {
    const existing = await Emi.findById(req.params.id);
    if (!existing) return res.status(404).json({ success: false, message: 'EMI plan not found' });
    if (!canUserAccessBranch(req.user, existing.branch)) return denyBranchAccess(res, req, existing.branch, 'EMI plan');
    await Emi.findByIdAndDelete(req.params.id);
    return res.status(200).json({ success: true, message: 'EMI plan deleted successfully', data: { id: req.params.id } });
  } catch (error) {
    return next(error);
  }
};
