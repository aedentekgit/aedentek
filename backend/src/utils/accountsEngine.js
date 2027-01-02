/**
 * ACCOUNTS ENGINE
 * ------------------------------------------------------------------
 * The double-entry accounting core. Every business module posts balanced
 * journal lines through postJournal(); the four financial statements are
 * pure aggregations over the resulting General Ledger.
 *
 *   postJournal()  → GeneralLedger → Trial Balance / P&L / Balance Sheet / GL Book
 */
import JournalEntry from '../models/accounts/JournalEntry.js';
import SalesInvoice from '../models/accounts/SalesInvoice.js';
import Expense from '../models/accounts/Expense.js';
import CreditNote from '../models/accounts/CreditNote.js';
import StockInward from '../models/accounts/StockInward.js';
import Client from '../models/Client.js';
import Staff from '../models/Staff.js';
import { branchScopeMongoFilter, canUserAccessBranch, matchesBranch } from './branchHelper.js';

// ---------------------------------------------------------------------
// Chart of Accounts
// ---------------------------------------------------------------------
export const CHART_OF_ACCOUNTS = [
  { code: '1000', name: 'Cash & Bank Master', type: 'Asset', normalBalance: 'Debit', group: 'Liquid Assets' },
  { code: '1010', name: 'Cash on Hand / Petty Cash', type: 'Asset', normalBalance: 'Debit', group: 'Liquid Assets' },
  { code: '1020', name: 'Commercial Bank Accounts', type: 'Asset', normalBalance: 'Debit', group: 'Liquid Assets' },
  { code: '1100', name: 'Accounts Receivable', type: 'Asset', normalBalance: 'Debit', group: 'Receivables' },
  { code: '1300', name: 'Merchandise & Supplements Inventory', type: 'Asset', normalBalance: 'Debit', group: 'Inventory' },
  { code: '1500', name: 'Gym Equipment & Fixed Assets', type: 'Asset', normalBalance: 'Debit', group: 'Fixed Assets' },
  { code: '1600', name: 'Accumulated Depreciation', type: 'Asset', normalBalance: 'Credit', group: 'Fixed Assets' },
  { code: '2000', name: 'Accounts Payable (Vendors)', type: 'Liability', normalBalance: 'Credit', group: 'Payables' },
  { code: '2100', name: 'Unearned Membership Revenue', type: 'Liability', normalBalance: 'Credit', group: 'Liabilities' },
  { code: '2200', name: 'Sales Tax / GST Payable', type: 'Liability', normalBalance: 'Credit', group: 'Liabilities' },
  { code: '3000', name: "Owner's Equity & Retained Earnings", type: 'Equity', normalBalance: 'Credit', group: 'Equity' },
  { code: '4000', name: 'Sales Revenue (Retail POS)', type: 'Revenue', normalBalance: 'Credit', group: 'Revenue' },
  { code: '4050', name: 'Cost of Goods Sold', type: 'COGS', normalBalance: 'Debit', group: 'Cost of Sales' },
  { code: '4100', name: 'Membership Plan Revenue', type: 'Revenue', normalBalance: 'Credit', group: 'Revenue' },
  { code: '4200', name: 'Personal Training Revenue', type: 'Revenue', normalBalance: 'Credit', group: 'Revenue' },
  { code: '4900', name: 'Sales Returns & Credit Notes', type: 'Contra Revenue', normalBalance: 'Debit', group: 'Contra Revenue' },
  { code: '5000', name: 'Operating Expenses (OPEX)', type: 'Expense', normalBalance: 'Debit', group: 'Expenses' },
  { code: '5100', name: 'Rent Expense', type: 'Expense', normalBalance: 'Debit', group: 'Expenses' },
  { code: '5200', name: 'Electricity & Utilities', type: 'Expense', normalBalance: 'Debit', group: 'Expenses' },
  { code: '5300', name: 'Maintenance & Repairs', type: 'Expense', normalBalance: 'Debit', group: 'Expenses' },
  { code: '5400', name: 'Marketing & Advertising', type: 'Expense', normalBalance: 'Debit', group: 'Expenses' },
  { code: '5500', name: 'Staff Salaries & Payroll', type: 'Expense', normalBalance: 'Debit', group: 'Expenses' },
  { code: '5600', name: 'Depreciation Expense', type: 'Expense', normalBalance: 'Debit', group: 'Expenses' }
];

export const ACCOUNT_MAP = new Map(CHART_OF_ACCOUNTS.map((a) => [a.code, a]));

/** Resolves either a standard Chart-of-Accounts entry or any dynamic numeric code (e.g. 51xx expense sub-codes). */
export const resolveEngineAccount = (code) => {
  const clean = String(code || '').trim();
  const known = ACCOUNT_MAP.get(clean);
  if (known) return known;
  if (/^5\d{3}$/.test(clean)) return { code: clean, name: `Operating Expenses (${clean})`, type: 'Expense', normalBalance: 'Debit', group: 'Expenses' };
  if (/^49\d{2}$/.test(clean)) return { code: clean, name: `Sales Returns (${clean})`, type: 'Contra Revenue', normalBalance: 'Debit', group: 'Contra Revenue' };
  if (/^4\d{3}$/.test(clean)) return { code: clean, name: `Revenue (${clean})`, type: 'Revenue', normalBalance: 'Credit', group: 'Revenue' };
  if (/^2\d{3}$/.test(clean)) return { code: clean, name: `Liabilities (${clean})`, type: 'Liability', normalBalance: 'Credit', group: 'Liabilities' };
  if (/^3\d{3}$/.test(clean)) return { code: clean, name: `Equity (${clean})`, type: 'Equity', normalBalance: 'Credit', group: 'Equity' };
  if (/^1\d{3}$/.test(clean)) return { code: clean, name: `Assets (${clean})`, type: 'Asset', normalBalance: 'Debit', group: 'Assets' };
  return null;
};

/** Cash-side account for a payment mode. */
export const CASH_ACCOUNT_FOR_MODE = {
  Cash: '1010',
  'Petty Cash': '1010',
  Card: '1020',
  'Credit Card': '1020',
  'Bank Transfer': '1020',
  UPI: '1020',
  Cheque: '1020'
};

export const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
export const isCashMode = (mode) => ['Cash', 'Petty Cash'].includes(mode);

// ---------------------------------------------------------------------
// Entry numbering
// ---------------------------------------------------------------------
/**
 * Next sequential document number for a prefix, e.g. 'INV' -> 'INV-000007'.
 */
export const nextEntryNumber = async (Model, prefix, field = 'entryNumber') => {
  const pattern = new RegExp(`^${prefix}-(\\d+)$`);
  const latest = await Model.find({ [field]: pattern }).sort({ [field]: -1 }).limit(1);
  const last = latest[0]?.[field] || `${prefix}-000000`;
  const seq = Number(String(last).slice(prefix.length + 1)) + 1;
  return `${prefix}-${String(seq).padStart(6, '0')}`;
};

// ---------------------------------------------------------------------
// Journal posting
// ---------------------------------------------------------------------
/**
 * Post a balanced journal entry to the General Ledger.
 *
 * @param {object} p
 * @param {string} p.date           YYYY-MM-DD
 * @param {string} p.description    Narration
 * @param {string} p.sourceModule   Sales | Expenses | StockInward | CreditNote | Assets | AdjustmentEntry | Banking | Payroll
 * @param {string} p.sourceId       Document id
 * @param {string} p.reference      Human-readable document reference
 * @param {string} p.branch
 * @param {Array}  p.lines          [{ accountCode, debit, credit }]
 * @returns {Promise<import('mongoose').Document>}
 */
export const postJournal = async ({
  date, description, sourceModule = 'Manual', sourceId = '', reference = '', branch = 'All Branches', lines = []
}) => {
  const cleaned = lines
    .map((l) => {
      const code = String(l.accountCode || '').trim();
      const resolvedName = resolveEngineAccount(code)?.name || l.accountName || code;
      return {
        accountCode: code,
        accountName: ACCOUNT_MAP.get(code)?.name || l.accountName || resolvedName,
        debit: round2(l.debit),
        credit: round2(l.credit)
      };
    })
    .filter((l) => l.accountCode && (l.debit > 0 || l.credit > 0));

  if (!cleaned.length) {
    const err = new Error('A journal entry needs at least one line with a non-zero amount');
    err.statusCode = 400;
    throw err;
  }

  const totalDebit = round2(cleaned.reduce((s, l) => s + l.debit, 0));
  const totalCredit = round2(cleaned.reduce((s, l) => s + l.credit, 0));

  // The fundamental accounting rule.
  if (Math.abs(totalDebit - totalCredit) >= 0.01) {
    const err = new Error(
      `Unbalanced entry rejected! Total Debit (${totalDebit}) must equal Total Credit (${totalCredit}).`
    );
    err.statusCode = 400;
    throw err;
  }

  const entryNumber = await nextEntryNumber(JournalEntry, 'GL');
  return JournalEntry.create({
    entryNumber,
    date,
    description,
    sourceModule,
    sourceId: sourceId ? String(sourceId) : '',
    reference,
    branch,
    lines: cleaned,
    totalDebit,
    totalCredit,
    balanced: true,
    postedAt: new Date().toISOString()
  });
};

/**
 * Reverse an existing GL entry by writing an offsetting contra entry.
 * The original entry is never altered — only linked.
 */
export const reverseJournalEntry = async (entry, { reason = 'Reversal', branch, date } = {}) => {
  const contra = await postJournal({
    date: date || new Date().toISOString().slice(0, 10),
    description: `Reversal of ${entry.entryNumber} — ${reason}`,
    sourceModule: entry.sourceModule,
    // The contra entry carries its own source id so it is never mistaken for
    // the source document's own entry (which would make a later replace or
    // delete reverse the reversal).
    sourceId: entry.sourceId ? `${entry.sourceId}#rev` : '',
    reference: entry.reference,
    branch: branch || entry.branch,
    lines: entry.lines.map((l) => ({
      accountCode: l.accountCode,
      accountName: l.accountName,
      debit: l.credit,
      credit: l.debit
    }))
  });
  entry.reversedBy = contra.entryNumber;
  await entry.save();
  return contra;
};

/**
 * Replace the GL entry for a given source document: reverse the previous one
 * (if any) and post a fresh one. Used on every update so the ledger never
 * double-counts.
 */
export const replaceJournalForSource = async (sourceModule, sourceId, payload) => {
  const existing = await JournalEntry.find({ sourceModule, sourceId });
  for (const entry of existing) {
    if (!entry.reversedBy) await reverseJournalEntry(entry, { reason: 'Document updated' });
  }
  return postJournal(payload);
};

/** Remove the GL entries belonging to a document (used when the document is deleted). */
export const removeJournalForSource = async (sourceModule, sourceId, { sourceIdPrefix = false } = {}) => {
  const query = sourceIdPrefix
    ? { sourceModule, sourceId: new RegExp(`^${String(sourceId).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) }
    : { sourceModule, sourceId };
  const entries = await JournalEntry.find(query);
  for (const entry of entries) {
    if (!entry.reversedBy) await reverseJournalEntry(entry, { reason: 'Document deleted' });
  }
  return entries.length;
};

const HEX24_RX = /^[0-9a-fA-F]{24}$/;

/**
 * Resolves a master category document (ExpenseCategory / AssetCategory) by canonical
 * categoryId (_id) first, falling back to an ObjectId string inside category or exact name.
 */
export const resolveCategoryRef = async (CatModel, { categoryId, category } = {}) => {
  const rawId = String(categoryId || '').trim();
  const rawName = String(category || '').trim();
  if (rawId && HEX24_RX.test(rawId)) {
    const byId = await CatModel.findById(rawId).lean();
    if (byId) return byId;
  }
  if (rawName && HEX24_RX.test(rawName)) {
    const byCatId = await CatModel.findById(rawName).lean();
    if (byCatId) return byCatId;
  }
  if (rawName) {
    const escaped = rawName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const byName = await CatModel.findOne({ name: new RegExp(`^${escaped}$`, 'i') }).lean();
    if (byName) return byName;
  }
  return null;
};

export const VALID_ENTRY_TYPES = ['Normal', 'Client', 'Employee'];
export const normalizeEntryType = (val) => {
  const clean = String(val || '').trim();
  if (!clean) return 'Normal';
  const low = clean.toLowerCase();
  if (low === 'normal') return 'Normal';
  if (low === 'client') return 'Client';
  if (low === 'employee') return 'Employee';
  return clean;
};
export const formatStaffDisplayName = (s) =>
  String(s?.name || [s?.firstName, s?.middleName, s?.lastName].filter(Boolean).join(' ') || '').trim();

/** Resolves Normal / Client / Employee counterparty metadata and clears unrelated party fields. */
export const resolveCounterparty = async ({ entryType, entryLabel = 'entry', clientId, clientName, staffId, staffName, staffRole } = {}) => {
  const empty = { clientId: '', clientName: '', staffId: '', staffName: '', staffRole: '' };
  if (entryType === 'Client') {
    const rawCid = String(clientId || '').trim();
    const rawCname = String(clientName || '').trim();
    if (!rawCid && !rawCname) {
      return { error: `Please select a client for a client ${entryLabel}` };
    }
    if (rawCid) {
      const isObjId = HEX24_RX.test(rawCid);
      const clientDoc = await Client.findOne(isObjId ? { $or: [{ clientId: rawCid }, { _id: rawCid }] } : { clientId: rawCid });
      if (!clientDoc && !rawCname) {
        return { error: 'Selected client was not found' };
      }
      return {
        ...empty,
        clientId: clientDoc ? (clientDoc.clientId || clientDoc._id.toString()) : rawCid,
        clientName: clientDoc ? (clientDoc.company || clientDoc.name || rawCname) : rawCname
      };
    }
    return { ...empty, clientName: rawCname };
  }
  if (entryType === 'Employee') {
    const rawSid = String(staffId || '').trim();
    const rawSname = String(staffName || '').trim();
    const rawSrole = String(staffRole || '').trim();
    if (!rawSid && !rawSname) {
      return { error: `Please select an employee for an employee ${entryLabel}` };
    }
    if (rawSid) {
      const isObjId = HEX24_RX.test(rawSid);
      const staffDoc = await Staff.findOne(
        isObjId
          ? { $or: [{ _id: rawSid }, { staffCode: rawSid }, { employeeCode: rawSid }] }
          : { $or: [{ staffCode: rawSid }, { employeeCode: rawSid }] }
      );
      if (!staffDoc && !rawSname) {
        return { error: 'Selected employee was not found' };
      }
      return {
        ...empty,
        staffId: staffDoc ? staffDoc._id.toString() : rawSid,
        staffName: staffDoc ? (formatStaffDisplayName(staffDoc) || rawSname) : rawSname,
        staffRole: staffDoc ? String(staffDoc.role || rawSrole || '').trim() : rawSrole
      };
    }
    return { ...empty, staffName: rawSname, staffRole: rawSrole };
  }
  return empty;
};

/**
 * Builds a MongoDB category query filter supporting both categoryId (_id) and display name.
 */
export const buildCategoryQueryFilter = ({ categoryId, category } = {}) => {
  const rawId = String(categoryId || '').trim();
  const rawCat = String(category || '').trim();
  if (rawId && HEX24_RX.test(rawId)) {
    return rawCat && rawCat !== 'All' && !HEX24_RX.test(rawCat)
      ? { $or: [{ categoryId: rawId }, { category: rawCat }] }
      : { categoryId: rawId };
  }
  if (rawCat && rawCat !== 'All') {
    return HEX24_RX.test(rawCat) ? { categoryId: rawCat } : { category: rawCat };
  }
  return null;
};

// ---------------------------------------------------------------------
// Depreciation engine
// ---------------------------------------------------------------------
/**
 * Annual depreciation for an asset.
 *  Straight Line      : (purchaseCost − salvageValue) / usefulLifeYears
 *  Reducing Balance  : currentValue × (depreciationRate / 100)
 */
export const annualDepreciation = (asset) => {
  const cost = Number(asset?.purchaseCost) || 0;
  const salvage = Number(asset?.salvageValue) || 0;
  const life = Number(asset?.usefulLifeYears) || 0;
  const rate = Number(asset?.depreciationRate) || 0;

  if (asset?.depreciationMethod === 'Reducing Balance') {
    return round2((Number(asset?.currentValue) || 0) * (rate / 100));
  }
  if (life <= 0) return 0;
  return round2(Math.max(0, (cost - salvage) / life));
};

/** Book value never falls below the salvage value. */
export const bookValue = (asset) => {
  const cost = Number(asset?.purchaseCost) || 0;
  const salvage = Number(asset?.salvageValue) || 0;
  const accumulated = Number(asset?.accumulatedDepreciation) || 0;
  return round2(Math.max(salvage, cost - accumulated));
};

// ---------------------------------------------------------------------
// Ledger aggregation helpers
// ---------------------------------------------------------------------
/**
 * Sum every journal line by account code.
 * @returns {Map<string, {debit:number, credit:number}>}
 */
export const aggregateByAccount = (entries) => {
  const map = new Map();
  for (const entry of entries) {
    for (const line of entry.lines || []) {
      const key = line.accountCode;
      if (!map.has(key)) map.set(key, { debit: 0, credit: 0 });
      const bucket = map.get(key);
      bucket.debit = round2(bucket.debit + (Number(line.debit) || 0));
      bucket.credit = round2(bucket.credit + (Number(line.credit) || 0));
    }
  }
  return map;
};

/** Net (debit − credit) balance for one account code. */
export const netBalance = (map, code) => {
  const bucket = map.get(code);
  if (!bucket) return 0;
  return round2(bucket.debit - bucket.credit);
};

/**
 * Balance signed by the account's normal balance, so a liability reads as a
 * positive number when it has a credit balance.
 */
export const signedBalance = (map, code) => {
  const bucket = map.get(code) || { debit: 0, credit: 0 };
  const normal = ACCOUNT_MAP.get(code)?.normalBalance || 'Debit';
  return normal === 'Credit'
    ? round2(bucket.credit - bucket.debit)
    : round2(bucket.debit - bucket.credit);
};

const inRange = (date, from, to) => {
  if (from && date < from) return false;
  if (to && date > to) return false;
  return true;
};

const branchFilter = (branch) => (entry) => matchesBranch(entry.branch, branch);

/**
 * Load the ledger for a date/branch window.
 */
export const loadLedger = async ({ from, to, branch, user } = {}) => {
  const query = {};
  if (from || to) {
    query.date = {};
    if (from) query.date.$gte = from;
    if (to) query.date.$lte = to;
  }
  const brCheck = branchScopeMongoFilter(user, branch, { includeAllBranchesDocs: true });
  if (brCheck.unauthorized) return [];
  if (brCheck.filter) query.branch = brCheck.filter;
  const entries = await JournalEntry.find(query).sort({ date: 1, entryNumber: 1 }).lean();
  return user ? entries.filter((e) => canUserAccessBranch(user, e.branch)) : (branch && branch !== 'All Branches' ? entries.filter(branchFilter(branch)) : entries);
};

// ---------------------------------------------------------------------
// 1. Trial Balance
// ---------------------------------------------------------------------
export const buildTrialBalance = (entries) => {
  const map = aggregateByAccount(entries);
  const seen = new Set();
  const accounts = [...CHART_OF_ACCOUNTS];
  for (const code of map.keys()) {
    if (!ACCOUNT_MAP.has(code) && !seen.has(code)) {
      seen.add(code);
      accounts.push(resolveEngineAccount(code) || { code, name: `Account (${code})`, type: 'Expense', normalBalance: 'Debit' });
    }
  }
  const rows = accounts
    .filter((account) => {
      if (ACCOUNT_MAP.has(account.code)) return true;
      const b = map.get(account.code) || { debit: 0, credit: 0 };
      return Math.abs(round2(b.debit - b.credit)) > 0;
    })
    .map((account) => {
      const bucket = map.get(account.code) || { debit: 0, credit: 0 };
      const net = round2(bucket.debit - bucket.credit);
      const debit = net >= 0 ? net : 0;
      const credit = net < 0 ? round2(-net) : 0;
      return {
        code: account.code,
        name: account.name,
        type: account.type,
        debit,
        credit,
        balance: net
      };
    });
  const totalDebit = round2(rows.reduce((s, r) => s + r.debit, 0));
  const totalCredit = round2(rows.reduce((s, r) => s + r.credit, 0));
  return {
    rows,
    totals: {
      debit: totalDebit,
      credit: totalCredit,
      balanced: Math.abs(totalDebit - totalCredit) < 0.01
    }
  };
};

// ---------------------------------------------------------------------
// 2. Profit & Loss
// ---------------------------------------------------------------------
/**
 * @param {Array} entries     Ledger for the period
 * @param {number} cogsFallback  Cost of goods sold used only when nothing has
 *                               been posted to the 4050 account yet.
 */
export const buildProfitAndLoss = (entries, { cogs: cogsFallback = 0 } = {}) => {
  const map = aggregateByAccount(entries);
  const creditOf = (code) => {
    const b = map.get(code) || { debit: 0, credit: 0 };
    return round2(b.credit - b.debit);
  };
  const debitOf = (code) => {
    const b = map.get(code) || { debit: 0, credit: 0 };
    return round2(b.debit - b.credit);
  };

  const membership = creditOf('4100');
  const pt = creditOf('4200');
  const pos = creditOf('4000');
  const returns = debitOf('4900');
  const grossRevenue = round2(membership + pt + pos);
  const netRevenue = round2(grossRevenue - returns);

  // Cost of goods sold comes off the ledger (posted when stock is sold) so the
  // income statement and the balance sheet always agree.
  const postedCogs = debitOf('4050');
  const cogs = postedCogs !== 0 ? postedCogs : round2(cogsFallback);

  // Every expense account counts (including generic 5000, custom 5xxx codes,
  // and net-credit reversal balances) so P&L net profit and the Balance Sheet always agree.
  const knownExpenseCodes = new Set(CHART_OF_ACCOUNTS.filter((a) => a.type === 'Expense').map((a) => a.code));
  const extraExpenseAccounts = [];
  for (const code of map.keys()) {
    if (!knownExpenseCodes.has(code) && !ACCOUNT_MAP.has(code)) {
      const resolved = resolveEngineAccount(code);
      if (resolved?.type === 'Expense') extraExpenseAccounts.push(resolved);
    }
  }
  const opexRows = [...CHART_OF_ACCOUNTS.filter((a) => a.type === 'Expense'), ...extraExpenseAccounts]
    .map((a) => ({ code: a.code, name: a.name, amount: debitOf(a.code) }))
    .filter((r) => r.amount !== 0);
  const opexTotal = round2(opexRows.reduce((s, r) => s + r.amount, 0));

  const grossProfit = round2(netRevenue - cogs);
  const netProfit = round2(grossProfit - opexTotal);

  return {
    revenue: { membership, personalTraining: pt, pos, gross: grossRevenue, returns, net: netRevenue },
    cogs: round2(cogs),
    grossProfit,
    opex: { total: opexTotal, byCategory: opexRows },
    netProfit
  };
};

/** Computes Cost of Goods Sold from stock-backed sales invoice lines. */
export const computeCogsFromInvoices = async (invoices) => {
  const hasStockLine = (invoices || []).some((inv) => (inv.items || []).some((it) => Boolean(it.stockRef)));
  if (!hasStockLine) return 0;
  const inwards = await StockInward.find().select('items.sku items.unitCost').lean();
  const costBySku = new Map();
  for (const inward of inwards) {
    for (const item of inward.items || []) {
      if (item.sku) costBySku.set(item.sku, Number(item.unitCost) || 0);
    }
  }
  let cogs = 0;
  for (const invoice of invoices) {
    for (const item of invoice.items || []) {
      if (!item.stockRef) continue;
      const unitCost = costBySku.get(item.stockRef);
      if (unitCost === undefined) continue;
      cogs += unitCost * (Number(item.quantity) || 0);
    }
  }
  return round2(cogs);
};

/** Builds branch- and date-scoped Profit & Loss details for Accounts and Workspace Dashboards. */
export const computeOverallProfitAndLoss = async ({ from = '', to = '', branch = '', user = null } = {}) => {
  const scopeCheck = branchScopeMongoFilter(user, branch, { includeAllBranchesDocs: true });
  if (scopeCheck.unauthorized) return null;
  const effFrom = String(from || '').trim();
  const effTo = String(to || '').trim();

  const match = {};
  if (effFrom || effTo) {
    match.date = {};
    if (effFrom) match.date.$gte = effFrom;
    if (effTo) match.date.$lte = effTo;
  }
  if (scopeCheck.filter) match.branch = scopeCheck.filter;

  const aggRows = await JournalEntry.aggregate([
    ...(Object.keys(match).length ? [{ $match: match }] : []),
    { $unwind: '$lines' },
    {
      $group: {
        _id: { code: '$lines.accountCode', branch: '$branch' },
        debit: { $sum: '$lines.debit' },
        credit: { $sum: '$lines.credit' }
      }
    }
  ]);

  const scopedLines = [];
  let posted4050 = 0;
  for (const row of aggRows) {
    const bName = row?._id?.branch || '';
    if (!matchesBranch(bName, branch)) continue;
    if (user && !canUserAccessBranch(user, bName)) continue;
    const code = row?._id?.code;
    const debit = round2(row.debit);
    const credit = round2(row.credit);
    if (code === '4050') posted4050 = round2(posted4050 + debit - credit);
    scopedLines.push({ accountCode: code, debit, credit });
  }

  let cogs = 0;
  if (posted4050 === 0) {
    const invFilter = scopeCheck.filter ? { branch: scopeCheck.filter } : {};
    if (effFrom || effTo) {
      invFilter.invoiceDate = {};
      if (effFrom) invFilter.invoiceDate.$gte = effFrom;
      if (effTo) invFilter.invoiceDate.$lte = effTo;
    }
    const invoices = await SalesInvoice.find(invFilter)
      .select('branch invoiceDate items.stockRef items.quantity')
      .lean();
    const scopedInvoices = invoices.filter(
      (i) =>
        matchesBranch(i.branch, branch) &&
        (!user || canUserAccessBranch(user, i.branch)) &&
        (!effFrom || String(i.invoiceDate || '') >= effFrom) &&
        (!effTo || String(i.invoiceDate || '') <= effTo)
    );
    cogs = await computeCogsFromInvoices(scopedInvoices);
  }

  return buildProfitAndLoss([{ lines: scopedLines }], { cogs });
};

const groupBreakdown = (items, keyFn, amountFn, totalAmount) => {
  const buckets = new Map();
  for (const item of items) {
    const key = keyFn(item);
    const amt = round2(amountFn(item));
    const cur = buckets.get(key) || { name: key, count: 0, amount: 0 };
    cur.count += 1;
    cur.amount = round2(cur.amount + amt);
    buckets.set(key, cur);
  }
  return Array.from(buckets.values())
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name))
    .map((r) => ({
      ...r,
      sharePct: totalAmount > 0 ? round2((r.amount / totalAmount) * 100) : 0
    }));
};

/**
 * Full Profit & Loss analytics for /accounts/reports/profit-loss:
 * preserves the exact double-entry Ledger P&L contract while adding margin ratios,
 * category/type breakdowns, and chronological monthly P&L rows.
 */
export const computeDetailedProfitAndLoss = async ({ from = '', to = '', branch = '', user = null } = {}) => {
  const basePnl = await computeOverallProfitAndLoss({ from, to, branch, user });
  if (!basePnl) return null;

  const scopeCheck = branchScopeMongoFilter(user, branch, { includeAllBranchesDocs: true });
  const effFrom = String(from || '').trim();
  const effTo = String(to || '').trim();
  const inBranchScope = (doc) =>
    matchesBranch(doc?.branch, branch) && (!user || canUserAccessBranch(user, doc?.branch));
  const inDateRange = (val) => {
    const d = String(val || '').slice(0, 10);
    if (!effFrom && !effTo) return true;
    if (!d) return false;
    return (!effFrom || d >= effFrom) && (!effTo || d <= effTo);
  };

  const jeMatch = {};
  if (effFrom || effTo) {
    jeMatch.date = {};
    if (effFrom) jeMatch.date.$gte = effFrom;
    if (effTo) jeMatch.date.$lte = effTo;
  }
  if (scopeCheck.filter) jeMatch.branch = scopeCheck.filter;

  const invMatch = scopeCheck.filter ? { branch: scopeCheck.filter } : {};
  const expMatch = scopeCheck.filter ? { branch: scopeCheck.filter } : {};
  const cnMatch = scopeCheck.filter ? { branch: scopeCheck.filter } : {};

  const [journalDocs, invoiceDocs, expenseDocs, creditDocs] = await Promise.all([
    JournalEntry.find(jeMatch).select('date branch lines').lean(),
    SalesInvoice.find(invMatch).select('invoiceDate category inwardType grandTotal paidAmount outstandingAmount branch status').lean(),
    Expense.find(expMatch).select('date category expenseType amount branch').lean(),
    CreditNote.find(cnMatch).select('creditDate date issueDate createdAt totalCredit branch status').lean()
  ]);

  const invoices = invoiceDocs
    .filter((i) => i.status !== 'Cancelled' && i.status !== 'Draft')
    .filter(inBranchScope)
    .filter((i) => inDateRange(i.invoiceDate));
  const expenses = expenseDocs.filter(inBranchScope).filter((e) => inDateRange(e.date));
  const credits = creditDocs
    .filter((c) => c.status !== 'Cancelled' && c.status !== 'Draft')
    .filter(inBranchScope)
    .filter((c) => {
      const dt = c.creditDate || c.date || c.issueDate || (c.createdAt ? new Date(c.createdAt).toISOString().slice(0, 10) : '');
      return inDateRange(dt);
    });

  const inwardTotal = round2(invoices.reduce((s, i) => s + (Number(i.grandTotal) || 0), 0));
  const collectedTotal = round2(invoices.reduce((s, i) => s + (Number(i.paidAmount) || 0), 0));
  const outstandingTotal = round2(invoices.reduce((s, i) => s + (Number(i.outstandingAmount) || 0), 0));
  const creditsTotal = round2(credits.reduce((s, c) => s + (Number(c.totalCredit) || 0), 0));
  const netOperationalInward = round2(inwardTotal - creditsTotal);
  const expenseTotal = round2(expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0));
  const netOperationalProfit = round2(netOperationalInward - expenseTotal);

  // Build chronological monthly P&L merging Ledger accounts & Operational Inward/Expense
  const monthlyMap = new Map();
  const ensureMonth = (ym) => {
    const key = ym || 'Undated';
    if (!monthlyMap.has(key)) {
      monthlyMap.set(key, {
        month: key,
        ledgerRevenue: 0,
        ledgerReturns: 0,
        ledgerCogs: 0,
        ledgerExpenses: 0,
        inward: 0,
        credits: 0,
        expenses: 0,
        inwardCount: 0,
        expenseCount: 0
      });
    }
    return monthlyMap.get(key);
  };

  for (const je of journalDocs) {
    if (!inBranchScope(je) || !inDateRange(je.date)) continue;
    const ym = /^\d{4}-\d{2}/.test(String(je.date || '')) ? String(je.date).slice(0, 7) : 'Undated';
    const bucket = ensureMonth(ym);
    for (const l of je.lines || []) {
      const code = String(l.accountCode || '').trim();
      const acc = resolveEngineAccount(code);
      if (!acc) continue;
      const d = Number(l.debit) || 0;
      const c = Number(l.credit) || 0;
      if (acc.type === 'Revenue') bucket.ledgerRevenue = round2(bucket.ledgerRevenue + c - d);
      else if (acc.type === 'Contra Revenue') bucket.ledgerReturns = round2(bucket.ledgerReturns + d - c);
      else if (acc.type === 'COGS') bucket.ledgerCogs = round2(bucket.ledgerCogs + d - c);
      else if (acc.type === 'Expense') bucket.ledgerExpenses = round2(bucket.ledgerExpenses + d - c);
    }
  }
  for (const inv of invoices) {
    const ym = /^\d{4}-\d{2}/.test(String(inv.invoiceDate || '')) ? String(inv.invoiceDate).slice(0, 7) : 'Undated';
    const bucket = ensureMonth(ym);
    bucket.inward = round2(bucket.inward + (Number(inv.grandTotal) || 0));
    bucket.inwardCount += 1;
  }
  for (const cn of credits) {
    const dt = String(cn.creditDate || cn.date || cn.issueDate || (cn.createdAt ? new Date(cn.createdAt).toISOString().slice(0, 10) : ''));
    const ym = /^\d{4}-\d{2}/.test(dt) ? dt.slice(0, 7) : 'Undated';
    const bucket = ensureMonth(ym);
    bucket.credits = round2(bucket.credits + (Number(cn.totalCredit) || 0));
  }
  for (const exp of expenses) {
    const ym = /^\d{4}-\d{2}/.test(String(exp.date || '')) ? String(exp.date).slice(0, 7) : 'Undated';
    const bucket = ensureMonth(ym);
    bucket.expenses = round2(bucket.expenses + (Number(exp.amount) || 0));
    bucket.expenseCount += 1;
  }

  const monthly = Array.from(monthlyMap.values())
    .sort((a, b) => {
      if (a.month === 'Undated') return 1;
      if (b.month === 'Undated') return -1;
      return a.month.localeCompare(b.month);
    })
    .map((m) => {
      const ledgerNetRev = round2(m.ledgerRevenue - m.ledgerReturns);
      const ledgerNetProfit = round2(ledgerNetRev - m.ledgerCogs - m.ledgerExpenses);
      const opNetInward = round2(m.inward - m.credits);
      const operationalNet = round2(opNetInward - m.expenses);
      return {
        month: m.month,
        ledgerRevenue: ledgerNetRev,
        ledgerCogs: m.ledgerCogs,
        ledgerExpenses: m.ledgerExpenses,
        ledgerNetProfit,
        inward: m.inward,
        credits: m.credits,
        expenses: m.expenses,
        operationalNet,
        inwardCount: m.inwardCount,
        expenseCount: m.expenseCount,
        marginPct: ledgerNetRev > 0 ? round2((ledgerNetProfit / ledgerNetRev) * 100) : 0
      };
    });

  const netRev = basePnl.revenue?.net || 0;
  return {
    ...basePnl,
    ratios: {
      grossMarginPct: netRev > 0 ? round2((basePnl.grossProfit / netRev) * 100) : 0,
      netMarginPct: netRev > 0 ? round2((basePnl.netProfit / netRev) * 100) : 0,
      expenseRatioPct: netRev > 0 ? round2(((basePnl.opex?.total || 0) / netRev) * 100) : 0
    },
    operational: {
      inwardTotal,
      inwardCount: invoices.length,
      collectedTotal,
      outstandingTotal,
      creditsTotal,
      creditsCount: credits.length,
      netOperationalInward,
      expenseTotal,
      expenseCount: expenses.length,
      netOperationalProfit,
      operationalMarginPct: netOperationalInward > 0 ? round2((netOperationalProfit / netOperationalInward) * 100) : 0
    },
    revenueByCategory: groupBreakdown(
      invoices,
      (i) => String(i.category || 'Uncategorized').trim() || 'Uncategorized',
      (i) => i.grandTotal,
      inwardTotal
    ),
    revenueByType: groupBreakdown(
      invoices,
      (i) => normalizeEntryType(i.inwardType),
      (i) => i.grandTotal,
      inwardTotal
    ),
    expenseByCategory: groupBreakdown(
      expenses,
      (e) => String(e.category || 'Uncategorized').trim() || 'Uncategorized',
      (e) => e.amount,
      expenseTotal
    ),
    expenseByType: groupBreakdown(
      expenses,
      (e) => normalizeEntryType(e.expenseType),
      (e) => e.amount,
      expenseTotal
    ),
    monthly
  };
};

// ---------------------------------------------------------------------
// 3. Balance Sheet
// ---------------------------------------------------------------------
export const buildBalanceSheet = (entries, { periodProfit = 0 } = {}) => {
  const map = aggregateByAccount(entries);
  const bal = (code) => signedBalance(map, code);

  const cashOnHand = bal('1010');
  const bankBalance = bal('1020');
  const receivables = bal('1100');
  const inventory = bal('1300');
  const currentAssets = round2(cashOnHand + bankBalance + receivables + inventory);

  const fixedAssets = bal('1500');
  const accumulatedDepreciation = bal('1600');
  const netFixedAssets = round2(fixedAssets - accumulatedDepreciation);

  const totalAssets = round2(currentAssets + netFixedAssets);

  const payables = bal('2000');
  const unearned = bal('2100');
  const taxPayable = bal('2200');
  const totalLiabilities = round2(payables + unearned + taxPayable);

  const capital = bal('3000');
  const equityTotal = round2(capital + periodProfit);

  const totalLiabilitiesEquity = round2(totalLiabilities + equityTotal);

  return {
    assets: {
      current: {
        cashOnHand,
        bankBalance,
        receivables,
        inventory,
        total: currentAssets
      },
      fixed: { gross: fixedAssets, accumulatedDepreciation, net: netFixedAssets },
      total: totalAssets
    },
    liabilities: { payables, unearned, taxPayable, total: totalLiabilities },
    equity: { capital, currentPeriodProfit: round2(periodProfit), total: equityTotal },
    totals: {
      assets: totalAssets,
      liabilitiesEquity: totalLiabilitiesEquity,
      balanced: Math.abs(totalAssets - totalLiabilitiesEquity) < 0.01
    }
  };
};

// ---------------------------------------------------------------------
// 4. General Ledger Book
// ---------------------------------------------------------------------
export const buildGeneralLedgerBook = (entries, { account } = {}) => {
  const rows = [];
  for (const entry of entries) {
    for (const line of entry.lines || []) {
      if (account && line.accountCode !== account) continue;
      rows.push({
        date: entry.date,
        entryNumber: entry.entryNumber,
        accountCode: line.accountCode,
        accountName: line.accountName || resolveEngineAccount(line.accountCode)?.name || line.accountCode,
        sourceModule: entry.sourceModule,
        sourceId: entry.sourceId,
        reference: entry.reference,
        description: entry.description,
        debit: round2(line.debit),
        credit: round2(line.credit),
        branch: entry.branch
      });
    }
  }
  return {
    rows,
    totals: {
      debit: round2(rows.reduce((s, r) => s + r.debit, 0)),
      credit: round2(rows.reduce((s, r) => s + r.credit, 0))
    }
  };
};

// ---------------------------------------------------------------------
// 5. Calendar Month Buckets & Monthly trends (income vs expense)
// ---------------------------------------------------------------------
const MON_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const getBillingMonthCycleRange = (year, monthIndex) => {
  const s = new Date(Number(year), Number(monthIndex), 1);
  const e = new Date(Number(year), Number(monthIndex) + 1, 0);
  const pad = (n) => (n < 10 ? `0${n}` : String(n));
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return {
    startIso: ymd(s),
    endIso: ymd(e),
    year: s.getFullYear(),
    monthIndex: s.getMonth(),
    period: `${s.getFullYear()}-${pad(s.getMonth() + 1)}`,
    label: `${MON_NAMES[s.getMonth()]} ${s.getFullYear()}`,
    shortLabel: MON_NAMES[s.getMonth()]
  };
};

export const buildMonthlyTrends = (entries, { months = 6, anchorStartDate = null } = {}) => {
  if (anchorStartDate && /^\d{4}-\d{2}-\d{2}$/.test(String(anchorStartDate).trim())) {
    const [ay, am, ad] = String(anchorStartDate).slice(0, 10).split('-').map(Number);
    const anchorDate = new Date(ay, am - 1, ad);
    const anchorMonth = anchorDate.getMonth();
    const anchorYear = anchorDate.getFullYear();
    const cycBuckets = [];
    for (let offset = months - 1; offset >= 0; offset -= 1) {
      const cyc = getBillingMonthCycleRange(anchorYear, anchorMonth - offset);
      cycBuckets.push({ ...cyc, income: 0, expense: 0 });
    }
    for (const entry of entries) {
      const d = String(entry.date || '').slice(0, 10);
      if (!d) continue;
      const hit = cycBuckets.find((b) => d >= b.startIso && d <= b.endIso);
      if (!hit) continue;
      for (const line of entry.lines || []) {
        const account = resolveEngineAccount(line.accountCode);
        if (!account) continue;
        const amount = round2((Number(line.debit) || 0) - (Number(line.credit) || 0));
        if (account.type === 'Revenue') hit.income = round2(hit.income - amount);
        if (account.type === 'Expense') hit.expense = round2(hit.expense + amount);
      }
    }
    return cycBuckets.map(({ period, label, shortLabel, startIso, endIso, income, expense }) => ({
      period,
      label,
      shortLabel,
      startIso,
      endIso,
      income,
      expense
    }));
  }

  const buckets = new Map();
  for (const entry of entries) {
    const period = String(entry.date || '').slice(0, 7);
    if (!period) continue;
    if (!buckets.has(period)) buckets.set(period, { period, income: 0, expense: 0 });
    const bucket = buckets.get(period);
    for (const line of entry.lines || []) {
      const account = resolveEngineAccount(line.accountCode);
      if (!account) continue;
      const amount = round2((Number(line.debit) || 0) - (Number(line.credit) || 0));
      if (account.type === 'Revenue') bucket.income = round2(bucket.income - amount);
      if (account.type === 'Expense') bucket.expense = round2(bucket.expense + amount);
    }
  }
  return [...buckets.values()]
    .sort((a, b) => a.period.localeCompare(b.period))
    .slice(-months);
};
