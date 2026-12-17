/**
 * Full RBAC Matrix, Branch Scope, Own-Only, Privilege Ceiling & Super Admin vs Branch Admin Integration Tests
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
process.env.PORT = '5098';

const { default: app } = await import('../src/server.js');
const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { seedRoles } = await import('../src/controllers/roleController.js');
const { seedUserData } = await import('../src/utils/seedUsers.js');
const { seedHrData } = await import('../src/utils/seedHr.js');
const { default: User } = await import('../src/models/User.js');
const { default: Role } = await import('../src/models/Role.js');
const { default: Client } = await import('../src/models/Client.js');
const { Deal } = await import('../src/models/Workspace.js');

const PORT = 5098;
const BASE_URL = `http://localhost:${PORT}`;
let server;

function request(method, reqPath, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(reqPath, BASE_URL);
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const req = http.request(url, { method, headers }, (res) => {
      let raw = '';
      res.on('data', (c) => (raw += c));
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, ok: res.statusCode >= 200 && res.statusCode < 300, data: JSON.parse(raw) });
        } catch {
          resolve({ status: res.statusCode, ok: false, raw });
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
  return res;
}

const cleanup = {
  users: [],
  roles: [],
  clients: [],
  deals: []
};

async function runTests() {
  console.log('--- STARTING FULL RBAC MATRIX INTEGRATION TESTS ---');
  await connectDB();
  await seedUserData();
  await seedHrData();
  await seedRoles();

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(PORT, resolve));
  console.log(`[TEST-SERVER] Listening on ${BASE_URL}`);

  const stamp = Date.now();
  const pw = 'TestPass@123';
  let passed = 0;
  let total = 0;

  async function test(name, fn) {
    total++;
    try {
      await fn();
      passed++;
      console.log(`✓ [PASS] ${name}`);
    } catch (err) {
      console.error(`✗ [FAIL] ${name}: ${err.message}`);
      throw err;
    }
  }

  try {
    const adminLogin = await loginAs('admin@tessly.local', 'password123');
    assert.equal(adminLogin.status, 200, 'Admin login must succeed');
    const adminTok = adminLogin.data.token || adminLogin.data.authKey;
    assert.equal(adminLogin.data.user.isSuperAdmin, true, 'Admin must have isSuperAdmin=true');
    const optRes = await request('GET', '/api/hr/branches/options', null, adminTok);
    const branchesList = Array.isArray(optRes.data?.data) ? optRes.data.data : [];
    const primaryBranch = branchesList.find((b) => /^bandra$/i.test(b)) || branchesList[0] || 'Bandra';
    const altBranch = branchesList.find((b) => b.toLowerCase() !== primaryBranch.toLowerCase()) || 'Chennai';

    // Create Super Admin test client & deal in two distinct active branches
    const andheriClient = await request('POST', '/api/clients', {
      company: `RBAC AltBranch Co ${stamp}`,
      name: 'AltBranch Owner',
      email: `altbr.${stamp}@example.com`,
      phone: '9820011101',
      category: 'Enterprise',
      branch: altBranch
    }, adminTok);
    assert.equal(andheriClient.status, 201);
    cleanup.clients.push(andheriClient.data.data._id);

    const bandraClient = await request('POST', '/api/clients', {
      company: `RBAC Bandra Co ${stamp}`,
      name: 'Bandra Owner',
      email: `bandra.${stamp}@example.com`,
      phone: '9820011102',
      category: 'Enterprise',
      branch: 'Bandra'
    }, adminTok);
    assert.equal(bandraClient.status, 201);
    cleanup.clients.push(bandraClient.data.data._id);

    // 1. Seeded Role Blueprints & Catalog Metadata
    await test('1. GET /api/roles returns seeded blueprints (Admin, Branch Admin, Manager, Staff, Accountant) + RBAC catalog metadata', async () => {
      const res = await request('GET', '/api/roles', null, adminTok);
      assert.equal(res.status, 200);
      assert.equal(res.data.success, true);
      const keys = new Set((res.data.data || []).map((r) => r.key || r.slug));
      assert(keys.has('admin'), 'Missing admin role');
      assert(keys.has('branchadmin'), 'Missing branchadmin role');
      assert(keys.has('manager'), 'Missing manager role');
      assert(keys.has('staff'), 'Missing staff role');
      assert(keys.has('accountant'), 'Missing accountant role');
      assert(Array.isArray(res.data.ownScopablePages) && res.data.ownScopablePages.includes('/deals'), 'Expected ownScopablePages metadata');
      assert(Array.isArray(res.data.readOnlyPages) && res.data.readOnlyPages.includes('/today'), 'Expected readOnlyPages metadata');
      assert(Array.isArray(res.data.sharedMasterPages) && res.data.sharedMasterPages.includes('/hr/branches'), 'Expected sharedMasterPages metadata');
      assert(Array.isArray(res.data.adminOnlyPages) && res.data.adminOnlyPages.includes('/hr/roles'), 'Expected adminOnlyPages metadata');
    });

    // 2. Super Admin vs Branch Admin
    await test('2. Branch Admin gets branch-scoped full access excluding /settings, /hr/roles, and Shared Master writes', async () => {
      const u = await User.create({
        username: `ba_${stamp}`,
        email: `ba_${stamp}@example.com`,
        name: 'Branch Admin Tester',
        password: pw,
        role: 'Branch Admin',
        accessLevel: 'Branch Admin',
        branch: 'Bandra',
        active: true
      });
      cleanup.users.push(u._id);

      const baLogin = await loginAs(u.username, pw);
      assert.equal(baLogin.status, 200, `Branch Admin login failed: ${JSON.stringify(baLogin.data)}`);
      const baTok = baLogin.data.token || baLogin.data.authKey;
      assert.equal(baLogin.data.user.isSuperAdmin, false, 'Branch Admin must NOT be isSuperAdmin');
      assert.equal(baLogin.data.user.roleKey, 'branchadmin');
      assert.deepEqual(baLogin.data.user.allowedBranches, ['Bandra']);

      // Allowed operational & HR/Accounts routes within branch
      const clRes = await request('GET', `/api/clients?q=${encodeURIComponent(stamp)}`, null, baTok);
      assert.equal(clRes.status, 200);
      const companies = (clRes.data.data || []).map((c) => c.company);
      assert(companies.includes(`RBAC Bandra Co ${stamp}`), 'Branch Admin sees own branch client');
      assert(!companies.includes(`RBAC AltBranch Co ${stamp}`), 'Branch Admin must NOT see other branch client');

      const accRes = await request('GET', '/api/accounts/dashboard', null, baTok);
      assert.equal(accRes.status, 200, 'Branch Admin allowed on accounts');

      const payRes = await request('GET', '/api/hr/payroll', null, baTok);
      assert.equal(payRes.status, 200, 'Branch Admin allowed on payroll');

      // Blocked from Super-Admin-only endpoints
      const rolesRes = await request('GET', '/api/roles', null, baTok);
      assert.equal(rolesRes.status, 403, 'Branch Admin blocked from /api/roles');

      const setReadSmtp = await request('GET', '/api/settings/smtp', null, baTok);
      assert.equal(setReadSmtp.status, 403, 'Branch Admin blocked from non-shared settings section');

      const setWriteRes = await request('PUT', '/api/settings', { theme: { primary: '#123456' } }, baTok);
      assert.equal(setWriteRes.status, 403, 'Branch Admin blocked from settings write');

      const brWriteRes = await request('POST', '/api/hr/branches', { name: `ForbiddenBr-${stamp}`, code: 'FB1' }, baTok);
      assert.equal(brWriteRes.status, 403, 'Branch Admin blocked from Shared Master branch write');

      const ltWriteRes = await request('POST', '/api/hr/leave-types', { name: `ForbiddenLT-${stamp}`, daysPerYear: 5 }, baTok);
      assert.equal(ltWriteRes.status, 403, 'Branch Admin blocked from Shared Master leave-type write');
    });

    // 3. Inactive role immediate rejection (403 ROLE_INACTIVE)
    await test('3. Inactive custom role blocks both login and active JWTs with 403 ROLE_INACTIVE', async () => {
      const rName = `TempToggleRole_${stamp}`;
      const rCreate = await request('POST', '/api/roles', {
        name: rName,
        accessScope: 'global',
        branches: ['All Branches'],
        access: { '/clients': { view: true, edit: false, delete: false, own: false } }
      }, adminTok);
      assert.equal(rCreate.status, 201, `Role create failed: ${JSON.stringify(rCreate.data)}`);
      const roleId = rCreate.data.data._id;
      cleanup.roles.push(roleId);

      const u = await User.create({
        username: `inact_${stamp}`,
        email: `inact_${stamp}@example.com`,
        name: 'Toggle User',
        password: pw,
        role: rName,
        accessLevel: rName,
        branch: altBranch,
        active: true
      });
      cleanup.users.push(u._id);

      const login1 = await loginAs(u.username, pw);
      assert.equal(login1.status, 200);
      const tok = login1.data.token || login1.data.authKey;

      const toggleOff = await request('PATCH', `/api/roles/${roleId}/toggle-active`, {}, adminTok);
      assert.equal(toggleOff.status, 200);
      assert.equal(toggleOff.data.data.isActive, false);

      // Existing JWT immediately rejected
      const verifyBlocked = await request('GET', '/api/clients', null, tok);
      assert.equal(verifyBlocked.status, 403);
      assert.equal(verifyBlocked.data.code, 'ROLE_INACTIVE');

      // New login blocked
      const login2 = await loginAs(u.username, pw);
      assert.equal(login2.status, 403);
      assert.equal(login2.data.code, 'ROLE_INACTIVE');

      // Toggle back ON restores login
      const toggleOn = await request('PATCH', `/api/roles/${roleId}/toggle-active`, {}, adminTok);
      assert.equal(toggleOn.status, 200);
      assert.equal(toggleOn.data.data.isActive, true);
      const login3 = await loginAs(u.username, pw);
      assert.equal(login3.status, 200);
    });

    // 4. Explicit per-page override wins over hasFullAccess: true + View-Only enforcement
    await test('4. Explicit per-page access overrides hasFullAccess: true and enforces View/Edit/Delete', async () => {
      const rName = `FullOverrideRole_${stamp}`;
      const rCreate = await request('POST', '/api/roles', {
        name: rName,
        accessScope: 'global',
        branches: ['All Branches'],
        hasFullAccess: true,
        access: {
          '/today': { view: true, edit: true, delete: true, own: false }, // Read-only page should strip edit/delete
          '/accounts': { view: false, edit: false, delete: false },      // Explicit deny must override hasFullAccess
          '/clients': { view: true, edit: false, delete: false, own: false },
          '/deals': { view: true, edit: false, delete: false, own: false }
        }
      }, adminTok);
      assert.equal(rCreate.status, 201, `Create failed: ${JSON.stringify(rCreate.data)}`);
      const savedRole = rCreate.data.data;
      cleanup.roles.push(savedRole._id);

      assert.equal(savedRole.access['/today'].edit, false, 'Read-only /today cannot retain edit');
      assert.equal(savedRole.access['/today'].delete, false, 'Read-only /today cannot retain delete');

      const u = await User.create({
        username: `ovr_${stamp}`,
        email: `ovr_${stamp}@example.com`,
        name: 'Override Tester',
        password: pw,
        role: rName,
        accessLevel: rName,
        branch: altBranch,
        active: true
      });
      cleanup.users.push(u._id);

      const tok = (await loginAs(u.username, pw)).data.token;

      const accBlocked = await request('GET', '/api/accounts/dashboard', null, tok);
      assert.equal(accBlocked.status, 403, 'Explicit /accounts view:false must override hasFullAccess:true');

      const clView = await request('GET', '/api/clients', null, tok);
      assert.equal(clView.status, 200, 'Client view allowed');

      const clCreateBlocked = await request('POST', '/api/clients', { company: 'Denied Co', branch: altBranch }, tok);
      assert.equal(clCreateBlocked.status, 403, 'Client edit:false must block POST /api/clients');

      const clDelBlocked = await request('DELETE', `/api/clients/${andheriClient.data.data._id}`, null, tok);
      assert.equal(clDelBlocked.status, 403, 'Client delete:false must block DELETE /api/clients/:id');

      const dlView = await request('GET', '/api/deals', null, tok);
      assert.equal(dlView.status, 200, 'Deal view allowed');
      const dlPostBlocked = await request('POST', '/api/deals', { title: 'Denied Deal', branch: altBranch, value: 100 }, tok);
      assert.equal(dlPostBlocked.status, 403, 'Deal edit:false must block POST /api/deals');
    });

    // 5. Own-Only Record Scoping (/deals and /clients) within the same branch
    await test('5. Own-Only scoping isolates same-branch Deals and Clients to owner', async () => {
      const rName = `OwnOnlyRep_${stamp}`;
      const rCreate = await request('POST', '/api/roles', {
        name: rName,
        accessScope: 'branch',
        branches: [altBranch],
        branchUniversalAccess: false,
        access: {
          '/today': { view: true, edit: false, delete: false, own: true },
          '/clients': { view: true, edit: true, delete: true, own: true },
          '/deals': { view: true, edit: true, delete: true, own: true }
        }
      }, adminTok);
      assert.equal(rCreate.status, 201);
      const ownRoleId = rCreate.data.data._id;
      cleanup.roles.push(ownRoleId);

      const uA = await User.create({
        username: `ownA_${stamp}`,
        email: `ownA_${stamp}@example.com`,
        name: `Owner Alpha ${stamp}`,
        password: pw,
        role: rName,
        accessLevel: rName,
        branch: altBranch,
        active: true
      });
      const uB = await User.create({
        username: `ownB_${stamp}`,
        email: `ownB_${stamp}@example.com`,
        name: `Owner Beta ${stamp}`,
        password: pw,
        role: rName,
        accessLevel: rName,
        branch: altBranch,
        active: true
      });
      cleanup.users.push(uA._id, uB._id);

      const tokA = (await loginAs(uA.username, pw)).data.token;
      const tokB = (await loginAs(uB.username, pw)).data.token;

      const dA = await request('POST', '/api/deals', { title: `Alpha Deal ${stamp}`, stage: 'qualify', value: 1000, branch: altBranch }, tokA);
      const dB = await request('POST', '/api/deals', { title: `Beta Deal ${stamp}`, stage: 'qualify', value: 2000, branch: altBranch }, tokB);
      assert.equal(dA.status, 201);
      assert.equal(dB.status, 201);
      cleanup.deals.push(dA.data.data._id, dB.data.data._id);

      const cA = await request('POST', '/api/clients', { company: `Alpha Client ${stamp}`, name: `Alpha Contact`, phone: '9820012301', category: 'Enterprise', branch: altBranch, email: `a${stamp}@ex.com` }, tokA);
      const cB = await request('POST', '/api/clients', { company: `Beta Client ${stamp}`, name: `Beta Contact`, phone: '9820012302', category: 'Enterprise', branch: altBranch, email: `b${stamp}@ex.com` }, tokB);
      assert.equal(cA.status, 201, `cA failed: ${JSON.stringify(cA.data)}`);
      assert.equal(cB.status, 201, `cB failed: ${JSON.stringify(cB.data)}`);
      cleanup.clients.push(cA.data.data._id, cB.data.data._id);

      // User A lists deals -> sees ONLY Alpha Deal, not Beta Deal
      const listDealsA = await request('GET', `/api/deals?q=${stamp}`, null, tokA);
      assert.equal(listDealsA.status, 200);
      const titlesA = (listDealsA.data.data || []).map((x) => x.title);
      assert(titlesA.includes(`Alpha Deal ${stamp}`), 'User A must see own deal');
      assert(!titlesA.includes(`Beta Deal ${stamp}`), 'User A must NOT see User B deal when own:true');

      // User A direct access to User B's deal is 403
      const getDealB = await request('GET', `/api/deals/${dB.data.data.id}`, null, tokA);
      assert.equal(getDealB.status, 403, 'Direct GET on another owner deal must be 403');
      const delDealB = await request('DELETE', `/api/deals/${dB.data.data.id}`, null, tokA);
      assert.equal(delDealB.status, 403, 'Direct DELETE on another owner deal must be 403');

      // User A lists clients -> sees ONLY Alpha Client, not Beta Client
      const listClA = await request('GET', `/api/clients?q=${stamp}`, null, tokA);
      assert.equal(listClA.status, 200);
      const companiesA = (listClA.data.data || []).map((x) => x.company);
      assert(companiesA.includes(`Alpha Client ${stamp}`), 'User A must see own client');
      assert(!companiesA.includes(`Beta Client ${stamp}`), 'User A must NOT see User B client when own:true');

      // User A direct access to User B's client is 403
      const getClientB = await request('GET', `/api/clients/${cB.data.data._id}`, null, tokA);
      assert.equal(getClientB.status, 403, 'Direct GET on another owner client must be 403');

      // Turning own:false on /deals & /clients opens full branch visibility
      const upd = await request('PUT', `/api/roles/${ownRoleId}`, {
        branchUniversalAccess: true,
        access: {
          '/today': { view: true, edit: false, delete: false, own: false },
          '/clients': { view: true, edit: true, delete: true, own: false },
          '/deals': { view: true, edit: true, delete: true, own: false }
        }
      }, adminTok);
      assert.equal(upd.status, 200);

      const tokA2 = (await loginAs(uA.username, pw)).data.token;
      const listDealsAfter = await request('GET', `/api/deals?q=${stamp}`, null, tokA2);
      const titlesAfter = (listDealsAfter.data.data || []).map((x) => x.title);
      assert(titlesAfter.includes(`Alpha Deal ${stamp}`) && titlesAfter.includes(`Beta Deal ${stamp}`), 'With own:false User A sees full branch deals');
    });

    // 6. Privilege Ceilings & System Lockout Protection
    await test('6. Privilege ceilings block reserved role names, root Admin lockout, and system role deletion', async () => {
      const reservedRes = await request('POST', '/api/roles', {
        name: 'Super Admin',
        branches: ['All Branches'],
        allowedPages: ['/today']
      }, adminTok);
      assert.equal(reservedRes.status, 400, 'Reserved role name Super Admin must be rejected');

      const rolesRes = await request('GET', '/api/roles', null, adminTok);
      const adminRole = (rolesRes.data.data || []).find((r) => (r.key || r.slug) === 'admin');
      const baRole = (rolesRes.data.data || []).find((r) => (r.key || r.slug) === 'branchadmin');
      assert(adminRole && baRole, 'Root roles must exist');

      const lockRes = await request('PUT', `/api/roles/${adminRole._id}`, {
        access: { '/hr/roles': { view: false, edit: false, delete: false }, '/settings': { view: false, edit: false, delete: false } }
      }, adminTok);
      assert.equal(lockRes.status, 400, 'Removing /hr/roles or /settings from root Admin must fail');

      const deactAdmin = await request('PATCH', `/api/roles/${adminRole._id}/toggle-active`, {}, adminTok);
      assert.equal(deactAdmin.status, 400, 'Deactivating root Admin must fail');

      const delAdmin = await request('DELETE', `/api/roles/${adminRole._id}`, null, adminTok);
      assert(delAdmin.status === 400 || delAdmin.status === 403, `Deleting system role Admin must fail, got ${delAdmin.status}`);

      const delBa = await request('DELETE', `/api/roles/${baRole._id}`, null, adminTok);
      assert(delBa.status === 400 || delBa.status === 403, `Deleting Branch Admin must fail, got ${delBa.status}`);
    });

    // 7. Custom role delete guard (blocked when assigned, allowed when unassigned)
    await test('7. Custom role delete guard blocks deletion when assigned to user and allows once unassigned', async () => {
      const rName = `DeletableGuard_${stamp}`;
      const rCreate = await request('POST', '/api/roles', {
        name: rName,
        accessScope: 'global',
        branches: ['All Branches'],
        access: { '/today': { view: true, edit: false, delete: false } }
      }, adminTok);
      assert.equal(rCreate.status, 201);
      const roleId = rCreate.data.data._id;
      cleanup.roles.push(roleId);

      const u = await User.create({
        username: `delg_${stamp}`,
        email: `delg_${stamp}@example.com`,
        name: 'Delete Guard User',
        password: pw,
        role: rName,
        accessLevel: rName,
        branch: altBranch,
        active: true
      });
      cleanup.users.push(u._id);

      const delBlocked = await request('DELETE', `/api/roles/${roleId}`, null, adminTok);
      assert.equal(delBlocked.status, 409, 'Deleting role with assigned users must return 409');

      await User.deleteOne({ _id: u._id });
      const delOk = await request('DELETE', `/api/roles/${roleId}`, null, adminTok);
      assert.equal(delOk.status, 200, 'Deleting unassigned custom role must succeed');
      cleanup.roles = cleanup.roles.filter((id) => String(id) !== String(roleId));
    });

    console.log('\n======================================================');
    console.log(`ALL FULL RBAC MATRIX TESTS PASSED (${passed}/${total})`);
    console.log('======================================================\n');
  } finally {
    if (cleanup.deals.length) await Deal.deleteMany({ _id: { $in: cleanup.deals } }).catch(() => {});
    if (cleanup.clients.length) await Client.deleteMany({ _id: { $in: cleanup.clients } }).catch(() => {});
    if (cleanup.users.length) await User.deleteMany({ _id: { $in: cleanup.users } }).catch(() => {});
    if (cleanup.roles.length) await Role.deleteMany({ _id: { $in: cleanup.roles } }).catch(() => {});
    if (server) await new Promise((r) => server.close(r));
    await disconnectDB();
  }
}

runTests().catch((err) => {
  console.error('\nRBAC MATRIX TESTS FAILED:', err);
  process.exit(1);
});
