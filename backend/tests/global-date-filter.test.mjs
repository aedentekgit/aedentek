import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { connectDB } from '../src/config/db.js';
import { authenticateUser, JWT_SECRET } from '../src/middleware/rbac.js';
import accountsRoutes from '../src/routes/accountsRoutes.js';
import invoiceRoutes from '../src/routes/invoiceRoutes.js';
import hrRoutes from '../src/routes/hrRoutes.js';
import workspaceRoutes from '../src/routes/workspaceRoutes.js';
import { getBillingMonthCycleRange, buildMonthlyTrends } from '../src/utils/accountsEngine.js';

import User from '../src/models/User.js';
import Branch from '../src/models/Branch.js';
import Expense from '../src/models/accounts/Expense.js';
import JournalEntry from '../src/models/accounts/JournalEntry.js';

const app = express();
app.use(express.json());
app.use('/api', authenticateUser);
app.use('/api/accounts', accountsRoutes);
app.use('/api/invoices', invoiceRoutes);
app.use('/api', hrRoutes);
app.use('/api', workspaceRoutes);

let server;
let baseUrl;
const cleanup = { expenseIds: [] };

async function req(method, urlPath, body = null, token = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

try {
  await connectDB();
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      baseUrl = `http://localhost:${server.address().port}`;
      resolve();
    });
  });

  const adm = await User.findOne({ role: 'Admin', active: { $ne: false } }).lean();
  assert.ok(adm, 'Active Admin login required');
  const admToken = jwt.sign(
    { id: String(adm._id), username: adm.username, role: adm.role, roleId: adm.roleId ? String(adm.roleId) : null, ak: adm.authKey },
    JWT_SECRET,
    { expiresIn: '2h' }
  );

  // ── TC-BE-01: Regular Calendar Month Math (1st to last day) ──
  const decCyc = getBillingMonthCycleRange(2026, 11);
  assert.equal(decCyc.startIso, '2026-12-01');
  assert.equal(decCyc.endIso, '2026-12-31');
  assert.equal(decCyc.label, 'Dec 2026');
  const novCyc = getBillingMonthCycleRange(2026, 10);
  assert.equal(novCyc.startIso, '2026-11-01');
  assert.equal(novCyc.endIso, '2026-11-30');
  assert.equal(novCyc.label, 'Nov 2026');
  console.log('PASS TC-BE-01: regular calendar month math verified');

  // ── TC-BE-02: buildMonthlyTrends anchors 6-month series on startIso using calendar month buckets ──
  const syntheticEntries = [
    { date: '2026-11-15', lines: [{ accountCode: '5000', debit: 1000, credit: 0 }] },
    { date: '2026-12-20', lines: [{ accountCode: '5000', debit: 2500, credit: 0 }] },
    { date: '2027-01-05', lines: [{ accountCode: '5000', debit: 999, credit: 0 }] } // Falls in Jan 2027, NOT Dec 2026
  ];
  const trends = buildMonthlyTrends(syntheticEntries, { months: 6, anchorStartDate: '2026-12-01' });
  assert.equal(trends.length, 6);
  assert.deepEqual(trends.map((t) => t.shortLabel), ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
  assert.equal(trends[4].expense, 1000, 'Nov bucket receives Nov 15 entry');
  assert.equal(trends[5].expense, 2500, 'Dec 2026 calendar month captures Dec 20 entry without Jan bleed');
  console.log('PASS TC-BE-02: 6-month calendar trend anchoring on startIso verified');

  // ── TC-BE-03: /api/accounts/dashboard scopes KPIs inside [startDate, endDate] while anchoring 6-month trends ──
  const defBr = (await Branch.findOne({ status: 'Active' }).lean())?.name || 'All Branches';
  const stamp = Date.now();
  const expInDec = await req('POST', '/api/accounts/expenses', {
    name: `GDF Dec ${stamp}`,
    purpose: `GDF Dec Cycle Check`,
    category: 'Rent',
    amount: 777,
    paymentMode: 'Cash',
    branch: defBr,
    date: '2026-12-20'
  }, admToken);
  assert.equal(expInDec.status, 201);
  cleanup.expenseIds.push(expInDec.data.data._id);

  const dashRes = await req('GET', '/api/accounts/dashboard?startDate=2026-12-09&endDate=2027-01-08', null, admToken);
  assert.equal(dashRes.status, 200);
  assert.ok(dashRes.data.data.kpis.totalExpenses >= 777, 'Accounts dashboard KPI captures Dec cycle spend');
  assert.equal(dashRes.data.data.trends.length, 6);
  assert.deepEqual(dashRes.data.data.trends.map((t) => t.shortLabel), ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
  console.log('PASS TC-BE-03: /api/accounts/dashboard filters KPIs & anchors 6-month trends');

  // ── TC-BE-04: Global startDate & endDate query parameters across CRM API endpoints ──
  const [expListRes, plRes, bsRes, invRes, attRes, lvRes, wsDashRes] = await Promise.all([
    req('GET', `/api/accounts/expenses?startDate=2026-12-09&endDate=2027-01-08&q=${stamp}`, null, admToken),
    req('GET', '/api/accounts/reports/profit-loss?startDate=2026-12-09&endDate=2027-01-08', null, admToken),
    req('GET', '/api/accounts/reports/balance-sheet?startDate=2026-12-09&endDate=2027-01-08', null, admToken),
    req('GET', '/api/invoices?startDate=2026-12-09&endDate=2027-01-08', null, admToken),
    req('GET', '/api/hr/staff-attendance?startDate=2026-12-09&endDate=2027-01-08', null, admToken),
    req('GET', '/api/hr/leave?startDate=2026-12-09&endDate=2027-01-08', null, admToken),
    req('GET', '/api/workspace/dashboard?startDate=2026-12-09&endDate=2027-01-08', null, admToken)
  ]);
  assert.equal(expListRes.status, 200);
  assert.ok((expListRes.data.data || []).some((e) => String(e._id) === String(expInDec.data.data._id)));
  assert.equal(plRes.status, 200);
  assert.equal(bsRes.status, 200);
  assert.equal(invRes.status, 200);
  assert.equal(attRes.status, 200);
  assert.equal(lvRes.status, 200);
  assert.equal(wsDashRes.status, 200);
  assert.equal(wsDashRes.data.data.currentMonthKey, '2026-12');
  console.log('PASS TC-BE-04: Global startDate/endDate query parameters work across all endpoints');

  console.log('\nALL 4/4 GLOBAL DATE FILTER BACKEND CHECKS PASSED');
} finally {
  if (cleanup.expenseIds.length) {
    const ids = cleanup.expenseIds.map(String);
    await JournalEntry.deleteMany({ sourceId: { $in: ids.flatMap((id) => [id, `${id}#rev`]) } }).catch(() => {});
    await Expense.deleteMany({ _id: { $in: cleanup.expenseIds } }).catch(() => {});
  }
  if (server) server.close();
  await mongoose.disconnect().catch(() => {});
}
