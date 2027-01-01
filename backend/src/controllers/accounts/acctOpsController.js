import Expense from '../../models/accounts/Expense.js';
import ExpenseCategory from '../../models/accounts/ExpenseCategory.js';
import ExpenseType from '../../models/accounts/ExpenseType.js';
import SalesInvoice from '../../models/accounts/SalesInvoice.js';
import StockInward from '../../models/accounts/StockInward.js';
import Emi from '../../models/accounts/Emi.js';
import Staff from '../../models/Staff.js';
import { ensureSystemExpenseTypes, SYSTEM_EXPENSE_TYPES } from '../../utils/seedAccounts.js';
import {
  postJournal, replaceJournalForSource, removeJournalForSource,
  nextEntryNumber, CASH_ACCOUNT_FOR_MODE, round2,
  resolveCategoryRef, buildCategoryQueryFilter,
  VALID_ENTRY_TYPES, normalizeEntryType, formatStaffDisplayName, resolveCounterparty
} from '../../utils/accountsEngine.js';
import {
  validateBranchSelection,
  branchScopeMongoFilter,
  canUserAccessBranch,
  canUserWriteBranch,
  resolveScopedWriteBranch,
  denyBranchAccess
} from '../../utils/branchHelper.js';

const escapeRx = (v) => new RegExp(String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');

// ===========================================================================
// EXPENSES
// ===========================================================================

const syncExpenseJournal = async (expense) => {
  const accountCode = expense.accountCode && expense.accountCode !== '5000'
    ? expense.accountCode
    : '5000';
  const cashCode = CASH_ACCOUNT_FOR_MODE[expense.paymentMode] || '1020';
  await replaceJournalForSource('Expenses', expense._id.toString(), {
    date: expense.date,
    description: `Expense — ${expense.name}`,
    sourceModule: 'Expenses',
    sourceId: expense._id.toString(),
    reference: expense.name,
    branch: expense.branch,
    lines: [
      { accountCode, debit: expense.amount, credit: 0 },
      { accountCode: cashCode, debit: 0, credit: expense.amount }
    ]
  });
};

const VALID_EXPENSE_TYPES = VALID_ENTRY_TYPES;
const normalizeExpenseType = normalizeEntryType;

/** Resolves client or employee metadata for an expense and clears unrelated party fields. */
const resolveExpenseParty = ({ expenseType, ...rest }) =>
  resolveCounterparty({ entryType: expenseType, entryLabel: 'expense', ...rest });

/** Returns active branch-scoped employees with their role for Expense dropdowns. */
export const getEmployeeExpenseOptions = async (req, res, next) => {
  try {
    const brCheck = branchScopeMongoFilter(req.user, req.query.branch);
    if (brCheck.unauthorized) {
      return res.status(200).json({ success: true, message: 'Employee options retrieved successfully', data: [] });
    }
    const query = { status: 'Active' };
    if (brCheck.filter) query.branch = brCheck.filter;
    const docs = await Staff.find(query)
      .select('firstName middleName lastName name role staffCode employeeCode branch status')
      .sort({ name: 1, firstName: 1 })
      .lean();
    const data = docs.map((s) => ({
      _id: String(s._id),
      staffCode: s.staffCode || s.employeeCode || '',
      name: formatStaffDisplayName(s),
      role: String(s.role || 'Staff').trim(),
      branch: s.branch || '',
      status: s.status || 'Active'
    })).filter((s) => s.name);
    return res.status(200).json({ success: true, message: 'Employee options retrieved successfully', data });
  } catch (error) {
    return next(error);
  }
};

export const getAllExpenses = async (req, res, next) => {
  try {
    const { category, categoryId, branch, q, from, to, startDate, endDate, date, expenseType, clientId, staffId } = req.query;
    const effFrom = from || startDate || date || '';
    const effTo = to || endDate || date || '';
    const brCheck = branchScopeMongoFilter(req.user, branch);
    if (brCheck.unauthorized) {
      return res.status(200).json({
        success: true,
        message: 'Expenses retrieved successfully',
        data: [],
        kpis: { totalExpenses: 0, operatingOverhead: 0, topCategory: '—', topCategoryAmount: 0 }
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
    if (expenseType && String(expenseType).trim() && expenseType !== 'All') {
      const cleanType = normalizeExpenseType(expenseType);
      query.expenseType = cleanType === 'Normal' ? { $in: ['Normal', null, ''] } : cleanType;
    }
    if (clientId && String(clientId).trim()) query.clientId = String(clientId).trim();
    if (staffId && String(staffId).trim()) query.staffId = String(staffId).trim();
    if (brCheck.filter) query.branch = brCheck.filter;
    if (effFrom || effTo) {
      query.date = {};
      if (effFrom) query.date.$gte = effFrom;
      if (effTo) query.date.$lte = effTo;
    }
    if (q && q.trim()) {
      const rx = escapeRx(q.trim());
      query.$or = [
        { name: rx }, { purpose: rx }, { description: rx }, { notes: rx }, { category: rx },
        { clientName: rx }, { staffName: rx }, { staffRole: rx }
      ];
    }

    const kpiFilter = {};
    if (brCheck.filter) kpiFilter.branch = brCheck.filter;
    if (query.date) kpiFilter.date = query.date;
    const sameFilter = Object.keys(query).length === Object.keys(kpiFilter).length &&
      Object.keys(query).every((k) => query[k] === kpiFilter[k]);
    const [expenses, all] = sameFilter
      ? await Promise.all([Expense.find(query).sort({ date: 1, createdAt: 1 }).lean()])
          .then(([exps]) => [exps, exps])
      : await Promise.all([
          Expense.find(query).sort({ date: 1, createdAt: 1 }).lean(),
          Expense.find(kpiFilter).select('amount category').lean()
        ]);
    const total = round2(all.reduce((s, e) => s + (Number(e.amount) || 0), 0));
    const byCategory = new Map();
    for (const e of all) {
      byCategory.set(e.category, round2((byCategory.get(e.category) || 0) + (Number(e.amount) || 0)));
    }
    const top = [...byCategory.entries()].sort((a, b) => b[1] - a[1])[0];

    return res.status(200).json({
      success: true,
      message: 'Expenses retrieved successfully',
      data: expenses,
      kpis: {
        totalExpenses: total,
        operatingOverhead: total,
        topCategory: top ? top[0] : '—',
        topCategoryAmount: top ? top[1] : 0
      }
    });
  } catch (error) {
    return next(error);
  }
};

/** Resolves name & purpose uniformly across Normal/Custom types (Name required, Purpose optional) and Client/Employee (Purpose optional). */
const resolveExpenseNameAndPurpose = (expenseType, rawName, rawPurpose, fallbackLabel = '') => {
  const cleanName = String(rawName || '').trim();
  const cleanPurpose = String(rawPurpose || '').trim();
  if (!['Client', 'Employee'].includes(expenseType)) {
    if (!cleanName) return { error: 'Expense name is required' };
    return { name: cleanName, purpose: cleanPurpose };
  }
  const resolvedName = cleanPurpose || cleanName || String(fallbackLabel || '').trim() || expenseType;
  return { name: resolvedName, purpose: cleanPurpose };
};

export const createExpense = async (req, res, next) => {
  try {
    const body = req.body || {};
    const expenseType = normalizeExpenseType(body.expenseType);
    if (!body.category) {
      return res.status(400).json({ success: false, message: 'Expense category is required' });
    }
    if (!(Number(body.amount) > 0)) {
      return res.status(400).json({ success: false, message: 'Expense amount must be greater than zero' });
    }
    if (!body.date) {
      return res.status(400).json({ success: false, message: 'Expense date is required' });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(body.date)) || Number.isNaN(Date.parse(body.date))) {
      return res.status(400).json({ success: false, message: 'Expense date must be a valid date (YYYY-MM-DD)' });
    }
    const branchRes = await validateBranchSelection(resolveScopedWriteBranch(req.user, body.branch), { allowAll: true, defaultToPrimary: true, fallbackAll: true });
    if (!branchRes.ok) {
      return res.status(400).json({ success: false, message: branchRes.message });
    }
    body.branch = branchRes.branch;
    if (!canUserWriteBranch(req.user, body.branch)) {
      return denyBranchAccess(res, req, body.branch, 'expense');
    }

    const party = await resolveExpenseParty({
      expenseType,
      clientId: body.clientId,
      clientName: body.clientName,
      staffId: body.staffId,
      staffName: body.staffName,
      staffRole: body.staffRole
    });
    if (party.error) {
      return res.status(400).json({ success: false, message: party.error });
    }

    const catDoc = await resolveCategoryRef(ExpenseCategory, body);
    if (body.categoryId && !catDoc) {
      return res.status(400).json({ success: false, message: 'Selected expense category was not found' });
    }
    const catLabel = catDoc ? catDoc.name : body.category;
    const titleInfo = resolveExpenseNameAndPurpose(
      expenseType,
      body.name,
      body.purpose,
      party.clientName || party.staffName || catLabel
    );
    if (titleInfo.error) {
      return res.status(400).json({ success: false, message: titleInfo.error });
    }
    const cleanHexColor = (val) => {
      const s = String(val || '').trim();
      if (!s) return '';
      const norm = s.startsWith('#') ? s : `#${s}`;
      return /^#[0-9a-fA-F]{6}$/.test(norm) ? norm.toLowerCase() : '';
    };

    const expense = await Expense.create({
      ...body,
      expenseType,
      name: titleInfo.name,
      purpose: titleInfo.purpose,
      ...party,
      categoryId: catDoc ? catDoc._id : null,
      category: catLabel,
      color: cleanHexColor(body.color),
      accountCode: body.accountCode || catDoc?.accountCode || '5000'
    });
    await syncExpenseJournal(expense);

    return res.status(201).json({
      success: true,
      message: `Expense "${expense.purpose || expense.name}" recorded successfully`,
      data: expense
    });
  } catch (error) {
    return next(error);
  }
};

export const updateExpense = async (req, res, next) => {
  try {
    const expense = await Expense.findById(req.params.id);
    if (!expense) {
      return res.status(404).json({ success: false, message: 'Expense not found' });
    }
    if (!canUserAccessBranch(req.user, expense.branch)) {
      return denyBranchAccess(res, req, expense.branch, 'expense');
    }
    if (req.body?.branch !== undefined) {
      const branchRes = await validateBranchSelection(req.body.branch, { allowAll: true, required: true, defaultToPrimary: false });
      if (!branchRes.ok) {
        return res.status(400).json({ success: false, message: branchRes.message });
      }
      if (!canUserWriteBranch(req.user, branchRes.branch)) {
        return denyBranchAccess(res, req, branchRes.branch, 'expense');
      }
      req.body.branch = branchRes.branch;
    }
    const allowed = ['name', 'purpose', 'description', 'expenseType', 'clientId', 'clientName', 'staffId', 'staffName', 'staffRole', 'category', 'categoryId', 'amount', 'paymentMode', 'branch', 'date', 'color', 'notes', 'accountCode', 'attachments'];
    for (const field of allowed) {
      if (req.body?.[field] !== undefined) expense[field] = req.body[field];
    }
    if (req.body?.color !== undefined) {
      const s = String(req.body.color || '').trim();
      const norm = s ? (s.startsWith('#') ? s : `#${s}`) : '';
      expense.color = /^#[0-9a-fA-F]{6}$/.test(norm) ? norm.toLowerCase() : '';
    }
    if (req.body?.categoryId !== undefined || req.body?.category !== undefined) {
      const catDoc = await resolveCategoryRef(ExpenseCategory, {
        categoryId: req.body?.categoryId,
        category: req.body?.category
      });
      if (req.body?.categoryId && !catDoc) {
        return res.status(400).json({ success: false, message: 'Selected expense category was not found' });
      }
      if (catDoc) {
        expense.categoryId = catDoc._id;
        expense.category = catDoc.name;
        if (!req.body?.accountCode && catDoc.accountCode) expense.accountCode = catDoc.accountCode;
      }
    }
    expense.expenseType = normalizeExpenseType(expense.expenseType);
    const party = await resolveExpenseParty({
      expenseType: expense.expenseType,
      clientId: expense.clientId,
      clientName: expense.clientName,
      staffId: expense.staffId,
      staffName: expense.staffName,
      staffRole: expense.staffRole
    });
    if (party.error) {
      return res.status(400).json({ success: false, message: party.error });
    }
    Object.assign(expense, party);
    const titleInfo = resolveExpenseNameAndPurpose(
      expense.expenseType,
      req.body?.name !== undefined ? req.body.name : expense.name,
      req.body?.purpose !== undefined ? req.body.purpose : expense.purpose,
      party.clientName || party.staffName || expense.category
    );
    if (titleInfo.error) {
      return res.status(400).json({ success: false, message: titleInfo.error });
    }
    expense.name = titleInfo.name;
    expense.purpose = titleInfo.purpose;
    if (!String(expense.category || '').trim()) {
      return res.status(400).json({ success: false, message: 'Expense category is required' });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(expense.date)) || Number.isNaN(Date.parse(expense.date))) {
      return res.status(400).json({ success: false, message: 'Expense date must be a valid date (YYYY-MM-DD)' });
    }
    if (!(Number(expense.amount) > 0)) {
      return res.status(400).json({ success: false, message: 'Expense amount must be greater than zero' });
    }
    await expense.save();
    await syncExpenseJournal(expense);
    return res.status(200).json({
      success: true,
      message: `Expense "${expense.purpose || expense.name}" updated successfully`,
      data: expense
    });
  } catch (error) {
    return next(error);
  }
};

export const deleteExpense = async (req, res, next) => {
  try {
    const expense = await Expense.findById(req.params.id);
    if (!expense) {
      return res.status(404).json({ success: false, message: 'Expense not found' });
    }
    if (!canUserAccessBranch(req.user, expense.branch)) {
      return denyBranchAccess(res, req, expense.branch, 'expense');
    }
    await removeJournalForSource('Expenses', expense._id.toString());
    await Expense.findByIdAndDelete(expense._id);
    return res.status(200).json({
      success: true,
      message: `Expense "${expense.name}" deleted successfully`,
      data: { id: expense._id }
    });
  } catch (error) {
    return next(error);
  }
};

// ===========================================================================
// EXPENSE CATEGORIES
// ===========================================================================

export const getAllExpenseCategories = async (req, res, next) => {
  try {
    const branch = req.query.branch;
    const filter = branch && branch !== 'All Branches' ? { branch } : {};
    let categories = await ExpenseCategory.find(filter).sort({ name: 1 });
    const all = categories;
    const q = String(req.query.q || '').trim().toLowerCase();
    if (q) categories = all.filter((c) => [c.name, c.branch, c.status].some((v) => String(v || '').toLowerCase().includes(q)));
    return res.status(200).json({
      success: true,
      message: 'Expense categories retrieved successfully',
      data: categories,
      kpis: {
        total: all.length,
        active: all.filter((c) => c.status === 'Active').length,
        inactive: all.filter((c) => c.status !== 'Active').length
      }
    });
  } catch (error) {
    return next(error);
  }
};

export const createExpenseCategory = async (req, res, next) => {
  try {
    const body = req.body || {};
    const cleanName = String(body.name || '').trim();
    if (!cleanName) {
      return res.status(400).json({ success: false, message: 'Category name is required' });
    }
    const esc = cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const nameClash = await ExpenseCategory.findOne({ name: new RegExp(`^${esc}$`, 'i') });
    if (nameClash) {
      return res.status(400).json({ success: false, message: `Category "${cleanName}" already exists` });
    }
    const branchRes = await validateBranchSelection(body.branch, { allowAll: true, defaultToPrimary: true, fallbackAll: true });
    if (!branchRes.ok) {
      return res.status(400).json({ success: false, message: branchRes.message });
    }
    let cleanCode = String(body.code || '').trim();
    if (!cleanCode) {
      const slug = cleanName.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toUpperCase().slice(0, 12) || 'CAT';
      cleanCode = `${slug}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
    } else {
      const codeClash = await ExpenseCategory.findOne({ code: cleanCode });
      if (codeClash) {
        return res.status(400).json({ success: false, message: `Category code ${cleanCode} already exists` });
      }
    }
    const category = await ExpenseCategory.create({
      code: cleanCode,
      name: cleanName,
      description: String(body.description || '').trim(),
      accountCode: String(body.accountCode || '5000').trim() || '5000',
      branch: branchRes.branch,
      status: body.status === 'Inactive' ? 'Inactive' : 'Active'
    });
    return res.status(201).json({
      success: true,
      message: `Expense category "${category.name}" created successfully`,
      data: category
    });
  } catch (error) {
    return next(error);
  }
};

export const updateExpenseCategory = async (req, res, next) => {
  try {
    const category = await ExpenseCategory.findById(req.params.id);
    if (!category) {
      return res.status(404).json({ success: false, message: 'Expense category not found' });
    }
    if (req.body?.name !== undefined) {
      const cleanName = String(req.body.name || '').trim();
      if (!cleanName) {
        return res.status(400).json({ success: false, message: 'Category name is required' });
      }
      const esc = cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const dup = await ExpenseCategory.findOne({ _id: { $ne: category._id }, name: new RegExp(`^${esc}$`, 'i') });
      if (dup) {
        return res.status(400).json({ success: false, message: `Category "${cleanName}" already exists` });
      }
      req.body.name = cleanName;
    }
    if (req.body?.branch !== undefined) {
      const branchRes = await validateBranchSelection(req.body.branch, { allowAll: true, required: true, defaultToPrimary: false });
      if (!branchRes.ok) {
        return res.status(400).json({ success: false, message: branchRes.message });
      }
      req.body.branch = branchRes.branch;
    }
    const oldName = category.name;
    for (const field of ['code', 'name', 'description', 'accountCode', 'branch', 'status']) {
      if (req.body?.[field] !== undefined) category[field] = req.body[field];
    }
    await category.save();
    if (category.name !== oldName) {
      await Promise.all([
        Expense.updateMany(
          { $or: [{ categoryId: category._id }, { category: oldName }] },
          { $set: { category: category.name, categoryId: category._id } }
        ),
        StockInward.updateMany(
          { $or: [{ categoryId: category._id }, { category: oldName }] },
          { $set: { category: category.name, categoryId: category._id } }
        ),
        Emi.updateMany(
          { $or: [{ categoryId: category._id }, { category: oldName }] },
          { $set: { category: category.name, categoryId: category._id } }
        )
      ]);
    }
    return res.status(200).json({
      success: true,
      message: `Expense category "${category.name}" updated successfully`,
      data: category
    });
  } catch (error) {
    return next(error);
  }
};

export const deleteExpenseCategory = async (req, res, next) => {
  try {
    const category = await ExpenseCategory.findById(req.params.id);
    if (!category) {
      return res.status(404).json({ success: false, message: 'Expense category not found' });
    }
    const refFilter = { $or: [{ categoryId: category._id }, { category: category.name }] };
    const [usedExp, usedStock, usedEmi] = await Promise.all([
      Expense.countDocuments(refFilter),
      StockInward.countDocuments(refFilter),
      Emi.countDocuments(refFilter)
    ]);
    const used = usedExp + usedStock + usedEmi;
    if (used > 0) {
      return res.status(409).json({
        success: false,
        message: `Cannot delete "${category.name}" — ${used} record(s) still use this category`
      });
    }
    await ExpenseCategory.findByIdAndDelete(category._id);
    return res.status(200).json({
      success: true,
      message: `Expense category "${category.name}" deleted successfully`,
      data: { id: category._id }
    });
  } catch (error) {
    return next(error);
  }
};

// ===========================================================================
// EXPENSE TYPES (Custom Types & Preset List Name Values)
// ===========================================================================

const normalizeExpenseTypeNameList = (raw) => {
  const chunks = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
    ? raw.split(/[\n,]+/)
    : [];
  const seen = new Set();
  const out = [];
  for (const item of chunks) {
    const clean = String(item == null ? '' : item).trim().replace(/\s+/g, ' ');
    if (!clean) continue;
    const low = clean.toLowerCase();
    if (!seen.has(low)) {
      seen.add(low);
      out.push(clean);
    }
  }
  return out;
};

const sortExpenseTypeDocs = (list) => {
  const orderMap = new Map(SYSTEM_EXPENSE_TYPES.map((n, idx) => [n.toLowerCase(), idx]));
  return [...list].sort((a, b) => {
    const ia = orderMap.has(String(a.name || '').toLowerCase()) ? orderMap.get(String(a.name || '').toLowerCase()) : 999;
    const ib = orderMap.has(String(b.name || '').toLowerCase()) ? orderMap.get(String(b.name || '').toLowerCase()) : 999;
    if (ia !== ib) return ia - ib;
    return String(a.name || '').localeCompare(String(b.name || ''));
  });
};

export const getExpenseTypeOptions = async (req, res, next) => {
  try {
    await ensureSystemExpenseTypes();
    const brCheck = branchScopeMongoFilter(req.user, req.query.branch);
    if (brCheck.unauthorized) {
      return res.status(200).json({ success: true, message: 'Expense type options retrieved successfully', data: [] });
    }
    const query = { status: 'Active' };
    if (brCheck.filter) query.branch = brCheck.filter;
    const docs = await ExpenseType.find(query).lean();
    const sorted = sortExpenseTypeDocs(docs).map((d) => ({
      _id: String(d._id),
      name: d.name,
      names: Array.isArray(d.names) ? d.names : [],
      branch: d.branch || 'All Branches',
      isSystem: Boolean(d.isSystem)
    }));
    return res.status(200).json({
      success: true,
      message: 'Expense type options retrieved successfully',
      data: sorted
    });
  } catch (error) {
    return next(error);
  }
};

export const getAllExpenseTypes = async (req, res, next) => {
  try {
    await ensureSystemExpenseTypes();
    const { branch, status, q } = req.query;
    const brCheck = branchScopeMongoFilter(req.user, branch);
    if (brCheck.unauthorized) {
      return res.status(200).json({
        success: true,
        message: 'Expense types retrieved successfully',
        data: [],
        kpis: { total: 0, active: 0, withNames: 0 }
      });
    }
    const filter = {};
    if (status && status !== 'All') filter.status = status;
    if (brCheck.filter) filter.branch = brCheck.filter;
    if (q && String(q).trim()) {
      const rx = escapeRx(String(q).trim());
      filter.$or = [{ name: rx }, { names: rx }, { branch: rx }];
    }
    const docs = sortExpenseTypeDocs(await ExpenseType.find(filter).lean());
    const allFilter = brCheck.filter ? { branch: brCheck.filter } : {};
    const all = await ExpenseType.find(allFilter).select('status names').lean();
    const activeCount = all.filter((t) => t.status === 'Active').length;
    const withNamesCount = all.filter((t) => Array.isArray(t.names) && t.names.length > 0).length;
    return res.status(200).json({
      success: true,
      message: 'Expense types retrieved successfully',
      data: docs,
      kpis: {
        total: all.length,
        active: activeCount,
        withNames: withNamesCount,
        inactive: all.length - activeCount
      }
    });
  } catch (error) {
    return next(error);
  }
};

export const createExpenseType = async (req, res, next) => {
  try {
    const cleanName = String(req.body?.name || '').trim().replace(/\s+/g, ' ');
    if (!cleanName) {
      return res.status(400).json({ success: false, message: 'Expense type name is required' });
    }
    const esc = cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const clash = await ExpenseType.findOne({ name: new RegExp(`^${esc}$`, 'i') });
    if (clash) {
      return res.status(400).json({ success: false, message: `Expense type "${cleanName}" already exists` });
    }
    const branchRes = await validateBranchSelection(
      resolveScopedWriteBranch(req.user, req.body?.branch),
      { allowAll: true, defaultToPrimary: false, fallbackAll: true }
    );
    if (!branchRes.ok) {
      return res.status(400).json({ success: false, message: branchRes.message });
    }
    if (!canUserWriteBranch(req.user, branchRes.branch)) {
      return denyBranchAccess(res, req, branchRes.branch, 'expense type');
    }
    const names = normalizeExpenseTypeNameList(req.body?.names);
    const status = req.body?.status === 'Inactive' ? 'Inactive' : 'Active';
    const doc = await ExpenseType.create({
      name: cleanName,
      names,
      branch: branchRes.branch,
      status,
      isSystem: false
    });
    return res.status(201).json({
      success: true,
      message: `Expense type "${doc.name}" created successfully`,
      data: doc
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(400).json({ success: false, message: 'Expense type name must be unique' });
    }
    return next(error);
  }
};

export const updateExpenseType = async (req, res, next) => {
  try {
    const doc = await ExpenseType.findById(req.params.id);
    if (!doc) {
      return res.status(404).json({ success: false, message: 'Expense type not found' });
    }
    if (req.body?.name !== undefined) {
      const nextName = String(req.body.name || '').trim().replace(/\s+/g, ' ');
      if (!nextName) {
        return res.status(400).json({ success: false, message: 'Expense type name cannot be empty' });
      }
      if (doc.isSystem && nextName.toLowerCase() !== doc.name.toLowerCase()) {
        return res.status(400).json({ success: false, message: `Built-in type "${doc.name}" cannot be renamed` });
      }
      if (!doc.isSystem) {
        const esc = nextName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const dup = await ExpenseType.findOne({ _id: { $ne: doc._id }, name: new RegExp(`^${esc}$`, 'i') });
        if (dup) {
          return res.status(400).json({ success: false, message: `Expense type "${nextName}" already exists` });
        }
        doc.name = nextName;
      }
    }
    if (req.body?.names !== undefined) {
      doc.names = normalizeExpenseTypeNameList(req.body.names);
    }
    if (req.body?.branch !== undefined) {
      const branchRes = await validateBranchSelection(req.body.branch, { allowAll: true, required: true, defaultToPrimary: false });
      if (!branchRes.ok) {
        return res.status(400).json({ success: false, message: branchRes.message });
      }
      if (!canUserWriteBranch(req.user, branchRes.branch)) {
        return denyBranchAccess(res, req, branchRes.branch, 'expense type');
      }
      doc.branch = branchRes.branch;
    }
    if (req.body?.status !== undefined) {
      if (doc.isSystem && req.body.status === 'Inactive') {
        return res.status(400).json({ success: false, message: `Built-in type "${doc.name}" must remain Active` });
      }
      doc.status = req.body.status === 'Inactive' ? 'Inactive' : 'Active';
    }
    await doc.save();
    return res.status(200).json({
      success: true,
      message: `Expense type "${doc.name}" updated successfully`,
      data: doc
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(400).json({ success: false, message: 'Expense type name must be unique' });
    }
    return next(error);
  }
};

export const deleteExpenseType = async (req, res, next) => {
  try {
    const doc = await ExpenseType.findById(req.params.id);
    if (!doc) {
      return res.status(404).json({ success: false, message: 'Expense type not found' });
    }
    if (doc.isSystem) {
      return res.status(400).json({ success: false, message: `Built-in type "${doc.name}" cannot be deleted` });
    }
    const [usedExp, usedInw] = await Promise.all([
      Expense.countDocuments({ expenseType: doc.name }),
      SalesInvoice.countDocuments({ inwardType: doc.name })
    ]);
    const used = usedExp + usedInw;
    if (used > 0) {
      return res.status(409).json({
        success: false,
        message: `Cannot delete "${doc.name}" — ${used} record(s) still use this type`
      });
    }
    await ExpenseType.findByIdAndDelete(doc._id);
    return res.status(200).json({
      success: true,
      message: `Expense type "${doc.name}" deleted successfully`,
      data: { id: doc._id }
    });
  } catch (error) {
    return next(error);
  }
};

// ===========================================================================
// STOCK INWARD
// ===========================================================================

export const getAllStockInwards = async (req, res, next) => {
  try {
    const { category, categoryId, status, branch, q, from, to, startDate, endDate, date } = req.query;
    const effFrom = from || startDate || date || '';
    const effTo = to || endDate || date || '';
    const brCheck = branchScopeMongoFilter(req.user, branch);
    if (brCheck.unauthorized) {
      return res.status(200).json({
        success: true,
        message: 'Stock inwards retrieved successfully',
        data: [],
        kpis: { totalInwards: 0, totalProcuredValue: 0, paidToSuppliers: 0, accountsPayable: 0 }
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
    if (status && status !== 'All') query.status = status;
    if (brCheck.filter) query.branch = brCheck.filter;
    if (effFrom || effTo) {
      query.date = {};
      if (effFrom) query.date.$gte = effFrom;
      if (effTo) query.date.$lte = effTo;
    }
    if (q && q.trim()) {
      const rx = escapeRx(q.trim());
      query.$or = [{ inwardNumber: rx }, { supplier: rx }, { supplierInvoice: rx }];
    }

    const inwards = await StockInward.find(query).sort({ date: 1, createdAt: 1 });
    const kpiFilter = brCheck.filter ? { branch: brCheck.filter } : {};
    const all = await StockInward.find(kpiFilter);

    return res.status(200).json({
      success: true,
      message: 'Stock inwards retrieved successfully',
      data: inwards,
      kpis: {
        totalInwards: all.length,
        totalProcuredValue: round2(all.reduce((s, i) => s + (Number(i.totalAmount) || 0), 0)),
        paidToSuppliers: round2(all.reduce((s, i) => s + (Number(i.paidAmount) || 0), 0)),
        accountsPayable: round2(all.reduce((s, i) => s + (Number(i.balanceDue) || 0), 0))
      }
    });
  } catch (error) {
    return next(error);
  }
};

export const getStockInwardById = async (req, res, next) => {
  try {
    const inward = await StockInward.findById(req.params.id);
    if (!inward) {
      return res.status(404).json({ success: false, message: 'Stock inward not found' });
    }
    if (!canUserAccessBranch(req.user, inward.branch)) {
      return denyBranchAccess(res, req, inward.branch, 'stock inward');
    }
    return res.status(200).json({
      success: true,
      message: 'Stock inward retrieved successfully',
      data: inward
    });
  } catch (error) {
    return next(error);
  }
};

const syncStockJournal = async (inward) => {
  const cashCode = '1020';
  await replaceJournalForSource('StockInward', inward._id.toString(), {
    date: inward.date,
    description: `Stock inward ${inward.inwardNumber} — ${inward.supplier}`,
    sourceModule: 'StockInward',
    sourceId: inward._id.toString(),
    reference: inward.inwardNumber,
    branch: inward.branch,
    lines: [
      { accountCode: '1300', debit: inward.totalAmount, credit: 0 },
      ...(inward.paidAmount > 0 ? [{ accountCode: cashCode, debit: 0, credit: inward.paidAmount }] : []),
      ...(inward.balanceDue > 0 ? [{ accountCode: '2000', debit: 0, credit: inward.balanceDue }] : [])
    ]
  });
};

export const createStockInward = async (req, res, next) => {
  try {
    const body = req.body || {};
    if (!body.supplier || !String(body.supplier).trim()) {
      return res.status(400).json({ success: false, message: 'Supplier is required' });
    }
    if (!body.date) {
      return res.status(400).json({ success: false, message: 'Inward date is required' });
    }
    if (!Array.isArray(body.items) || !body.items.length) {
      return res.status(400).json({ success: false, message: 'At least one item is required' });
    }
    const badItem = body.items.find((i) => !i.description || (Number(i.quantity) || 0) < 1);
    if (badItem) {
      return res.status(400).json({ success: false, message: 'Every item needs a description and a quantity of at least 1' });
    }
    const branchRes = await validateBranchSelection(resolveScopedWriteBranch(req.user, body.branch), { allowAll: true, defaultToPrimary: true, fallbackAll: true });
    if (!branchRes.ok) {
      return res.status(400).json({ success: false, message: branchRes.message });
    }
    body.branch = branchRes.branch;
    if (!canUserWriteBranch(req.user, body.branch)) {
      return denyBranchAccess(res, req, body.branch, 'stock inward');
    }

    const catDoc = (body.categoryId || body.category)
      ? await resolveCategoryRef(ExpenseCategory, body)
      : null;
    const inwardNumber = await nextEntryNumber(StockInward, 'SI', 'inwardNumber');
    const inward = await StockInward.create({
      ...body,
      categoryId: catDoc ? catDoc._id : null,
      ...(catDoc ? { category: catDoc.name } : {}),
      inwardNumber
    });
    await syncStockJournal(inward);

    return res.status(201).json({
      success: true,
      message: `Stock inward ${inward.inwardNumber} recorded successfully`,
      data: inward
    });
  } catch (error) {
    return next(error);
  }
};

export const updateStockInward = async (req, res, next) => {
  try {
    const inward = await StockInward.findById(req.params.id);
    if (!inward) {
      return res.status(404).json({ success: false, message: 'Stock inward not found' });
    }
    if (!canUserAccessBranch(req.user, inward.branch)) {
      return denyBranchAccess(res, req, inward.branch, 'stock inward');
    }
    if (req.body?.branch !== undefined) {
      const branchRes = await validateBranchSelection(req.body.branch, { allowAll: true, required: true, defaultToPrimary: false });
      if (!branchRes.ok) {
        return res.status(400).json({ success: false, message: branchRes.message });
      }
      if (!canUserWriteBranch(req.user, branchRes.branch)) {
        return denyBranchAccess(res, req, branchRes.branch, 'stock inward');
      }
      req.body.branch = branchRes.branch;
    }
    const allowed = ['supplier', 'supplierInvoice', 'date', 'category', 'categoryId', 'branch', 'items', 'payments', 'status', 'notes', 'attachments'];
    for (const field of allowed) {
      if (req.body?.[field] !== undefined) inward[field] = req.body[field];
    }
    if (req.body?.categoryId !== undefined || req.body?.category !== undefined) {
      const catDoc = await resolveCategoryRef(ExpenseCategory, {
        categoryId: req.body?.categoryId,
        category: req.body?.category
      });
      if (catDoc) {
        inward.categoryId = catDoc._id;
        inward.category = catDoc.name;
      }
    }
    await inward.save();
    await syncStockJournal(inward);
    return res.status(200).json({
      success: true,
      message: `Stock inward ${inward.inwardNumber} updated successfully`,
      data: inward
    });
  } catch (error) {
    return next(error);
  }
};

export const deleteStockInward = async (req, res, next) => {
  try {
    const inward = await StockInward.findById(req.params.id);
    if (!inward) {
      return res.status(404).json({ success: false, message: 'Stock inward not found' });
    }
    if (!canUserAccessBranch(req.user, inward.branch)) {
      return denyBranchAccess(res, req, inward.branch, 'stock inward');
    }
    await removeJournalForSource('StockInward', inward._id.toString());
    await StockInward.findByIdAndDelete(inward._id);
    return res.status(200).json({
      success: true,
      message: `Stock inward ${inward.inwardNumber} deleted successfully`,
      data: { id: inward._id }
    });
  } catch (error) {
    return next(error);
  }
};
