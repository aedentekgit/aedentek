/**
 * Integration tests for Employee Expense Type & Staff-Role Dropdown:
 *  1. GET /api/accounts/employee-options returns active employees with role, scoped by branch & RBAC
 *  2. POST /api/accounts/expenses with expenseType='Employee' requires an employee (400 if missing)
 *  3. POST /api/accounts/expenses with expenseType='Employee' resolves staffName & staffRole from Staff
 *  4. GET /api/accounts/expenses filters by expenseType=Employee, staffId, and role search (?q=), plus /inward-expenses party formatting
 *  5. PUT /api/accounts/expenses/:id transitions cleanly between Employee, Client, and Normal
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
process.env.PORT = '5093';

const { default: app } = await import('../src/server.js');
const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { seedRoles } = await import('../src/controllers/roleController.js');
const { seedUserData } = await import('../src/utils/seedUsers.js');
const { default: User } = await import('../src/models/User.js');
const { default: Branch } = await import('../src/models/Branch.js');
const { default: Client } = await import('../src/models/Client.js');
const { default: Staff } = await import('../src/models/Staff.js');
const { default: Expense } = await import('../src/models/accounts/Expense.js');
const { default: ExpenseCategory } = await import('../src/models/accounts/ExpenseCategory.js');
const { default: JournalEntry } = await import('../src/models/accounts/JournalEntry.js');

const PORT = 5093;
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

const cleanup = { branches: [], cats: [], staff: [], clients: [], expenses: [], users: [] };

try {
  await connectDB();
  await seedUserData();
  await seedRoles();

  server = http.createServer(app);
  await new Promise((r) => server.listen(PORT, r));

  const stamp = Date.now();
  const adm = await req('POST', '/api/auth/login', { identifier: 'admin@tessly.local', password: 'password123' });
  assert.equal(adm.status, 200);
  const adminTok = adm.data.token;

  const brA = await req('POST', '/api/hr/branches', { name: `EmpBrA-${stamp}`, code: `EA${String(stamp).slice(-3)}`, status: 'Active' }, adminTok);
  const brB = await req('POST', '/api/hr/branches', { name: `EmpBrB-${stamp}`, code: `EB${String(stamp).slice(-3)}`, status: 'Active' }, adminTok);
  assert.equal(brA.status, 201);
  assert.equal(brB.status, 201);
  const branchA = brA.data.data.name;
  const branchB = brB.data.data.name;
  cleanup.branches.push(brA.data.data._id, brB.data.data._id);

  const catRes = await req('POST', '/api/accounts/expense-categories', { name: `EmpTravel-${stamp}`, code: `ET${String(stamp).slice(-3)}`, status: 'Active' }, adminTok);
  assert.equal(catRes.status, 201);
  const catName = catRes.data.data.name;
  cleanup.cats.push(catRes.data.data._id);

  const s1Res = await req('POST', '/api/staff', {
    firstName: 'Kiran', lastName: 'Rao', role: 'Lead Developer', branch: branchA, joiningDate: '2026-12-01', status: 'Active'
  }, adminTok);
  const s2Res = await req('POST', '/api/staff', {
    firstName: 'Meera', lastName: 'Nair', role: 'UI Designer', branch: branchB, joiningDate: '2026-12-01', status: 'Active'
  }, adminTok);
  assert.equal(s1Res.status, 201);
  assert.equal(s2Res.status, 201);
  const staffA = s1Res.data.data;
  const staffB = s2Res.data.data;
  cleanup.staff.push(staffA._id, staffB._id);

  const clRes = await req('POST', '/api/clients', {
    company: `EmpSwitchCo-${stamp}`, name: 'Switch Contact', email: `sw_${stamp}@ex.com`, phone: '9820012345', branch: branchA
  }, adminTok);
  assert.equal(clRes.status, 201);
  const client = clRes.data.data;
  cleanup.clients.push(client._id);

  const mgrPw = 'EmpMgr#2026!';
  const mgrUser = await User.create({
    username: `empmgr_${stamp}`, email: `empmgr_${stamp}@ex.com`,
    name: 'Branch A Mgr', password: mgrPw, role: 'Manager', branch: branchA, active: true
  });
  cleanup.users.push(mgrUser._id);
  const mgrLogin = await req('POST', '/api/auth/login', { identifier: mgrUser.username, password: mgrPw });
  assert.equal(mgrLogin.status, 200);
  const mgrTok = mgrLogin.data.token;

  // 1. /api/accounts/employee-options returns staff with role & branch scoping
  const optAdmin = await req('GET', '/api/accounts/employee-options', null, adminTok);
  assert.equal(optAdmin.status, 200);
  const hitA = optAdmin.data.data.find((e) => e._id === String(staffA._id));
  assert.ok(hitA);
  assert.equal(hitA.name, 'Kiran Rao');
  assert.equal(hitA.role, 'Lead Developer');

  const optMgr = await req('GET', '/api/accounts/employee-options', null, mgrTok);
  assert.equal(optMgr.status, 200);
  assert.ok(optMgr.data.data.some((e) => e._id === String(staffA._id)));
  assert.ok(!optMgr.data.data.some((e) => e._id === String(staffB._id)), 'Manager must not see other branch staff');
  console.log('✓ [PASS] 1. GET /api/accounts/employee-options returns staff with role & branch scope');

  // 2. Normal validation requires name; Client & Employee accept purpose-only (and reject missing purpose)
  const badNorm = await req('POST', '/api/accounts/expenses', {
    purpose: 'Missing Name', expenseType: 'Normal', category: catName, amount: 500, branch: branchA, date: '2026-12-17'
  }, adminTok);
  assert.equal(badNorm.status, 400);

  const okNorm = await req('POST', '/api/accounts/expenses', {
    name: `TNEB-${stamp}`, purpose: 'Office electricity', expenseType: 'Normal', category: catName, amount: 750, branch: branchA, date: '2026-12-17'
  }, adminTok);
  assert.equal(okNorm.status, 201);
  cleanup.expenses.push(okNorm.data.data._id);
  assert.equal(okNorm.data.data.name, `TNEB-${stamp}`);
  assert.equal(okNorm.data.data.purpose, 'Office electricity');

  const badEmp = await req('POST', '/api/accounts/expenses', {
    purpose: 'Missing Staff', expenseType: 'Employee', category: catName, amount: 500, branch: branchA, date: '2026-12-17'
  }, adminTok);
  assert.equal(badEmp.status, 400);

  const badEmpPurpose = await req('POST', '/api/accounts/expenses', {
    expenseType: 'Employee', staffId: String(staffA._id), category: catName, amount: 500, branch: branchA, date: '2026-12-17'
  }, adminTok);
  assert.equal(badEmpPurpose.status, 400);
  console.log('✓ [PASS] 2. Normal requires Name+Purpose; Employee requires Staff+Purpose (400 when missing)');

  // 3. Create Employee expense with Purpose ONLY (no Name input) resolves staffName & staffRole
  const empExp = await req('POST', '/api/accounts/expenses', {
    purpose: `Onsite Travel ${stamp}`, expenseType: 'Employee', staffId: String(staffA._id),
    category: catName, amount: 1850, branch: branchA, paymentMode: 'UPI', date: '2026-12-17'
  }, adminTok);
  assert.equal(empExp.status, 201, JSON.stringify(empExp.data));
  const created = empExp.data.data;
  cleanup.expenses.push(created._id);
  assert.equal(created.expenseType, 'Employee');
  assert.equal(created.staffId, String(staffA._id));
  assert.equal(created.staffName, 'Kiran Rao');
  assert.equal(created.staffRole, 'Lead Developer');
  assert.equal(created.purpose, `Onsite Travel ${stamp}`);
  assert.equal(created.clientId, '');
  console.log('✓ [PASS] 3. Employee expense created via Purpose-only with resolved staffName & staffRole');

  // 4. Filter by expenseType=Employee, staffId, role query (?q=), and inward-expenses party
  const byType = await req('GET', `/api/accounts/expenses?expenseType=Employee&staffId=${staffA._id}`, null, adminTok);
  assert.equal(byType.status, 200);
  assert.equal(byType.data.data.length, 1);
  assert.equal(byType.data.data[0].staffName, 'Kiran Rao');

  const byRoleQ = await req('GET', `/api/accounts/expenses?q=${encodeURIComponent('Lead Developer')}`, null, adminTok);
  assert.equal(byRoleQ.status, 200);
  assert.ok(byRoleQ.data.data.some((e) => e._id === String(created._id)));

  const inex = await req('GET', `/api/accounts/inward-expenses?branch=${encodeURIComponent(branchA)}`, null, adminTok);
  assert.equal(inex.status, 200);
  const inexRow = inex.data.data.find((r) => r._id === String(created._id));
  assert.ok(inexRow);
  assert.equal(inexRow.expenseType, 'Employee');
  assert.equal(inexRow.party, 'Kiran Rao (Lead Developer)');
  console.log('✓ [PASS] 4. Expense filters (expenseType, staffId, role search) & inward-expenses party work');

  // 5. PUT switching Employee -> Client -> Normal clears previous party cleanly
  const toClient = await req('PUT', `/api/accounts/expenses/${created._id}`, {
    expenseType: 'Client', clientId: client.clientId || String(client._id)
  }, adminTok);
  assert.equal(toClient.status, 200);
  assert.equal(toClient.data.data.expenseType, 'Client');
  assert.equal(toClient.data.data.staffId, '');
  assert.equal(toClient.data.data.staffName, '');
  assert.equal(toClient.data.data.staffRole, '');
  assert.equal(toClient.data.data.clientName, `EmpSwitchCo-${stamp}`);

  const backToEmp = await req('PUT', `/api/accounts/expenses/${created._id}`, {
    expenseType: 'Employee', staffId: String(staffB._id), branch: branchB
  }, adminTok);
  assert.equal(backToEmp.status, 200);
  assert.equal(backToEmp.data.data.expenseType, 'Employee');
  assert.equal(backToEmp.data.data.clientId, '');
  assert.equal(backToEmp.data.data.staffName, 'Meera Nair');
  assert.equal(backToEmp.data.data.staffRole, 'UI Designer');

  const toNormal = await req('PUT', `/api/accounts/expenses/${created._id}`, {
    expenseType: 'Normal', name: `Vendor-${stamp}`, purpose: `Normal Purpose ${stamp}`
  }, adminTok);
  assert.equal(toNormal.status, 200);
  assert.equal(toNormal.data.data.expenseType, 'Normal');
  assert.equal(toNormal.data.data.name, `Vendor-${stamp}`);
  assert.equal(toNormal.data.data.purpose, `Normal Purpose ${stamp}`);
  assert.equal(toNormal.data.data.staffId, '');
  assert.equal(toNormal.data.data.staffName, '');
  assert.equal(toNormal.data.data.staffRole, '');
  console.log('✓ [PASS] 5. Switching Employee <-> Client <-> Normal clears stale party fields cleanly');

  console.log('\nALL EMPLOYEE EXPENSE TYPE TESTS PASSED (5/5)');
} finally {
  if (cleanup.expenses.length) {
    await JournalEntry.deleteMany({ sourceId: { $in: cleanup.expenses } }).catch(() => {});
    await Expense.deleteMany({ _id: { $in: cleanup.expenses } });
  }
  if (cleanup.clients.length) await Client.deleteMany({ _id: { $in: cleanup.clients } });
  if (cleanup.staff.length) await Staff.deleteMany({ _id: { $in: cleanup.staff } });
  if (cleanup.cats.length) await ExpenseCategory.deleteMany({ _id: { $in: cleanup.cats } });
  if (cleanup.branches.length) await Branch.deleteMany({ _id: { $in: cleanup.branches } });
  if (cleanup.users.length) await User.deleteMany({ _id: { $in: cleanup.users } });
  if (server) server.close();
  await disconnectDB();
}
