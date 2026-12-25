/**
 * Verification tests for the 3 audit fixes:
 *  1. Biometric Attendance Punch allows Super Admin & Branch Admin (and blocks unauthorized cross-staff Staff punch with 403)
 *  2. Client Login Credentials password is visible to Super Admin & Manager and stripped for Staff
 *  3. Custom 5xxx Expense Category codes (e.g. 5102) keep Trial Balance, P&L OPEX, Balance Sheet, and GL account names accurate
 */
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '../.env') });

process.env.NODE_ENV = 'test';
process.env.PORT = '5099';

const { default: app } = await import('../src/server.js');
const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { seedRoles } = await import('../src/controllers/roleController.js');
const { seedUserData } = await import('../src/utils/seedUsers.js');
const { generateToken } = await import('../src/middleware/rbac.js');
const { buildTrialBalance, buildProfitAndLoss, buildBalanceSheet, buildGeneralLedgerBook } = await import('../src/utils/accountsEngine.js');
const { default: User } = await import('../src/models/User.js');
const { default: Branch } = await import('../src/models/Branch.js');
const { default: Staff } = await import('../src/models/Staff.js');
const { default: StaffAttendance } = await import('../src/models/StaffAttendance.js');
const { default: Client } = await import('../src/models/Client.js');
const { default: Expense } = await import('../src/models/accounts/Expense.js');
const { default: ExpenseCategory } = await import('../src/models/accounts/ExpenseCategory.js');
const { default: JournalEntry } = await import('../src/models/accounts/JournalEntry.js');

const PORT = 5099;
const BASE_URL = `http://localhost:${PORT}`;
let server;

async function req(method, reqPath, body = null, token = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE_URL}${reqPath}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

const cleanup = { users: [], branches: [], staff: [], attendance: [], clients: [], cats: [], expenses: [] };

try {
  await connectDB();
  await seedUserData();
  await seedRoles();

  server = http.createServer(app);
  await new Promise((r) => server.listen(PORT, r));

  const stamp = Date.now();
  const br = await Branch.create({ name: `AuditBr-${stamp}`, code: `AB${String(stamp).slice(-3)}`, status: 'Active' });
  cleanup.branches.push(br._id);

  const saUser = await User.create({
    username: `auditsa_${stamp}`, email: `auditsa_${stamp}@ex.com`,
    name: 'Audit SA', password: 'pw', role: 'Super Admin', branch: '', active: true
  });
  const stUser = await User.create({
    username: `auditst_${stamp}`, email: `auditst_${stamp}@ex.com`,
    name: 'Audit Staff', password: 'pw', role: 'Staff', branch: br.name, active: true
  });
  cleanup.users.push(saUser._id, stUser._id);

  const saTok = generateToken(saUser);
  const stTok = generateToken(stUser);

  const staff = await Staff.create({
    firstName: 'Bio', lastName: 'Tester', name: 'Bio Tester',
    role: 'Staff', branch: br.name, joiningDate: '2026-12-01',
    biometricId: `BIO-AUD-${stamp}`, status: 'Active'
  });
  cleanup.staff.push(staff._id);

  // 1. Biometric punch as Super Admin works (404 unenrolled, 201 punch-in, 200 punch-out) and blocks random Staff (403)
  const badBio = await req('POST', '/api/hr/staff-attendance/punch', {
    biometricId: 'NOT-ENROLLED-AUDIT', timestamp: '2026-12-25T09:00:00.000Z'
  }, saTok);
  assert.equal(badBio.status, 404, JSON.stringify(badBio.data));

  const punchIn = await req('POST', '/api/hr/staff-attendance/punch', {
    biometricId: `BIO-AUD-${stamp}`, deviceId: 'DEV-1', timestamp: '2026-12-25T09:05:00.000Z'
  }, saTok);
  assert.equal(punchIn.status, 201, JSON.stringify(punchIn.data));
  cleanup.attendance.push(punchIn.data.data._id);

  const punchOut = await req('POST', '/api/hr/staff-attendance/punch', {
    biometricId: `BIO-AUD-${stamp}`, deviceId: 'DEV-1', timestamp: '2026-12-25T18:05:00.000Z'
  }, saTok);
  assert.equal(punchOut.status, 200);
  assert.equal(punchOut.data.data.workingHours, '9h 0m');

  const stBlocked = await req('POST', '/api/hr/staff-attendance/punch', {
    biometricId: `BIO-AUD-${stamp}`, timestamp: '2026-12-25T09:05:00.000Z'
  }, stTok);
  assert.equal(stBlocked.status, 403);
  console.log('✓ [PASS] 1. Super Admin biometric punch allowed (201/200/404) & unlinked Staff blocked (403)');

  // 2. Client Login Credential passwords visible to Super Admin, stripped for Staff
  const cl = await Client.create({
    clientId: `ClAud_${stamp}`, company: `CredAudit ${stamp}`, name: 'Owner',
    email: `cred_${stamp}@ex.com`, phone: '9820099111', branch: br.name,
    credentials: [{ title: 'WP Admin', username: 'wpuser', password: 'TopSecret#Password99' }]
  });
  cleanup.clients.push(cl._id);

  const clForSA = await req('GET', `/api/clients/${cl.clientId}`, null, saTok);
  assert.equal(clForSA.status, 200);
  assert.equal(clForSA.data.data.credentials[0].password, 'TopSecret#Password99');

  const clForStaff = await req('GET', `/api/clients/${cl.clientId}`, null, stTok);
  assert.equal(clForStaff.status, 200);
  assert.equal(clForStaff.data.data.credentials[0].password, '');
  console.log('✓ [PASS] 2. Super Admin views decrypted credential passwords; Staff receives stripped empty string');

  // 3. Custom 5xxx expense code (5102) keeps Trial Balance, P&L, Balance Sheet, and GL Book consistent
  const cat = await ExpenseCategory.create({ name: `Custom5102-${stamp}`, code: `C51-${String(stamp).slice(-3)}`, accountCode: '5102', status: 'Active' });
  cleanup.cats.push(cat._id);
  const exp = await req('POST', '/api/accounts/expenses', {
    name: `Custom Code Exp ${stamp}`, purpose: 'Office stationery', expenseType: 'Normal',
    category: cat.name, amount: 1200, paymentMode: 'Cash', branch: br.name, date: '2026-12-25'
  }, saTok);
  assert.equal(exp.status, 201, JSON.stringify(exp.data));
  cleanup.expenses.push(exp.data.data._id);

  const jeDocs = await JournalEntry.find({ sourceId: String(exp.data.data._id) }).lean();
  assert.equal(jeDocs.length, 1);
  assert.ok(jeDocs[0].lines.every((l) => l.accountName && l.accountName.trim().length > 0));

  const tb = buildTrialBalance(jeDocs);
  const pnl = buildProfitAndLoss(jeDocs);
  const bs = buildBalanceSheet(jeDocs, { periodProfit: pnl.netProfit });
  const gl = buildGeneralLedgerBook(jeDocs);
  assert.equal(tb.totals.balanced, true);
  assert.equal(pnl.opex.total, 1200);
  assert.equal(pnl.netProfit, -1200);
  assert.equal(bs.totals.balanced, true);
  assert.ok(gl.rows.every((r) => r.accountCode && r.accountName));

  const apiSheet = await req('GET', '/api/accounts/reports/balance-sheet', null, saTok);
  assert.equal(apiSheet.status, 200);
  assert.equal(apiSheet.data.data.totals.balanced, true);
  console.log('✓ [PASS] 3. Custom 5102 expense category posts named GL rows and keeps P&L & Balance Sheet balanced');

  console.log('\nALL AUDIT FIX VERIFICATION TESTS PASSED (3/3)');
} finally {
  if (cleanup.expenses.length) {
    await JournalEntry.deleteMany({ sourceId: { $in: cleanup.expenses.map(String) } }).catch(() => {});
    await Expense.deleteMany({ _id: { $in: cleanup.expenses } });
  }
  if (cleanup.cats.length) await ExpenseCategory.deleteMany({ _id: { $in: cleanup.cats } });
  if (cleanup.clients.length) await Client.deleteMany({ _id: { $in: cleanup.clients } });
  if (cleanup.attendance.length) await StaffAttendance.deleteMany({ _id: { $in: cleanup.attendance } });
  if (cleanup.staff.length) await Staff.deleteMany({ _id: { $in: cleanup.staff } });
  if (cleanup.branches.length) await Branch.deleteMany({ _id: { $in: cleanup.branches } });
  if (cleanup.users.length) await User.deleteMany({ _id: { $in: cleanup.users } });
  if (server) server.close();
  await disconnectDB();
}
