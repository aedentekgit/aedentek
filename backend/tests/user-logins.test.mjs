/**
 * Portal Login Accounts (/api/hr/logins) Integration Tests
 * Verifies Super Admin CRUD, Password Reset + Session Rotation, Branch Admin Scoping,
 * Privilege Escalation Prevention, Own-Only User Scoping, and Self-Protection Guards.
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
const { seedHrData } = await import('../src/utils/seedHr.js');
const { default: User } = await import('../src/models/User.js');
const { default: Role } = await import('../src/models/Role.js');

const PORT = 5099;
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

const cleanup = { users: [], roles: [] };

async function runTests() {
  console.log('--- STARTING PORTAL LOGIN ACCOUNTS INTEGRATION TESTS ---');
  await connectDB();
  await seedUserData();
  await seedHrData();
  await seedRoles();

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(PORT, resolve));
  console.log(`[TEST-SERVER] Listening on ${BASE_URL}`);

  const stamp = Date.now();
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
    const admRes = await request('POST', '/api/auth/login', { identifier: 'admin@tessly.local', password: 'password123' });
    assert.equal(admRes.status, 200);
    const adminTok = admRes.data.token;
    const adminId = admRes.data.user.id;
    const optRes = await request('GET', '/api/hr/branches/options', null, adminTok);
    const altBranch = (optRes.data.data || []).find((b) => b && b.toLowerCase() !== 'bandra') || 'Chennai';

    let createdLoginId = '';
    const testUser = `login_test_${stamp}`;
    const initPw = 'InitPass@123';
    const nextPw = 'ResetPass@456';

    await test('1. Super Admin can list all logins & create a new login account', async () => {
      const list = await request('GET', '/api/hr/logins', null, adminTok);
      assert.equal(list.status, 200);
      assert(Array.isArray(list.data.data) && list.data.data.length > 0);
      assert.equal(list.data.data[0].password, undefined, 'Password hash must never leak');
      assert.equal(list.data.data[0].authKey, undefined, 'authKey secret must never leak');

      const cr = await request('POST', '/api/hr/logins', {
        name: `Login Tester ${stamp}`,
        username: testUser,
        email: `${testUser}@example.com`,
        password: initPw,
        accessLevel: 'Staff',
        branch: altBranch
      }, adminTok);
      assert.equal(cr.status, 201, `Create failed: ${JSON.stringify(cr.data)}`);
      createdLoginId = cr.data.data._id;
      cleanup.users.push(createdLoginId);

      const userLogin = await request('POST', '/api/auth/login', { identifier: testUser, password: initPw });
      assert.equal(userLogin.status, 200, 'Newly created login must authenticate immediately');
    });

    await test('2. Password reset via PUT /api/hr/logins/:id rotates authKey and enables new password', async () => {
      const oldLogin = await request('POST', '/api/auth/login', { identifier: testUser, password: initPw });
      assert.equal(oldLogin.status, 200);
      const oldTok = oldLogin.data.token;

      const upd = await request('PUT', `/api/hr/logins/${createdLoginId}`, {
        password: nextPw
      }, adminTok);
      assert.equal(upd.status, 200);

      const verifyOld = await request('GET', '/api/auth/verify', null, oldTok);
      assert.equal(verifyOld.status, 401, 'Old JWT must be invalidated after password reset');

      const newLogin = await request('POST', '/api/auth/login', { identifier: testUser, password: nextPw });
      assert.equal(newLogin.status, 200, 'New password must authenticate');
    });

    await test('3. Toggle active blocks login/JWT immediately & self-deactivation/deletion is rejected', async () => {
      const selfToggle = await request('PATCH', `/api/hr/logins/${adminId}/toggle-active`, {}, adminTok);
      assert.equal(selfToggle.status, 400, 'Self-deactivation must return 400');

      const selfDel = await request('DELETE', `/api/hr/logins/${adminId}`, null, adminTok);
      assert.equal(selfDel.status, 400, 'Self-deletion must return 400');

      const off = await request('PATCH', `/api/hr/logins/${createdLoginId}/toggle-active`, {}, adminTok);
      assert.equal(off.status, 200);
      assert.equal(off.data.data.active, false);

      const blockedLogin = await request('POST', '/api/auth/login', { identifier: testUser, password: nextPw });
      assert.equal(blockedLogin.status, 403, 'Deactivated login must fail sign-in with 403');

      const on = await request('PATCH', `/api/hr/logins/${createdLoginId}/toggle-active`, {}, adminTok);
      assert.equal(on.status, 200);
      assert.equal(on.data.data.active, true);
    });

    await test('4. Branch Admin is isolated to own branch and blocked from Admin/cross-branch logins', async () => {
      const baUser = await User.create({
        username: `ba_log_${stamp}`,
        email: `ba_log_${stamp}@example.com`,
        name: 'Branch Admin Logins',
        password: initPw,
        role: 'Branch Admin',
        accessLevel: 'Branch Admin',
        branch: 'Bandra',
        active: true
      });
      cleanup.users.push(baUser._id);

      const baTok = (await request('POST', '/api/auth/login', { identifier: baUser.username, password: initPw })).data.token;

      const list = await request('GET', '/api/hr/logins', null, baTok);
      assert.equal(list.status, 200);
      const usernames = (list.data.data || []).map((u) => u.username);
      assert(!usernames.includes(testUser), `Branch Admin (Bandra) must NOT see ${altBranch} login`);

      const crossBranchCreate = await request('POST', '/api/hr/logins', {
        name: 'Blocked Cross',
        username: `cross_${stamp}`,
        password: initPw,
        accessLevel: 'Staff',
        branch: altBranch
      }, baTok);
      assert.equal(crossBranchCreate.status, 403, `Branch Admin blocked from creating login in ${altBranch}`);

      const adminEsc = await request('POST', '/api/hr/logins', {
        name: 'Blocked Admin',
        username: `adm_esc_${stamp}`,
        password: initPw,
        accessLevel: 'Admin',
        branch: 'Bandra'
      }, baTok);
      assert.equal(adminEsc.status, 403, 'Branch Admin blocked from creating Admin login');

      const editAdmin = await request('PUT', `/api/hr/logins/${adminId}`, { name: 'Hacked' }, baTok);
      assert.equal(editAdmin.status, 403, 'Branch Admin blocked from editing Admin account');
    });

    await test('5. Own-Only /hr/logins restricts user to self account without create/delete/role elevation', async () => {
      const rName = `OwnLoginRole_${stamp}`;
      const rRes = await request('POST', '/api/roles', {
        name: rName,
        accessScope: 'branch',
        branches: ['Bandra'],
        access: {
          '/hr/logins': { view: true, edit: true, delete: false, own: true }
        }
      }, adminTok);
      assert.equal(rRes.status, 201);
      cleanup.roles.push(rRes.data.data._id);

      const ownU = await User.create({
        username: `own_u_${stamp}`,
        email: `own_u_${stamp}@example.com`,
        name: 'Own Login User',
        password: initPw,
        role: rName,
        accessLevel: rName,
        branch: 'Bandra',
        active: true
      });
      cleanup.users.push(ownU._id);

      const ownTok = (await request('POST', '/api/auth/login', { identifier: ownU.username, password: initPw })).data.token;

      const list = await request('GET', '/api/hr/logins', null, ownTok);
      assert.equal(list.status, 200);
      assert.equal(list.data.isOwnOnly, true);
      assert.equal(list.data.data.length, 1);
      assert.equal(list.data.data[0].username, ownU.username);

      const createBlocked = await request('POST', '/api/hr/logins', {
        name: 'Nope',
        username: `nope_${stamp}`,
        password: initPw,
        accessLevel: 'Staff',
        branch: 'Bandra'
      }, ownTok);
      assert.equal(createBlocked.status, 403);

      const roleEscalation = await request('PUT', `/api/hr/logins/${ownU._id}`, {
        accessLevel: 'Admin'
      }, ownTok);
      assert.equal(roleEscalation.status, 403, 'Own-Only user cannot elevate own role');

      const selfPasswordChange = await request('PUT', `/api/hr/logins/${ownU._id}`, {
        name: 'Own Login Updated',
        password: nextPw
      }, ownTok);
      assert.equal(selfPasswordChange.status, 200, 'Own-Only user can update own profile & password');
    });

    await test('6. Super Admin can delete created login account', async () => {
      const del = await request('DELETE', `/api/hr/logins/${createdLoginId}`, null, adminTok);
      assert.equal(del.status, 200);
      cleanup.users = cleanup.users.filter((id) => String(id) !== String(createdLoginId));
    });

    console.log('\n======================================================');
    console.log(`ALL PORTAL LOGIN ACCOUNTS TESTS PASSED (${passed}/${total})`);
    console.log('======================================================\n');
  } finally {
    if (cleanup.users.length) await User.deleteMany({ _id: { $in: cleanup.users } }).catch(() => {});
    if (cleanup.roles.length) await Role.deleteMany({ _id: { $in: cleanup.roles } }).catch(() => {});
    if (server) await new Promise((r) => server.close(r));
    await disconnectDB();
  }
}

runTests().catch((err) => {
  console.error('USER LOGINS TESTS FAILED:', err);
  process.exit(1);
});
