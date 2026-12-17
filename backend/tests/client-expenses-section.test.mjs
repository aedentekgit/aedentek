/**
 * Integration tests for Client 360 Expenses Section:
 *  1. Expenses section is registered in /api/roles catalog & CLIENT_SECTIONS (10/10)
 *  2. GET /api/clients/:id returns Expenses in allowedClientSections + financialSummary.totalExpenses
 *  3. GET /api/clients/:id/lists/expenses returns ONLY Client-type expenses matching that client (never Normal or other clients)
 *  4. Search (?q=) and category (?category=) filters work accurately and compute KPIs
 *  5. Role without 'Expenses' client section gets 403 CLIENT_SECTION_RESTRICTED on /lists/expenses & nulled totalExpenses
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
process.env.PORT = '5091';

const { default: app } = await import('../src/server.js');
const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { seedRoles } = await import('../src/controllers/roleController.js');
const { seedUserData } = await import('../src/utils/seedUsers.js');
const { default: User } = await import('../src/models/User.js');
const { default: Role } = await import('../src/models/Role.js');
const { default: Branch } = await import('../src/models/Branch.js');
const { default: Client } = await import('../src/models/Client.js');
const { default: Expense } = await import('../src/models/accounts/Expense.js');
const { default: ExpenseCategory } = await import('../src/models/accounts/ExpenseCategory.js');
const { default: JournalEntry } = await import('../src/models/accounts/JournalEntry.js');

const PORT = 5091;
const BASE_URL = `http://localhost:${PORT}`;
let server;

async function req(method, reqPath, body = null, token = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE_URL}${reqPath}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

const cleanup = { clients: [], expenses: [], cats: [], branches: [], roles: [], users: [] };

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

  const brRes = await req('POST', '/api/hr/branches', { name: `ClExpBr-${stamp}`, code: `CE${String(stamp).slice(-2)}`, status: 'Active' }, adminTok);
  assert.equal(brRes.status, 201);
  const branchName = brRes.data.data.name;
  cleanup.branches.push(brRes.data.data._id);

  const cat1Res = await req('POST', '/api/accounts/expense-categories', { name: `Hosting-${stamp}`, code: `H${String(stamp).slice(-3)}`, status: 'Active' }, adminTok);
  const cat2Res = await req('POST', '/api/accounts/expense-categories', { name: `Ads-${stamp}`, code: `A${String(stamp).slice(-3)}`, status: 'Active' }, adminTok);
  assert.equal(cat1Res.status, 201);
  assert.equal(cat2Res.status, 201);
  cleanup.cats.push(cat1Res.data.data._id, cat2Res.data.data._id);

  // 1. Roles catalog includes Expenses section
  const rolesList = await req('GET', '/api/roles', null, adminTok);
  assert.equal(rolesList.status, 200);
  const secIds = (rolesList.data.clientSectionCatalog || []).map((s) => s.id);
  assert.ok(secIds.includes('Expenses'), 'Roles clientSectionCatalog must include Expenses');
  assert.equal(secIds.length, 10);
  console.log('✓ [PASS] 1. RBAC clientSectionCatalog includes Expenses (10 sections)');

  // Create Client A & Client B
  const clA = await req('POST', '/api/clients', {
    company: `ClExpAlpha_${stamp}`, name: 'Alpha Contact', email: `alpha_${stamp}@example.com`, phone: '9820088101', branch: branchName
  }, adminTok);
  const clB = await req('POST', '/api/clients', {
    company: `ClExpBeta_${stamp}`, name: 'Beta Contact', email: `beta_${stamp}@example.com`, phone: '9820088102', branch: branchName
  }, adminTok);
  assert.equal(clA.status, 201);
  assert.equal(clB.status, 201);
  cleanup.clients.push(clA.data.data._id, clB.data.data._id);
  const idA = clA.data.data.clientId || clA.data.data._id;
  const idB = clB.data.data.clientId || clB.data.data._id;

  // Create 2 Client expenses for Client A, 1 Client expense for Client B, 1 Normal expense
  const expDefs = [
    { name: `Alpha Cloud ${stamp}`, expenseType: 'Client', clientId: idA, category: cat1Res.data.data.name, amount: 1200, date: '2026-12-17', branch: branchName, paymentMode: 'UPI', notes: 'AWS' },
    { name: `Alpha Meta Ads ${stamp}`, expenseType: 'Client', clientId: idA, category: cat2Res.data.data.name, amount: 800, date: '2026-12-16', branch: branchName, paymentMode: 'Bank Transfer', notes: 'Campaign' },
    { name: `Beta Cloud ${stamp}`, expenseType: 'Client', clientId: idB, category: cat1Res.data.data.name, amount: 5000, date: '2026-12-17', branch: branchName, paymentMode: 'Cash' },
    { name: `Office Snacks ${stamp}`, expenseType: 'Normal', category: cat1Res.data.data.name, amount: 300, date: '2026-12-17', branch: branchName, paymentMode: 'Cash' }
  ];
  for (const body of expDefs) {
    const r = await req('POST', '/api/accounts/expenses', body, adminTok);
    assert.equal(r.status, 201);
    cleanup.expenses.push(r.data.data._id);
  }

  // 2. Client 360 GET returns Expenses in allowedClientSections + exact totalExpenses
  const getA = await req('GET', `/api/clients/${idA}`, null, adminTok);
  assert.equal(getA.status, 200);
  assert.ok(getA.data.data.allowedClientSections.includes('Expenses'));
  assert.equal(getA.data.data.financialSummary.totalExpenses, 2000);
  assert.equal(getA.data.data.financialSummary.expensesCount, 2);
  console.log('✓ [PASS] 2. GET /api/clients/:id includes Expenses section permission & totalExpenses');

  // 3. GET /api/clients/:id/lists/expenses isolates strictly to Client A
  const listA = await req('GET', `/api/clients/${idA}/lists/expenses?page=1&limit=10`, null, adminTok);
  assert.equal(listA.status, 200);
  assert.equal(listA.data.data.length, 2);
  assert.equal(listA.data.kpis.totalAmount, 2000);
  assert.equal(listA.data.kpis.count, 2);
  const namesA = listA.data.data.map((e) => e.name);
  assert.ok(namesA.includes(`Alpha Cloud ${stamp}`) && namesA.includes(`Alpha Meta Ads ${stamp}`));
  assert.ok(!namesA.includes(`Beta Cloud ${stamp}`) && !namesA.includes(`Office Snacks ${stamp}`));
  console.log('✓ [PASS] 3. Client expenses list returns ONLY expenses tagged to that client');

  // 4. Search & Category filtering work accurately
  const catFilt = await req('GET', `/api/clients/${idA}/lists/expenses?page=1&limit=10&category=${encodeURIComponent(cat2Res.data.data.name)}`, null, adminTok);
  assert.equal(catFilt.status, 200);
  assert.equal(catFilt.data.data.length, 1);
  assert.equal(catFilt.data.data[0].name, `Alpha Meta Ads ${stamp}`);
  assert.equal(catFilt.data.kpis.filteredAmount, 800);

  const qFilt = await req('GET', `/api/clients/${idA}/lists/expenses?page=1&limit=10&q=AWS`, null, adminTok);
  assert.equal(qFilt.status, 200);
  assert.equal(qFilt.data.data.length, 1);
  assert.equal(qFilt.data.data[0].name, `Alpha Cloud ${stamp}`);
  console.log('✓ [PASS] 4. Search (?q=) and Category (?category=) filtering compute exact filtered KPIs');

  // 5. Role without 'Expenses' client section is blocked (403)
  const rName = `NoExpSecRole_${stamp}`;
  const rCreate = await req('POST', '/api/roles', {
    name: rName,
    accessScope: 'branch',
    branches: [branchName],
    allowedClientSections: ['General', 'Invoices'],
    access: { '/clients': { view: true, edit: false, delete: false, own: false } }
  }, adminTok);
  assert.equal(rCreate.status, 201, JSON.stringify(rCreate.data));
  cleanup.roles.push(rCreate.data.data._id);

  const u = await User.create({
    username: `noexp_${stamp}`,
    email: `noexp_${stamp}@example.com`,
    name: 'No Exp Viewer',
    password: 'UserPass@123',
    role: rName,
    accessLevel: rName,
    branch: branchName,
    active: true
  });
  cleanup.users.push(u._id);

  const uLogin = await req('POST', '/api/auth/login', { identifier: u.username, password: 'UserPass@123' });
  assert.equal(uLogin.status, 200);
  const uTok = uLogin.data.token;

  const uClientA = await req('GET', `/api/clients/${idA}`, null, uTok);
  assert.equal(uClientA.status, 200);
  assert.ok(!uClientA.data.data.allowedClientSections.includes('Expenses'));
  assert.equal(uClientA.data.data.financialSummary.totalExpenses, null);

  const uBlockedExp = await req('GET', `/api/clients/${idA}/lists/expenses?page=1&limit=10`, null, uTok);
  assert.equal(uBlockedExp.status, 403);
  assert.equal(uBlockedExp.data.code, 'CLIENT_SECTION_RESTRICTED');
  console.log('✓ [PASS] 5. Role without Expenses section receives 403 CLIENT_SECTION_RESTRICTED');

  console.log('\nALL CLIENT 360 EXPENSES TESTS PASSED (5/5)');
} finally {
  await Promise.allSettled([
    cleanup.expenses.length && Expense.deleteMany({ _id: { $in: cleanup.expenses } }),
    cleanup.expenses.length && JournalEntry.deleteMany({ sourceId: { $in: cleanup.expenses.map(String) } }),
    cleanup.clients.length && Client.deleteMany({ _id: { $in: cleanup.clients } }),
    cleanup.cats.length && ExpenseCategory.deleteMany({ _id: { $in: cleanup.cats } }),
    cleanup.users.length && User.deleteMany({ _id: { $in: cleanup.users } }),
    cleanup.roles.length && Role.deleteMany({ _id: { $in: cleanup.roles } }),
    cleanup.branches.length && Branch.deleteMany({ _id: { $in: cleanup.branches } })
  ].filter(Boolean));
  if (server) await new Promise((r) => server.close(r));
  await disconnectDB();
}
