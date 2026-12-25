/**
 * Integration tests verifying branch support across:
 *  1. Service Types (/api/service-types)
 *  2. Project Stages (/api/project-stages)
 *  3. Offer Letter Templates (/api/hr/offer-letter-templates)
 *  4. GST Tax Rates (/api/gst-rates)
 *  5. Invoice Sender & Bank Details Profiles (/api/settings-profiles)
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
const { generateToken } = await import('../src/middleware/rbac.js');
const { default: Branch } = await import('../src/models/Branch.js');
const { default: User } = await import('../src/models/User.js');
const { default: Role } = await import('../src/models/Role.js');
const { default: ServiceType } = await import('../src/models/ServiceType.js');
const { default: ProjectStage } = await import('../src/models/ProjectStage.js');
const { default: OfferLetterTemplate } = await import('../src/models/OfferLetterTemplate.js');
const { GstTaxRate } = await import('../src/models/GstTaxRate.js');
const { SettingsProfile } = await import('../src/models/SettingsProfile.js');

const PORT = 5098;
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

const cleanup = { branches: [], users: [], roles: [], svc: [], stg: [], olt: [], gst: [], prof: [] };

try {
  await connectDB();
  await seedUserData();
  await seedRoles();

  server = http.createServer(app);
  await new Promise((r) => server.listen(PORT, r));

  const stamp = Date.now();
  const adm = await req('POST', '/api/auth/login', { identifier: 'admin@tessly.local', password: 'password123' });
  assert.equal(adm.status, 200);
  const admTok = adm.data.token;

  const brA = await req('POST', '/api/hr/branches', { name: `BrMstA-${stamp}`, code: `MA${String(stamp).slice(-3)}`, status: 'Active' }, admTok);
  const brB = await req('POST', '/api/hr/branches', { name: `BrMstB-${stamp}`, code: `MB${String(stamp).slice(-3)}`, status: 'Active' }, admTok);
  assert.equal(brA.status, 201);
  assert.equal(brB.status, 201);
  const branchA = brA.data.data.name;
  const branchB = brB.data.data.name;
  cleanup.branches.push(brA.data.data._id, brB.data.data._id);

  // Manager locked to branchA
  const mgrUser = await User.create({
    username: `brmgr_${stamp}`, email: `brmgr_${stamp}@ex.com`,
    name: 'Branch A Mgr', password: 'pw', role: 'Manager', branch: branchA, active: true
  });
  cleanup.users.push(mgrUser._id);
  const mgrTok = generateToken(mgrUser);

  // Branch-scoped custom role on Branch A with edit access to GST settings
  const baRole = await req('POST', '/api/roles', {
    name: `FinBrARole_${stamp}`,
    accessScope: 'branch',
    branches: [branchA],
    status: 'Active',
    access: {
      '/finance/settings': { view: true, edit: true, delete: false },
      '/clients/service-types': { view: true, edit: false, delete: false },
      '/clients/project-stages': { view: true, edit: false, delete: false },
      '/hr/offer-letter-templates': { view: true, edit: false, delete: false }
    }
  }, admTok);
  assert.equal(baRole.status, 201, JSON.stringify(baRole.data));
  cleanup.roles.push(baRole.data.data._id);
  const finUser = await User.create({
    username: `brfin_${stamp}`, email: `brfin_${stamp}@ex.com`,
    name: 'Branch A Fin', password: 'pw', role: baRole.data.data.name, branch: branchA, active: true
  });
  cleanup.users.push(finUser._id);
  const finTok = generateToken(finUser);

  // 1. Service Types branch scoping
  const stA = await req('POST', '/api/service-types', { name: `SvcA_${stamp}`, branch: branchA, status: 'Active' }, admTok);
  const stB = await req('POST', '/api/service-types', { name: `SvcB_${stamp}`, branch: branchB, status: 'Active' }, admTok);
  const stAll = await req('POST', '/api/service-types', { name: `SvcAll_${stamp}`, branch: 'All Branches', status: 'Active' }, admTok);
  assert.equal(stA.status, 201);
  assert.equal(stB.status, 201);
  assert.equal(stAll.status, 201);
  cleanup.svc.push(stA.data.data._id, stB.data.data._id, stAll.data.data._id);
  assert.equal(stA.data.data.branch, branchA);

  const svcForMgr = await req('GET', '/api/service-types', null, mgrTok);
  assert.equal(svcForMgr.status, 200);
  const svcNames = svcForMgr.data.data.map((x) => x.name);
  assert.ok(svcNames.includes(`SvcA_${stamp}`) && svcNames.includes(`SvcAll_${stamp}`));
  assert.ok(!svcNames.includes(`SvcB_${stamp}`), 'Branch B service type must not leak to Branch A user');
  assert.equal((await req('GET', `/api/service-types/${stB.data.data._id}`, null, mgrTok)).status, 403);
  console.log('✓ [PASS] 1. Service Types carry branch, include All Branches, and isolate cross-branch records');

  // 2. Project Stages branch scoping
  const psA = await req('POST', '/api/project-stages', { name: `StgA_${stamp}`, branch: branchA, status: 'Active' }, admTok);
  const psB = await req('POST', '/api/project-stages', { name: `StgB_${stamp}`, branch: branchB, status: 'Active' }, admTok);
  assert.equal(psA.status, 201);
  assert.equal(psB.status, 201);
  cleanup.stg.push(psA.data.data._id, psB.data.data._id);

  const stgForMgr = await req('GET', '/api/project-stages', null, mgrTok);
  assert.equal(stgForMgr.status, 200);
  assert.ok(stgForMgr.data.data.some((x) => x.name === `StgA_${stamp}`));
  assert.ok(!stgForMgr.data.data.some((x) => x.name === `StgB_${stamp}`));
  assert.equal((await req('GET', `/api/project-stages/${psB.data.data._id}`, null, mgrTok)).status, 403);
  console.log('✓ [PASS] 2. Project Stages carry branch and enforce branch isolation');

  // 3. Offer Letter Templates branch scoping
  const olA = await req('POST', '/api/hr/offer-letter-templates', {
    name: `OltA_${stamp}`, code: `OLTA${String(stamp).slice(-4)}`, branch: branchA, status: 'Active'
  }, admTok);
  const olB = await req('POST', '/api/hr/offer-letter-templates', {
    name: `OltB_${stamp}`, code: `OLTB${String(stamp).slice(-4)}`, branch: branchB, status: 'Active'
  }, admTok);
  assert.equal(olA.status, 201);
  assert.equal(olB.status, 201);
  cleanup.olt.push(olA.data.data._id, olB.data.data._id);

  const olForMgr = await req('GET', '/api/hr/offer-letter-templates', null, mgrTok);
  assert.equal(olForMgr.status, 200);
  assert.ok(olForMgr.data.data.some((x) => x.name === `OltA_${stamp}`));
  assert.ok(!olForMgr.data.data.some((x) => x.name === `OltB_${stamp}`));
  assert.equal((await req('GET', `/api/hr/offer-letter-templates/${olB.data.data._id}`, null, mgrTok)).status, 403);
  console.log('✓ [PASS] 3. Offer Letter Templates carry branch and enforce branch isolation');

  // 4. GST Tax Rates branch scoping + write lock
  const gstA = await req('POST', '/api/gst-rates', {
    hsnCode: '998314', gstRate: 18, taxType: 'Standard', serviceName: `GstA_${stamp}`, branch: branchA, status: 'Active'
  }, admTok);
  const gstB = await req('POST', '/api/gst-rates', {
    hsnCode: '998315', gstRate: 12, taxType: 'Standard', serviceName: `GstB_${stamp}`, branch: branchB, status: 'Active'
  }, admTok);
  assert.equal(gstA.status, 201);
  assert.equal(gstB.status, 201);
  cleanup.gst.push(gstA.data.data._id, gstB.data.data._id);

  const gstFilterA = await req('GET', `/api/gst-rates?branch=${encodeURIComponent(branchA)}`, null, admTok);
  assert.equal(gstFilterA.status, 200);
  assert.ok(gstFilterA.data.data.some((x) => x.serviceName === `GstA_${stamp}`));
  assert.ok(!gstFilterA.data.data.some((x) => x.serviceName === `GstB_${stamp}`));

  const gstCrossWrite = await req('POST', '/api/gst-rates', {
    hsnCode: '998316', gstRate: 5, taxType: 'Standard', serviceName: `GstCross_${stamp}`, branch: branchB, status: 'Active'
  }, finTok);
  assert.equal(gstCrossWrite.status, 403);
  console.log('✓ [PASS] 4. GST Tax Slabs carry branch, filter by branch, and block cross-branch writes (403)');

  // 5. Settings Profiles (Sender & Bank) branch scoping
  const spA = await req('POST', '/api/settings-profiles', {
    type: 'invoiceSender',
    branch: branchA,
    data: { companyName: `SenderA_${stamp}`, companyEmail: `sa_${stamp}@ex.com`, companyAddress: 'Addr A' }
  }, admTok);
  const spB = await req('POST', '/api/settings-profiles', {
    type: 'bankDetails',
    branch: branchB,
    data: { bankName: `BankB_${stamp}`, accountName: 'Acct B', accountNumber: '1234567890' }
  }, admTok);
  assert.equal(spA.status, 201, JSON.stringify(spA.data));
  assert.equal(spB.status, 201, JSON.stringify(spB.data));
  assert.equal(spA.data.data.branch, branchA);
  assert.equal(spB.data.data.branch, branchB);
  cleanup.prof.push(spA.data.data._id, spB.data.data._id);

  const listSpA = await req('GET', `/api/settings-profiles?type=invoiceSender&branch=${encodeURIComponent(branchA)}`, null, admTok);
  assert.equal(listSpA.status, 200);
  assert.ok(listSpA.data.data.some((x) => x.label === `SenderA_${stamp}`));
  console.log('✓ [PASS] 5. Settings Profiles (Sender & Bank) carry branch and filter cleanly');

  console.log('\nALL MULTI-PAGE BRANCH SCOPING TESTS PASSED (5/5)');
} finally {
  if (cleanup.prof.length) await SettingsProfile.deleteMany({ _id: { $in: cleanup.prof } });
  if (cleanup.gst.length) await GstTaxRate.deleteMany({ _id: { $in: cleanup.gst } });
  if (cleanup.olt.length) await OfferLetterTemplate.deleteMany({ _id: { $in: cleanup.olt } });
  if (cleanup.stg.length) await ProjectStage.deleteMany({ _id: { $in: cleanup.stg } });
  if (cleanup.svc.length) await ServiceType.deleteMany({ _id: { $in: cleanup.svc } });
  if (cleanup.users.length) await User.deleteMany({ _id: { $in: cleanup.users } });
  if (cleanup.roles.length) await Role.deleteMany({ _id: { $in: cleanup.roles } });
  if (cleanup.branches.length) await Branch.deleteMany({ _id: { $in: cleanup.branches } });
  if (server) server.close();
  await disconnectDB();
}
