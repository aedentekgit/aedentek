import Expense from '../../models/accounts/Expense.js';
import StockInward from '../../models/accounts/StockInward.js';
import SalesInvoice from '../../models/accounts/SalesInvoice.js';
import { round2 } from '../../utils/accountsEngine.js';
import { branchScopeMongoFilter, canUserAccessBranch } from '../../utils/branchHelper.js';

const escapeRx = (v) => new RegExp(String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');

const resolveExpensePartyLabel = (e) => {
  if (e.expenseType === 'Client') return e.clientName || '';
  if (e.expenseType === 'Employee') {
    if (!e.staffName) return '';
    return e.staffRole ? `${e.staffName} (${e.staffRole})` : e.staffName;
  }
  return '';
};

const fromExpense = (e) => ({
  _id: e._id.toString(),
  kind: 'Expense',
  expenseType: ['Normal', 'Client', 'Employee'].includes(e.expenseType) ? e.expenseType : 'Normal',
  reference: e.name,
  party: resolveExpensePartyLabel(e),
  date: e.date,
  category: e.category,
  branch: e.branch,
  paymentMode: e.paymentMode || '',
  amount: round2(e.amount),
  paidAmount: round2(e.amount),
  balanceDue: 0,
  status: 'Paid',
  color: String(e.color || '').trim(),
  notes: e.notes || '',
  raw: e.toObject()
});

const fromInward = (i) => {
  const modes = Array.from(new Set((i.payments || []).filter((p) => Number(p.amount) > 0).map((p) => p.mode).filter(Boolean)));
  return {
    _id: i._id.toString(),
    kind: 'Inward',
    reference: i.inwardNumber,
    party: i.supplier,
    date: i.date,
    category: i.category,
    branch: i.branch,
    paymentMode: modes.length > 1 ? 'Split' : modes[0] || '',
    amount: round2(i.totalAmount),
    paidAmount: round2(i.paidAmount),
    balanceDue: round2(i.balanceDue),
    status: i.status,
    color: String(i.color || '').trim(),
    notes: i.notes || '',
    items: (i.items || []).length,
    raw: i.toObject()
  };
};

const fromSalesInvoice = (s) => {
  const sType = ['Normal', 'Client', 'Employee'].includes(s.inwardType) ? s.inwardType : 'Normal';
  const party = sType === 'Client'
    ? (s.clientName || s.customer || '')
    : sType === 'Employee'
    ? (s.staffRole ? `${s.staffName || s.customer || ''} (${s.staffRole})` : (s.staffName || s.customer || ''))
    : (s.customer || '');
  return {
    _id: s._id.toString(),
    kind: 'Inward',
    source: 'SalesInvoice',
    inwardType: sType,
    reference: s.invoiceNumber,
    party,
    purpose: s.purpose || '',
    date: s.invoiceDate,
    category: s.category || 'Cash Inward',
    branch: s.branch,
    paymentMode: s.paymentMode || 'Cash',
    amount: round2(s.grandTotal),
    paidAmount: round2(s.paidAmount),
    balanceDue: round2(s.outstandingAmount),
    status: s.status,
    color: String(s.color || '').trim(),
    notes: s.notes || '',
    items: (s.items || []).length,
    raw: s.toObject()
  };
};

/**
 * GET /api/accounts/inward-expenses?type=&category=&branch=&q=&from=&to=&includeSales=1
 * One chronological list of inward (stock inward and optionally sales/cash inward) and operating expenses.
 * Create / edit / delete keep using /expenses, /stock-inward and /sales.
 */
export const getInwardExpenses = async (req, res, next) => {
  try {
    const { type, category, branch, q, from, to, includeSales } = req.query;
    const brCheck = branchScopeMongoFilter(req.user, branch);
    if (brCheck.unauthorized) {
      return res.status(200).json({
        success: true,
        message: 'Inward and expense records retrieved successfully',
        data: [],
        kpis: { totalRecords: 0, expenseCount: 0, inwardCount: 0, totalExpenses: 0, totalInward: 0, totalSpend: 0, remaining: 0, payable: 0 }
      });
    }
    const [expenses, inwards, sales] = await Promise.all([
      Expense.find(brCheck.filter ? { branch: brCheck.filter } : {}),
      StockInward.find(brCheck.filter ? { branch: brCheck.filter } : {}),
      includeSales === '1'
        ? SalesInvoice.find(brCheck.filter ? { branch: brCheck.filter } : {})
        : Promise.resolve([])
    ]);

    let rows = [
      ...expenses.map(fromExpense),
      ...inwards.map(fromInward),
      ...sales.map(fromSalesInvoice)
    ].filter((r) => canUserAccessBranch(req.user, r.branch));
    if (type === 'Inward' || type === 'Expense') rows = rows.filter((r) => r.kind === type);
    if (category && category !== 'All') rows = rows.filter((r) => r.category === category);
    if (from) rows = rows.filter((r) => String(r.date || '') >= from);
    if (to) rows = rows.filter((r) => String(r.date || '') <= to);
    if (q && q.trim()) {
      const rx = escapeRx(q.trim());
      rows = rows.filter((r) => [r.reference, r.party, r.purpose, r.category, r.branch, r.notes].some((v) => rx.test(String(v || ''))));
    }
    rows.sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.reference).localeCompare(String(b.reference)));

    // KPIs describe the filtered view; cancelled inwards are ignored.
    const live = rows.filter((r) => r.status !== 'Cancelled');
    const sum = (list, key) => round2(list.reduce((s, r) => s + (Number(r[key]) || 0), 0));
    const exp = live.filter((r) => r.kind === 'Expense');
    const inw = live.filter((r) => r.kind === 'Inward');

    return res.status(200).json({
      success: true,
      message: 'Inward and expense records retrieved successfully',
      data: rows,
      kpis: {
        totalRecords: rows.length,
        expenseCount: exp.length,
        inwardCount: inw.length,
        totalExpenses: sum(exp, 'amount'),
        totalInward: sum(inw, 'amount'),
        totalSpend: round2(sum(exp, 'amount') + sum(inw, 'amount')),
        remaining: round2(sum(inw, 'amount') - sum(exp, 'amount')),
        payable: sum(inw, 'balanceDue')
      }
    });
  } catch (error) {
    return next(error);
  }
};
