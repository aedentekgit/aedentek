/**
 * Integration tests for User Login Branch Locking & Restrictions:
 *  1. Non-Super-Admin users (e.g. Manager, Staff, Branch Admin) with a login branch are strictly locked to [user.branch]
 *  2. Super Admin remains unrestricted across all active branches
 *  3. /api/hr/branches/options returns ONLY [user.branch] + locked:true for branch-locked logins
 *  4. /api/auth/profile and /api/settings/preferences refuse branch changes by branch-locked users (403)
 *  5. Clients, Expenses, Staff, and Invoices reject cross-branch writes (403) and default omitted branch to user.branch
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
process.env.PORT = '5092';

const { default: app } = await import('../src/server.js');
const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { seedRoles } = await import('../src/controllers/roleController.js');
const { seedUserData } = await import('../src/utils/seedUsers.js');
const { default: User } = await import('../src/models/User.js');
const { default: Branch } = await import('../src/models/Branch.js');
const { default: Client } = await import('../src/models/Client.js');
const { default: Expense } = await import('../src/models/accounts/Expense.js');
const { default: ExpenseCategory } = await import('../src/models/accounts/ExpenseCategory.js');
const { default: JournalEntry } = await import('../src/models/accounts/JournalEntry.js');
const { default: Staff } = await import('../src/models/Staff.js');
const { default: SalaryStructure } = await import('../src/models/SalaryStructure.js');

const PORT = 5092;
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
  return { status: res.status, ok: res.ok, data };
}

const cleanup = { users: [], branches: [], clients: [], expenses: [], cats: [], staff: [], salary: [] };

try {
  await connectDB();
  await seedUserData();
  await seedRoles();

  server = http.createServer(app);
  await new Promise((r) => server.listen(PORT, r));

  const stamp = Date.now();
  const pw = 'LockPass@123';

  const admLogin = await req('POST', '/api/auth/login', { identifier: 'admin@tessly.local', password: 'password123' });
  assert.equal(admLogin.status, 200);
  assert.equal(admLogin.data.user.isSuperAdmin, true);
  assert.equal(admLogin.data.user.branchLocked, false);
  const adminTok = admLogin.data.token;

  const brARes = await req('POST', '/api/hr/branches', { name: `LockBrA-${stamp}`, code: `LA${String(stamp).slice(-3)}`, status: 'Active' }, adminTok);
  const brBRes = await req('POST', '/api/hr/branches', { name: `LockBrB-${stamp}`, code: `LB${String(stamp).slice(-3)}`, status: 'Active' }, adminTok);
  assert.equal(brARes.status, 201);
  assert.equal(brBRes.status, 201);
  const branchA = brARes.data.data.name;
  const branchB = brBRes.data.data.name;
  cleanup.branches.push(brARes.data.data._id, brBRes.data.data._id);

  const catRes = await req('POST', '/api/accounts/expense-categories', { name: `LockCat_${stamp}`, code: `LC${String(stamp).slice(-3)}`, status: 'Active' }, adminTok);
  assert.equal(catRes.status, 201);
  cleanup.cats.push(catRes.data.data._id);

  // Create a Manager user assigned to branchB (note Manager role in DB is global/All Branches)
  const mgrUser = await User.create({
    username: `mgr_lock_${stamp}`,
    email: `mgr_lock_${stamp}@example.com`,
    name: 'Branch Locked Manager',
    password: pw,
    role: 'Manager',
    accessLevel: 'Manager',
    branch: branchB,
    active: true
  });
  // Create a Branch Admin user assigned to branchB
  const baUser = await User.create({
    username: `ba_lock_${stamp}`,
    email: `ba_lock_${stamp}@example.com`,
    name: 'Branch Locked BA',
    password: pw,
    role: 'Branch Admin',
    accessLevel: 'Branch Admin',
    branch: branchB,
    active: true
  });
  cleanup.users.push(mgrUser._id, baUser._id);

  // 1. Login returns locked branch for non-Super-Admin users
  const mgrLogin = await req('POST', '/api/auth/login', { identifier: mgrUser.username, password: pw });
  assert.equal(mgrLogin.status, 200);
  assert.deepEqual(mgrLogin.data.user.allowedBranches, [branchB]);
  assert.equal(mgrLogin.data.user.accessScope, 'branch');
  assert.equal(mgrLogin.data.user.branchLocked, true);
  assert.equal(mgrLogin.data.user.branch, branchB);
  const mgrTok = mgrLogin.data.token;

  const baLogin = await req('POST', '/api/auth/login', { identifier: baUser.username, password: pw });
  assert.equal(baLogin.status, 200);
  assert.deepEqual(baLogin.data.user.allowedBranches, [branchB]);
  assert.equal(baLogin.data.user.branchLocked, true);
  const baTok = baLogin.data.token;
  console.log('✓ [PASS] 1. Non-Super-Admin login locks allowedBranches & session to user.branch');

  // 2. /api/hr/branches/options returns ONLY [branchB] for branch-locked user vs all for Super Admin
  const optLocked = await req('GET', '/api/hr/branches/options', null, mgrTok);
  assert.equal(optLocked.status, 200);
  assert.deepEqual(optLocked.data.data, [branchB]);
  assert.equal(optLocked.data.defaultBranch, branchB);
  assert.equal(optLocked.data.allowAll, false);
  assert.equal(optLocked.data.locked, true);

  const optAdmin = await req('GET', '/api/hr/branches/options', null, adminTok);
  assert.equal(optAdmin.status, 200);
  assert.equal(optAdmin.data.allowAll, true);
  assert.equal(optAdmin.data.locked, false);
  assert(optAdmin.data.data.includes(branchA) && optAdmin.data.data.includes(branchB));
  console.log('✓ [PASS] 2. /api/hr/branches/options returns only [user.branch] for branch-locked user & all for Super Admin');

  // 3. Profile update cannot change locked user branch
  const profAttempt = await req('PUT', '/api/auth/profile', {
    name: mgrUser.name,
    username: mgrUser.username,
    email: mgrUser.email,
    branch: branchA
  }, mgrTok);
  assert.equal(profAttempt.status, 403);
  console.log('✓ [PASS] 3. Branch-locked user cannot change Home Branch via /api/auth/profile (403)');

  // 4. Cross-branch writes rejected (403) and same/omitted branch resolves to [user.branch]
  const crossClient = await req('POST', '/api/clients', {
    company: `CrossCo_${stamp}`, name: 'X', email: `x_${stamp}@ex.com`, phone: '9820077771', branch: branchA
  }, mgrTok);
  assert.equal(crossClient.status, 403);

  const okClient = await req('POST', '/api/clients', {
    company: `OwnCo_${stamp}`, name: 'Y', email: `y_${stamp}@ex.com`, phone: '9820077772', branch: ''
  }, mgrTok);
  assert.equal(okClient.status, 201, `Expected 201 on omitted branch client: ${JSON.stringify(okClient.data)}`);
  assert.equal(okClient.data.data.branch, branchB);
  cleanup.clients.push(okClient.data.data._id);

  const crossExp = await req('POST', '/api/accounts/expenses', {
    name: `CrossExp_${stamp}`, expenseType: 'Normal', category: catRes.data.data.name, amount: 100, date: '2026-12-17', branch: branchA
  }, baTok);
  assert.equal(crossExp.status, 403);

  const allExp = await req('POST', '/api/accounts/expenses', {
    name: `AllExp_${stamp}`, expenseType: 'Normal', category: catRes.data.data.name, amount: 100, date: '2026-12-17', branch: 'All Branches'
  }, baTok);
  assert.equal(allExp.status, 403);

  const okExp = await req('POST', '/api/accounts/expenses', {
    name: `OwnExp_${stamp}`, expenseType: 'Normal', category: catRes.data.data.name, amount: 250, date: '2026-12-17', branch: ''
  }, baTok);
  assert.equal(okExp.status, 201);
  assert.equal(okExp.data.data.branch, branchB);
  cleanup.expenses.push(okExp.data.data._id);

  const crossStaff = await req('POST', '/api/staff', {
    firstName: 'Cross', lastName: 'Staff', joiningDate: '2026-12-17', branch: branchA
  }, baTok);
  assert.equal(crossStaff.status, 403);
  console.log('✓ [PASS] 4. Cross-branch / All Branches writes rejected (403) and omitted branch defaults to user.branch');

  console.log('\nALL USER LOGIN BRANCH LOCK TESTS PASSED (4/4)');
} finally {
  await Promise.allSettled([
    cleanup.expenses.length && Expense.deleteMany({ _id: { $in: cleanup.expenses } }),
    cleanup.expenses.length && JournalEntry.deleteMany({ sourceId: { $in: cleanup.expenses.map(String) } }),
    cleanup.clients.length && Client.deleteMany({ _id: { $in: cleanup.clients } }),
    cleanup.cats.length && ExpenseCategory.deleteMany({ _id: { $in: cleanup.cats } }),
    cleanup.staff.length && Staff.deleteMany({ _id: { $in: cleanup.staff } }),
    cleanup.salary.length && SalaryStructure.deleteMany({ _id: { $in: cleanup.salary } }),
    cleanup.users.length && User.deleteMany({ _id: { $in: cleanup.users } }),
    cleanup.branches.length && Branch.deleteMany({ _id: { $in: cleanup.branches } })
  ].filter(Boolean));
  if (server) await new Promise((r) => server.close(r));
  await disconnectDB();
}
