import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '../.env') });

process.env.NODE_ENV = 'test';
process.env.PORT = '5096';

const { default: app } = await import('../src/server.js');
const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { seedRoles } = await import('../src/controllers/roleController.js');
const { seedUserData } = await import('../src/utils/seedUsers.js');
const { seedHrData } = await import('../src/utils/seedHr.js');
const { seedWorkspaceData } = await import('../src/utils/seedWorkspace.js');
const { backfillMissingBranches } = await import('../src/utils/branchHelper.js');

const PORT = 5096;
const BASE_URL = `http://localhost:${PORT}`;
let server;

function request(method, reqPath, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(reqPath, BASE_URL);
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;

    const req = http.request(url, { method, headers }, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(data) });
        } catch {
          resolve({ status: res.statusCode, raw: data });
        }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function loginAs(identifier, password) {
  const res = await request('POST', '/api/auth/login', { identifier, password });
  assert.equal(res.status, 200, `Login failed for ${identifier}: ${JSON.stringify(res.data)}`);
  return res.data.token || res.data.authKey;
}

const results = [];
const run = async (name, fn) => {
  await fn();
  results.push({ name, status: 'PASS' });
  console.log(`  [PASS] ${name}`);
};

const cleanup = {
  clients: [],
  invoices: [],
  propagations: [],
  deals: [],
  tasks: [],
  sequences: [],
  templates: [],
  tickets: [],
  branches: []
};

let adminTok = null;

try {
  await connectDB();
  await seedRoles();
  await seedUserData();
  await seedHrData();
  await seedWorkspaceData();
  await backfillMissingBranches();

  server = app.listen(PORT);
  process.env.NODE_ENV = 'production';
  delete process.env.ALLOW_INSECURE_DEV_AUTH;

  adminTok = await loginAs('admin@tessly.local', 'password123');
  const stamp = Date.now();

  // Create a dedicated Inactive branch for strict validation testing
  const tempBranchName = `TempBranch-${stamp}`;
  const tempBrRes = await request('POST', '/api/hr/branches', {
    name: tempBranchName,
    code: `TB${String(stamp).slice(-4)}`,
    city: 'Pune',
    status: 'Inactive'
  }, adminTok);
  assert.equal(tempBrRes.status, 201, `Failed creating temp inactive branch: ${JSON.stringify(tempBrRes.data)}`);
  const tempBranchId = tempBrRes.data.data._id;
  cleanup.branches.push(tempBranchId);

  // Create an Active custom branch to test cascade rename & deletion
  const activeCustomName = `PuneTest-${stamp}`;
  const renamedCustomName = `PuneRenamed-${stamp}`;
  const customBrRes = await request('POST', '/api/hr/branches', {
    name: activeCustomName,
    code: `PN${String(stamp).slice(-4)}`,
    city: 'Pune',
    status: 'Active'
  }, adminTok);
  assert.equal(customBrRes.status, 201, `Failed creating active test branch: ${JSON.stringify(customBrRes.data)}`);
  const customBranchId = customBrRes.data.data._id;
  cleanup.branches.push(customBranchId);
  const primBrRes = await request('POST', '/api/hr/branches', {
    name: `PrimBranch-${stamp}`,
    code: `PR${String(stamp).slice(-4)}`,
    city: 'Mumbai',
    status: 'Active'
  }, adminTok);
  assert.equal(primBrRes.status, 201, `Failed creating primary active branch: ${JSON.stringify(primBrRes.data)}`);
  const primaryBranch = primBrRes.data.data.name;
  cleanup.branches.push(primBrRes.data.data._id);

  const altBrRes = await request('POST', '/api/hr/branches', {
    name: `AltBranch-${stamp}`,
    code: `AL${String(stamp).slice(-4)}`,
    city: 'Chennai',
    status: 'Active'
  }, adminTok);
  assert.equal(altBrRes.status, 201, `Failed creating alt active branch: ${JSON.stringify(altBrRes.data)}`);
  const altBranch = altBrRes.data.data.name;
  cleanup.branches.push(altBrRes.data.data._id);

  const optRes = await request('GET', '/api/hr/branches/options', null, adminTok);
  assert.equal(optRes.status, 200);

  await run('1. Global Settings activeBranch preference persists and rejects invalid/inactive branches', async () => {
    const rBad = await request('PUT', '/api/settings/preferences', { activeBranch: 'NoSuchBranch_999' }, adminTok);
    assert.equal(rBad.status, 400);

    const rInact = await request('PUT', '/api/settings/preferences', { activeBranch: tempBranchName }, adminTok);
    assert.equal(rInact.status, 400);

    const rSet = await request('PUT', '/api/settings/preferences', { activeBranch: altBranch }, adminTok);
    assert.equal(rSet.status, 200);
    assert.equal(rSet.data.data.activeBranch, altBranch);

    const rReset = await request('PUT', '/api/settings/preferences', { activeBranch: 'All Branches' }, adminTok);
    assert.equal(rReset.status, 200);
    assert.equal(rReset.data.data.activeBranch, 'All Branches');
  });

  await run('2. Clients CRUD validates active branch strictly and supports ?branch= filtering', async () => {
    const bad = await request('POST', '/api/clients', { company: `Bad Co ${stamp}`, branch: tempBranchName }, adminTok);
    assert.equal(bad.status, 400, `Expected 400 for inactive branch, got ${bad.status}`);

    const unknown = await request('POST', '/api/clients', { company: `Bad Co ${stamp}`, branch: 'Atlantis' }, adminTok);
    assert.equal(unknown.status, 400, `Expected 400 for unknown branch, got ${unknown.status}`);

    const cRes = await request('POST', '/api/clients', {
      company: `Branch Client ${stamp}`,
      name: 'Meera Iyer',
      email: `meera.${stamp}@example.com`,
      phone: '9820012345',
      category: 'Enterprise',
      branch: activeCustomName
    }, adminTok);
    assert.equal(cRes.status, 201, `Client create failed: ${JSON.stringify(cRes.data)}`);
    const client = cRes.data.data;
    assert.equal(client.branch, activeCustomName);
    cleanup.clients.push(client.clientId || client._id);

    const listMatch = await request('GET', `/api/clients?branch=${encodeURIComponent(activeCustomName)}&q=${encodeURIComponent(client.company)}`, null, adminTok);
    assert.equal(listMatch.status, 200);
    assert.equal(listMatch.data.data.length, 1);
    assert.equal(listMatch.data.data[0].branch, activeCustomName);

    const listOther = await request('GET', `/api/clients?branch=${encodeURIComponent(primaryBranch)}&q=${encodeURIComponent(client.company)}`, null, adminTok);
    assert.equal(listOther.status, 200);
    assert.equal(listOther.data.data.length, 0);
  });

  await run('3. Propagations & Tax Invoices validate branch strictly and convert carries branch', async () => {
    const badProp = await request('POST', '/api/propagations', {
      clientName: 'Bad Prop Co',
      title: 'Invalid branch scope',
      branch: tempBranchName,
      items: [{ description: 'Item', rate: 1000, qty: 1 }]
    }, adminTok);
    assert.equal(badProp.status, 400);

    const okProp = await request('POST', '/api/propagations', {
      clientName: `Prop Co ${stamp}`,
      title: 'Tile Supply Scope',
      branch: activeCustomName,
      validUntil: '2026-12-31',
      status: 'Accepted',
      items: [{ description: 'Limestone', rate: 5000, qty: 2 }]
    }, adminTok);
    assert.equal(okProp.status, 201, `Propagation create failed: ${JSON.stringify(okProp.data)}`);
    const prop = okProp.data.data;
    assert.equal(prop.branch, activeCustomName);
    cleanup.propagations.push(prop._id);

    const fProp = await request('GET', `/api/propagations?branch=${encodeURIComponent(activeCustomName)}&q=${encodeURIComponent(prop.clientName)}`, null, adminTok);
    assert.equal(fProp.data.data.length, 1);

    const conv = await request('POST', `/api/propagations/${prop._id}/convert`, {}, adminTok);
    assert.equal(conv.status, 201, `Convert propagation failed: ${JSON.stringify(conv.data)}`);
    assert.equal(conv.data.invoice.branch, activeCustomName, 'Converted invoice preserves propagation branch');
    cleanup.invoices.push(conv.data.invoice._id);

    const badInv = await request('POST', '/api/invoices', {
      clientName: 'Bad Inv Co',
      branch: 'Atlantis',
      items: [{ description: 'Item', price: 1000, qty: 1 }]
    }, adminTok);
    assert.equal(badInv.status, 400);

    const fInv = await request('GET', `/api/invoices?branch=${encodeURIComponent(activeCustomName)}&q=${encodeURIComponent(prop.clientName)}`, null, adminTok);
    assert.equal(fInv.data.data.length, 1);
  });

  await run('4. Workspace modules (Deals, Tasks, Outreach, Tickets) validate branch and filter by ?branch=', async () => {
    const badDeal = await request('POST', '/api/deals', { title: 'Bad Deal', branch: tempBranchName, value: 10000 }, adminTok);
    assert.equal(badDeal.status, 400);

    const dRes = await request('POST', '/api/deals', {
      title: `Deal ${stamp}`,
      stage: 'qualify',
      value: 55000,
      branch: activeCustomName
    }, adminTok);
    assert.equal(dRes.status, 201);
    cleanup.deals.push(dRes.data.data.id);

    const badTask = await request('POST', '/api/calendar/tasks', { title: 'Bad Task', branch: 'MissingBranch' }, adminTok);
    assert.equal(badTask.status, 400);

    const tRes = await request('POST', '/api/calendar/tasks', {
      title: `Task ${stamp}`,
      due: '2026-12-15',
      branch: activeCustomName
    }, adminTok);
    assert.equal(tRes.status, 201);
    cleanup.tasks.push(tRes.data.data.id);

    const sRes = await request('POST', '/api/outreach/sequences', {
      name: `Seq ${stamp}`,
      audience: 'Studios',
      branch: activeCustomName
    }, adminTok);
    assert.equal(sRes.status, 201);
    cleanup.sequences.push(sRes.data.data.id);

    const tplAllRes = await request('POST', '/api/outreach/templates', {
      name: `Tpl ${stamp}`,
      category: 'Intro',
      subject: 'Hello',
      body: 'Body',
      branch: 'All Branches'
    }, adminTok);
    assert.equal(tplAllRes.status, 201);
    cleanup.templates.push(tplAllRes.data.data.id);

    const tkRes = await request('POST', '/api/support/tickets', {
      topic: 'Billing',
      subject: `Ticket ${stamp}`,
      body: 'Checking branch scope',
      branch: activeCustomName
    }, adminTok);
    assert.equal(tkRes.status, 201);
    cleanup.tickets.push(tkRes.data.data.id);

    const dash = await request('GET', `/api/workspace/dashboard?branch=${encodeURIComponent(activeCustomName)}`, null, adminTok);
    assert.equal(dash.status, 200);
    assert.equal(dash.data.data.activeBranch, activeCustomName);
    assert.ok(dash.data.data.openCount >= 1);

    const dealsFiltered = await request('GET', `/api/deals?branch=${encodeURIComponent(activeCustomName)}`, null, adminTok);
    assert.ok(dealsFiltered.data.data.every((x) => x.branch === activeCustomName));
    assert.ok(dealsFiltered.data.data.some((x) => x.id === dRes.data.data.id));
  });

  await run('5. Branch query filters work across Accounts & HR endpoints', async () => {
    const pbQ = encodeURIComponent(primaryBranch);
    for (const ep of [
      `/api/accounts/dashboard?branch=${pbQ}`,
      `/api/accounts/sales?branch=${pbQ}`,
      `/api/accounts/expenses?branch=${pbQ}`,
      `/api/accounts/inward-expenses?branch=${pbQ}`,
      `/api/accounts/emi?branch=${pbQ}`,
      `/api/accounts/credit-notes?branch=${pbQ}`,
      `/api/accounts/assets?branch=${pbQ}`,
      `/api/accounts/adjustment-entry?branch=${pbQ}`,
      `/api/accounts/reports/balance-sheet?branch=${pbQ}`,
      `/api/accounts/reports/profit-loss?branch=${pbQ}`,
      `/api/accounts/reports/trial-balance?branch=${pbQ}`,
      `/api/accounts/reports/general-ledger?branch=${pbQ}`,
      `/api/staff?branch=${pbQ}`,
      `/api/hr/staff-attendance?branch=${pbQ}`,
      `/api/hr/leave?branch=${pbQ}`,
      `/api/hr/payroll?branch=${pbQ}`,
      `/api/hr/offer-letters?branch=${pbQ}`
    ]) {
      const r = await request('GET', ep, null, adminTok);
      assert.equal(r.status, 200, `Expected 200 on GET ${ep}, got ${r.status}`);
    }
  });

  await run('6. Branch rename cascades across CRM models (Client, Propagation, Invoice, Deal, Task, Sequence, Ticket)', async () => {
    const ren = await request('PUT', `/api/hr/branches/${customBranchId}`, { name: renamedCustomName }, adminTok);
    assert.equal(ren.status, 200, `Rename failed: ${JSON.stringify(ren.data)}`);

    const cCheck = await request('GET', `/api/clients?branch=${encodeURIComponent(renamedCustomName)}`, null, adminTok);
    assert.equal(cCheck.data.data.length, 1, 'Client branch updated on rename');

    const pCheck = await request('GET', `/api/propagations?branch=${encodeURIComponent(renamedCustomName)}`, null, adminTok);
    assert.equal(pCheck.data.data.length, 1, 'Propagation branch updated on rename');

    const iCheck = await request('GET', `/api/invoices?branch=${encodeURIComponent(renamedCustomName)}`, null, adminTok);
    assert.equal(iCheck.data.data.length, 1, 'Invoice branch updated on rename');

    const dCheck = await request('GET', `/api/deals?branch=${encodeURIComponent(renamedCustomName)}`, null, adminTok);
    assert.equal(dCheck.data.data.length, 1, 'Deal branch updated on rename');

    const tCheck = await request('GET', `/api/calendar/tasks?branch=${encodeURIComponent(renamedCustomName)}`, null, adminTok);
    assert.equal(tCheck.data.data.length, 1, 'CalendarTask branch updated on rename');

    const sCheck = await request('GET', `/api/outreach/sequences?branch=${encodeURIComponent(renamedCustomName)}`, null, adminTok);
    assert.equal(sCheck.data.data.length, 1, 'OutreachSequence branch updated on rename');

    const tkCheck = await request('GET', `/api/support/tickets?branch=${encodeURIComponent(renamedCustomName)}`, null, adminTok);
    assert.equal(tkCheck.data.data.length, 1, 'SupportTicket branch updated on rename');
  });

  await run('7. Playbooks, Profile, HR Staff/Masters/Payroll/Offers enforce strict active-branch validation & filtering', async () => {
    // Playbooks filter & update validation (use existing or temporary playbook)
    let pbListInit = await request('GET', '/api/playbooks', null, adminTok);
    let pbTargetId = pbListInit.data?.data?.[0]?.id;
    let tempPbCreated = false;
    if (!pbTargetId) {
      const { Playbook } = await import('../src/models/Workspace.js');
      pbTargetId = `pb_${stamp}`;
      await Playbook.create({ id: pbTargetId, title: `Temp Playbook ${stamp}`, tag: 'Test', branch: 'All Branches' });
      tempPbCreated = true;
    }
    const pbBad = await request('PATCH', `/api/playbooks/${pbTargetId}`, { branch: tempBranchName }, adminTok);
    assert.equal(pbBad.status, 400, 'Playbook PATCH rejects inactive branch');

    const pbUnknown = await request('PATCH', `/api/playbooks/${pbTargetId}`, { branch: 'NonExistentBranch_999' }, adminTok);
    assert.equal(pbUnknown.status, 400, 'Playbook PATCH rejects unknown branch');

    const pbOrigRes = await request('GET', `/api/playbooks?branch=${encodeURIComponent(primaryBranch)}`, null, adminTok);
    assert.equal(pbOrigRes.status, 200);
    assert.ok(pbOrigRes.data.data.some((b) => b.id === pbTargetId || b.branch === 'All Branches'));
    if (tempPbCreated) {
      const { Playbook } = await import('../src/models/Workspace.js');
      await Playbook.deleteOne({ id: pbTargetId });
    }

    // Profile (/api/auth/profile) rejects inactive/unknown/All Branches and persists active branch
    const meRes = await request('GET', '/api/auth/me', null, adminTok);
    assert.equal(meRes.status, 200);
    const origUser = meRes.data.user;

    const profBad = await request('PUT', '/api/auth/profile', {
      name: origUser.name, username: origUser.username, email: origUser.email, branch: tempBranchName
    }, adminTok);
    assert.equal(profBad.status, 400, 'Profile PUT rejects inactive branch');

    const profAll = await request('PUT', '/api/auth/profile', {
      name: origUser.name, username: origUser.username, email: origUser.email, branch: 'All Branches'
    }, adminTok);
    assert.equal(profAll.status, 400, 'Profile PUT rejects All Branches as home branch');

    const profOk = await request('PUT', '/api/auth/profile', {
      name: origUser.name, username: origUser.username, email: origUser.email, branch: altBranch
    }, adminTok);
    assert.equal(profOk.status, 200);
    assert.equal(profOk.data.user.branch, altBranch);

    await request('PUT', '/api/auth/profile', {
      name: origUser.name, username: origUser.username, email: origUser.email, branch: origUser.branch || primaryBranch
    }, adminTok);

    // HR strict branch validation (reject inactive & unknown branches across Staff, Shift, LeaveType, Offer, Payroll)
    const hrBadStaff = await request('POST', '/api/staff', {
      firstName: 'Invalid', branch: tempBranchName, joiningDate: '2026-12-01'
    }, adminTok);
    assert.equal(hrBadStaff.status, 400, 'POST /api/staff rejects inactive branch');

    const hrBadShift = await request('POST', '/api/hr/shifts', {
      name: `BadShift-${stamp}`, branch: tempBranchName
    }, adminTok);
    assert.equal(hrBadShift.status, 400, 'POST /api/hr/shifts rejects inactive branch');

    const hrOkShift = await request('POST', '/api/hr/shifts', {
      name: `Shift-${stamp}`, branch: altBranch, status: 'Active'
    }, adminTok);
    assert.equal(hrOkShift.status, 201);
    const shiftId = hrOkShift.data.data._id;

    const shiftListAlt = await request('GET', `/api/hr/shifts?branch=${encodeURIComponent(altBranch)}`, null, adminTok);
    assert.equal(shiftListAlt.status, 200);
    assert.ok(shiftListAlt.data.data.some((s) => s._id === shiftId));
    const shiftListBandra = await request('GET', `/api/hr/shifts?branch=${encodeURIComponent(primaryBranch)}`, null, adminTok);
    assert.ok(!shiftListBandra.data.data.some((s) => s._id === shiftId));
    await request('DELETE', `/api/hr/shifts/${shiftId}`, null, adminTok);

    const hrBadOffer = await request('POST', '/api/hr/offer-letters', {
      candidateName: 'X', candidateEmail: 'x@example.com', position: 'Dev', branch: 'MissingBranch', joiningDate: '2026-12-20', ctc: 600000
    }, adminTok);
    assert.equal(hrBadOffer.status, 400, 'POST /api/hr/offer-letters rejects unknown branch');

    const hrBadPayroll = await request('POST', '/api/hr/payroll/run', {
      period: '2026-12', branch: tempBranchName
    }, adminTok);
    assert.equal(hrBadPayroll.status, 400, 'POST /api/hr/payroll/run rejects inactive branch');

    const pbQ = encodeURIComponent(primaryBranch);
    for (const ep of [`/api/hr/shifts?branch=${pbQ}`, `/api/hr/advances?branch=${pbQ}`, `/api/hr/adjustments?branch=${pbQ}`]) {
      const r = await request('GET', ep, null, adminTok);
      assert.equal(r.status, 200, `Expected 200 on ${ep}`);
    }
  });

  await run('8. Accounts modules enforce active-branch validation and scope KPIs by ?branch=', async () => {
    const expBad = await request('POST', '/api/accounts/expenses', {
      name: 'Invalid Exp', category: 'Rent', amount: 1000, date: '2026-12-02', branch: tempBranchName
    }, adminTok);
    assert.equal(expBad.status, 400, 'POST /api/accounts/expenses rejects inactive branch');

    const saleBad = await request('POST', '/api/accounts/sales', {
      customer: 'X', invoiceDate: '2026-12-02', branch: 'MissingBranch', items: [{ productService: 'Tile', quantity: 1, rate: 100 }]
    }, adminTok);
    assert.equal(saleBad.status, 400, 'POST /api/accounts/sales rejects unknown branch');

    const emiBad = await request('POST', '/api/accounts/emi', {
      productName: 'Mac Studio', principal: 50000, emiCount: 6, interestRate: 10, startDate: '2026-12-02', branch: tempBranchName
    }, adminTok);
    assert.equal(emiBad.status, 400, 'POST /api/accounts/emi rejects inactive branch');

    const astBad = await request('POST', '/api/accounts/assets', {
      assetName: 'Forklift', category: 'Equipment', purchaseDate: '2026-12-02', purchaseCost: 25000, branch: 'Atlantis'
    }, adminTok);
    assert.equal(astBad.status, 400, 'POST /api/accounts/assets rejects unknown branch');

    const jvBad = await request('POST', '/api/accounts/adjustment-entry', {
      date: '2026-12-02', narration: 'Bad JV', debitAccount: '5000', creditAccount: '1010', amount: 500, branch: tempBranchName
    }, adminTok);
    assert.equal(jvBad.status, 400, 'POST /api/accounts/adjustment-entry rejects inactive branch');

    // Create two expenses in primaryBranch & altBranch and check branch-scoped KPIs
    const expBRes = await request('POST', '/api/accounts/expenses', {
      name: `ScopeExpB-${stamp}`, category: 'Office Supplies', amount: 1234, date: '2026-12-02', branch: primaryBranch, paymentMode: 'Cash'
    }, adminTok);
    const expARes = await request('POST', '/api/accounts/expenses', {
      name: `ScopeExpA-${stamp}`, category: 'Office Supplies', amount: 5678, date: '2026-12-02', branch: altBranch, paymentMode: 'Cash'
    }, adminTok);
    assert.equal(expBRes.status, 201);
    assert.equal(expARes.status, 201);

    const kpiB = await request('GET', `/api/accounts/expenses?branch=${encodeURIComponent(primaryBranch)}`, null, adminTok);
    const kpiA = await request('GET', `/api/accounts/expenses?branch=${encodeURIComponent(altBranch)}`, null, adminTok);
    const kpiAll = await request('GET', '/api/accounts/expenses', null, adminTok);
    assert.ok(kpiAll.data.kpis.totalExpenses >= kpiB.data.kpis.totalExpenses + kpiA.data.kpis.totalExpenses - 0.01);
    assert.ok(kpiB.data.data.every((e) => e.branch === primaryBranch));
    assert.ok(kpiA.data.data.every((e) => e.branch === altBranch));

    await request('DELETE', `/api/accounts/expenses/${expBRes.data.data._id}`, null, adminTok);
    await request('DELETE', `/api/accounts/expenses/${expARes.data.data._id}`, null, adminTok);
  });

  await run('9. Roles & Access (/api/roles) enforces active-branch validation, branch filtering, and branch rename cascade', async () => {
    const roleBadInact = await request('POST', '/api/roles', {
      name: `BadInactRole-${stamp}`,
      branches: [tempBranchName],
      allowedPages: ['/today']
    }, adminTok);
    assert.equal(roleBadInact.status, 400, 'POST /api/roles rejects inactive branch');

    const roleBadUnknown = await request('POST', '/api/roles', {
      name: `BadUnkRole-${stamp}`,
      branches: ['MissingBranch999'],
      allowedPages: ['/today']
    }, adminTok);
    assert.equal(roleBadUnknown.status, 400, 'POST /api/roles rejects unknown branch');

    const roleEmptyBr = await request('POST', '/api/roles', {
      name: `EmptyBrRole-${stamp}`,
      branches: [],
      allowedPages: ['/today']
    }, adminTok);
    assert.equal(roleEmptyBr.status, 400, 'POST /api/roles rejects empty branches array');

    const roleBandra = await request('POST', '/api/roles', {
      name: `BandraAuditor-${stamp}`,
      branches: [primaryBranch],
      allowedPages: ['/today', '/accounts', '/profile']
    }, adminTok);
    assert.equal(roleBandra.status, 201, `POST /api/roles with valid branch failed: ${JSON.stringify(roleBandra.data)}`);
    const roleBandraId = roleBandra.data.data._id;
    assert.deepEqual(roleBandra.data.data.branches, [primaryBranch]);

    const roleRenamedBr = await request('POST', '/api/roles', {
      name: `CustomBranchRole-${stamp}`,
      branches: [renamedCustomName],
      allowedPages: ['/today', '/deals', '/profile']
    }, adminTok);
    assert.equal(roleRenamedBr.status, 201);
    const roleCustomId = roleRenamedBr.data.data._id;

    // Filter by primaryBranch -> includes BandraAuditor + All Branches system roles, excludes CustomBranchRole
    const listBandra = await request('GET', `/api/roles?branch=${encodeURIComponent(primaryBranch)}`, null, adminTok);
    assert.equal(listBandra.status, 200);
    assert.ok(Array.isArray(listBandra.data.branchCatalog) && listBandra.data.branchCatalog.length >= 2);
    assert.ok(listBandra.data.data.some((r) => r._id === roleBandraId));
    assert.ok(!listBandra.data.data.some((r) => r._id === roleCustomId));

    // Filter by altBranch -> excludes both BandraAuditor and CustomBranchRole, includes All Branches system roles
    const listAlt = await request('GET', `/api/roles?branch=${encodeURIComponent(altBranch)}`, null, adminTok);
    assert.equal(listAlt.status, 200);
    assert.ok(!listAlt.data.data.some((r) => r._id === roleBandraId));
    assert.ok(listAlt.data.data.some((r) => r.slug === 'admin'));

    // Admin role branches stay locked to ['All Branches']
    const admUpd = await request('PUT', '/api/roles/admin', { branches: [primaryBranch] }, adminTok);
    assert.equal(admUpd.status, 200);
    assert.deepEqual(admUpd.data.data.branches, ['All Branches']);

    // Branch rename cascades into Role.branches
    const renAgain = await request('PUT', `/api/hr/branches/${customBranchId}`, { name: `${renamedCustomName}-2` }, adminTok);
    assert.equal(renAgain.status, 200);
    const roleCheck = await request('GET', `/api/roles/${roleCustomId}`, null, adminTok);
    assert.equal(roleCheck.status, 200);
    assert.deepEqual(roleCheck.data.data.branches, [`${renamedCustomName}-2`]);

    await request('DELETE', `/api/roles/${roleBandraId}`, null, adminTok);
    await request('DELETE', `/api/roles/${roleCustomId}`, null, adminTok);
  });

  console.log(`\nALL ${results.length} GLOBAL BRANCH VALIDATION TESTS PASSED.`);
} finally {
  if (adminTok) {
    for (const id of cleanup.invoices) await request('DELETE', `/api/invoices/${id}`, null, adminTok).catch(() => {});
    for (const id of cleanup.propagations) await request('DELETE', `/api/propagations/${id}`, null, adminTok).catch(() => {});
    for (const id of cleanup.clients) await request('DELETE', `/api/clients/${id}`, null, adminTok).catch(() => {});
    for (const id of cleanup.deals) await request('DELETE', `/api/deals/${id}`, null, adminTok).catch(() => {});
    for (const id of cleanup.tasks) await request('DELETE', `/api/calendar/tasks/${id}`, null, adminTok).catch(() => {});
    for (const id of cleanup.sequences) await request('DELETE', `/api/outreach/sequences/${id}`, null, adminTok).catch(() => {});
    for (const id of cleanup.templates) await request('DELETE', `/api/outreach/templates/${id}`, null, adminTok).catch(() => {});
    for (const id of cleanup.tickets) await request('DELETE', `/api/support/tickets/${id}`, null, adminTok).catch(() => {});
    for (const id of cleanup.branches) await request('DELETE', `/api/hr/branches/${id}`, null, adminTok).catch(() => {});
  }
  await server?.close();
  await disconnectDB();
}
