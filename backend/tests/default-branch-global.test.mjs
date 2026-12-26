/**
 * Integration tests verifying dynamic Default Branch resolution:
 *  - GET /api/hr/branches & /api/hr/branches/options reflect active isDefault branch
 *  - Super Admin user with another user.branch still resolves global isDefault branch
 *  - PUT /api/hr/branches/:id/default atomically switches defaultBranch
 *  - Branch-restricted users respect their allowed branches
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
const { default: Branch } = await import('../src/models/Branch.js');
const { default: User } = await import('../src/models/User.js');
const { default: Role } = await import('../src/models/Role.js');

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

const cleanup = { branches: [], users: [], roles: [] };
let origDefaultId = null;

try {
  await connectDB();
  await seedUserData();
  await seedRoles();

  server = http.createServer(app);
  await new Promise((r) => server.listen(PORT, r));

  const stamp = Date.now();
  const prevDef = await Branch.findOne({ isDefault: true }).lean();
  origDefaultId = prevDef ? String(prevDef._id) : null;

  const adm = await req('POST', '/api/auth/login', { identifier: 'admin@tessly.local', password: 'password123' });
  assert.equal(adm.status, 200);
  const admTok = adm.data.token;

  const brA = await req('POST', '/api/hr/branches', { name: `DefA-${stamp}`, code: `DA${String(stamp).slice(-3)}`, status: 'Active' }, admTok);
  const brB = await req('POST', '/api/hr/branches', { name: `DefB-${stamp}`, code: `DB${String(stamp).slice(-3)}`, status: 'Active' }, admTok);
  assert.equal(brA.status, 201);
  assert.equal(brB.status, 201);
  cleanup.branches.push(brA.data.data._id, brB.data.data._id);

  // 1. Set brB as default branch via /default
  const setB = await req('PUT', `/api/hr/branches/${brB.data.data._id}/default`, {}, admTok);
  assert.equal(setB.status, 200);
  const optB = await req('GET', '/api/hr/branches/options', null, admTok);
  assert.equal(optB.status, 200);
  assert.equal(optB.data.defaultBranch, brB.data.data.name);
  const listB = await req('GET', '/api/hr/branches', null, admTok);
  assert.equal(listB.data.defaultBranch, brB.data.data.name);
  console.log('✓ [PASS] 1. Setting default branch updates /api/hr/branches and /options defaultBranch');

  // 2. Super Admin whose User.branch points to brA still resolves global isDefault (brB)
  const saWithBrA = await User.create({
    username: `sa_def_${stamp}`, email: `sadef_${stamp}@ex.com`,
    name: 'SA Branch A', password: 'pw', role: 'Super Admin', branch: brA.data.data.name, active: true
  });
  cleanup.users.push(saWithBrA._id);
  const saTok = generateToken(saWithBrA);
  const saOpts = await req('GET', '/api/hr/branches/options', null, saTok);
  assert.equal(saOpts.data.defaultBranch, brB.data.data.name);
  console.log('✓ [PASS] 2. Super Admin resolves global isDefault branch even if User.branch differs');

  // 3. Switching default to brA atomically flips defaultBranch
  const setA = await req('PUT', `/api/hr/branches/${brA.data.data._id}/default`, {}, admTok);
  assert.equal(setA.status, 200);
  const optA = await req('GET', '/api/hr/branches/options', null, admTok);
  assert.equal(optA.data.defaultBranch, brA.data.data.name);

  // Branch-restricted user on brB keeps brB (not overridden by global brA)
  const mgrB = await User.create({
    username: `mgrb_def_${stamp}`, email: `mgrb_${stamp}@ex.com`,
    name: 'Mgr B', password: 'pw', role: 'Manager', branch: brB.data.data.name, active: true
  });
  cleanup.users.push(mgrB._id);
  const mgrTok = generateToken(mgrB);
  const mgrOpts = await req('GET', '/api/hr/branches/options', null, mgrTok);
  assert.equal(mgrOpts.data.defaultBranch, brB.data.data.name);
  assert.deepEqual(mgrOpts.data.data, [brB.data.data.name]);
  console.log('✓ [PASS] 3. Switching default updates global defaultBranch while keeping branch-restricted isolation');

  // 4. Multi-branch restricted role that includes brA gets brA as defaultBranch
  const multiRole = await req('POST', '/api/roles', {
    name: `DefMulti_${stamp}`, accessScope: 'branch', branches: [brA.data.data.name, brB.data.data.name], status: 'Active'
  }, admTok);
  assert.equal(multiRole.status, 201);
  cleanup.roles.push(multiRole.data.data._id);
  const multiUser = await User.create({
    username: `muser_def_${stamp}`, email: `muser_${stamp}@ex.com`,
    name: 'Multi User', password: 'pw', role: multiRole.data.data.name, branch: '', active: true
  });
  cleanup.users.push(multiUser._id);
  const mOpts = await req('GET', '/api/hr/branches/options', null, generateToken(multiUser));
  assert.equal(mOpts.data.defaultBranch, brA.data.data.name);
  console.log('✓ [PASS] 4. Multi-branch restricted role resolves matching defaultBranch within its allowed branches');
} finally {
  if (origDefaultId) {
    await Branch.updateMany({}, { isDefault: false }).catch(() => {});
    await Branch.updateOne({ _id: origDefaultId }, { $set: { isDefault: true, status: 'Active' } }).catch(() => {});
  }
  await User.deleteMany({ _id: { $in: cleanup.users } }).catch(() => {});
  await Role.deleteMany({ _id: { $in: cleanup.roles } }).catch(() => {});
  await Branch.deleteMany({ _id: { $in: cleanup.branches } }).catch(() => {});
  if (server) server.close();
  await disconnectDB().catch(() => {});
}
