import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { connectDB } from '../src/config/db.js';
import { sanitizeRequest } from '../src/middleware/sanitize.js';
import { resolveIncomingIdReferences } from '../src/middleware/idResolver.js';
import { authenticateUser, JWT_SECRET } from '../src/middleware/rbac.js';
import { backfillIdReferences } from '../src/utils/idBackfill.js';

import authRoutes from '../src/routes/authRoutes.js';
import roleRoutes from '../src/routes/roleRoutes.js';
import clientRoutes from '../src/routes/clientRoutes.js';
import hrRoutes from '../src/routes/hrRoutes.js';
import accountsRoutes from '../src/routes/accountsRoutes.js';
import teamChatRoutes from '../src/routes/teamChatRoutes.js';
import serviceTypeRoutes from '../src/routes/serviceTypeRoutes.js';
import projectStageRoutes from '../src/routes/projectStageRoutes.js';
import gstTaxRateRoutes from '../src/routes/gstTaxRateRoutes.js';
import invoiceRoutes from '../src/routes/invoiceRoutes.js';

import Branch from '../src/models/Branch.js';
import Role from '../src/models/Role.js';
import User from '../src/models/User.js';
import Staff from '../src/models/Staff.js';
import Client from '../src/models/Client.js';
import ServiceType from '../src/models/ServiceType.js';
import ProjectStage from '../src/models/ProjectStage.js';
import { GstTaxRate } from '../src/models/GstTaxRate.js';
import Invoice from '../src/models/Invoice.js';
import Expense from '../src/models/accounts/Expense.js';
import ExpenseCategory from '../src/models/accounts/ExpenseCategory.js';
import Asset from '../src/models/accounts/Asset.js';
import AssetCategory from '../src/models/accounts/AssetCategory.js';
import Emi from '../src/models/accounts/Emi.js';
import JournalEntry from '../src/models/accounts/JournalEntry.js';
import { buildAccessFromPages, normalizeAccess } from '../src/config/pages.js';

const app = express();
app.use(express.json());
app.use(sanitizeRequest);
app.use('/api', resolveIncomingIdReferences);
app.use('/api', authenticateUser);
app.use('/api/auth', authRoutes);
app.use('/api/roles', roleRoutes);
app.use('/api/clients', clientRoutes);
app.use('/api', hrRoutes);
app.use('/api/accounts', accountsRoutes);
app.use('/api/team-chat', teamChatRoutes);
app.use('/api/service-types', serviceTypeRoutes);
app.use('/api/project-stages', projectStageRoutes);
app.use('/api/gst-rates', gstTaxRateRoutes);
app.use('/api/invoices', invoiceRoutes);

let server;
let baseUrl;

const cleanup = {
  branchIds: [],
  roleIds: [],
  userIds: [],
  staffIds: [],
  clientIds: [],
  expenseIds: [],
  expCatIds: [],
  assetIds: [],
  assetCatIds: [],
  emiIds: [],
  svcTypeIds: [],
  stageIds: [],
  gstSlabIds: [],
  invoiceIds: []
};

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
  await backfillIdReferences();

  await new Promise((resolve) => {
    server = app.listen(0, () => {
      baseUrl = `http://localhost:${server.address().port}`;
      resolve();
    });
  });

  const stamp = Date.now();
  const adm = await User.findOne({ role: 'Admin', active: { $ne: false } }).lean();
  assert.ok(adm, 'Active Admin login required in MongoDB');
  const admToken = jwt.sign(
    { id: String(adm._id), username: adm.username, role: adm.role, roleId: adm.roleId ? String(adm.roleId) : null, ak: adm.authKey },
    JWT_SECRET,
    { expiresIn: '2h' }
  );

  // Create two isolated test branches
  const brA = await Branch.create({ name: `IDTest-Alpha-${stamp}`, code: 'IDA', status: 'Active', city: 'Chennai' });
  const brB = await Branch.create({ name: `IDTest-Beta-${stamp}`, code: 'IDB', status: 'Active', city: 'Pune' });
  cleanup.branchIds.push(brA._id, brB._id);

  // ── TC-ID-01: /api/hr/branches/options exposes branchItems + defaultBranchId ──
  const optRes = await req('GET', '/api/hr/branches/options', null, admToken);
  assert.equal(optRes.status, 200);
  assert.ok(Array.isArray(optRes.data.branchItems) && optRes.data.branchItems.length >= 2, 'branchItems must be populated');
  assert.ok(optRes.data.branchItems.some((b) => String(b._id) === String(brA._id) && b.name === brA.name), 'branchItems includes test branch by _id');
  assert.ok(optRes.data.defaultBranchId, 'defaultBranchId must be returned');
  console.log('PASS TC-ID-01: /api/hr/branches/options returns branchItems with canonical _id & defaultBranchId');

  // ── TC-ID-02: Single-branch Client enforcement + ID-only Branch selection & rename cascade ──
  const clientMultiRej = await req(
    'POST',
    '/api/clients',
    {
      name: `ID Client Multi ${stamp}`,
      company: `ID Corp Multi ${stamp}`,
      email: `idclient_multi_${stamp}@example.com`,
      phone: '+91 9800001233',
      branchIds: [String(brA._id), String(brB._id)]
    },
    admToken
  );
  assert.equal(clientMultiRej.status, 400, 'Client creation must reject multiple branches');

  const clientRes = await req(
    'POST',
    '/api/clients',
    {
      name: `ID Client ${stamp}`,
      company: `ID Corp ${stamp}`,
      email: `idclient_${stamp}@example.com`,
      phone: '+91 9800001234',
      branchIds: [String(brA._id)]
    },
    admToken
  );
  assert.equal(clientRes.status, 201, `Client ID create failed: ${clientRes.data.message}`);
  const createdClient = clientRes.data.data;
  cleanup.clientIds.push(createdClient._id);
  assert.deepEqual(createdClient.branchIds.map(String), [String(brA._id)], 'Client stores single canonical branchId');
  assert.equal(createdClient.allBranches, false);
  assert.equal(createdClient.branch, brA.name, 'Snapshot branch label synced from branchIds');

  const qHit = await req('GET', `/api/clients?branchId=${brA._id}&q=${encodeURIComponent(createdClient.company)}`, null, admToken);
  assert.equal(qHit.status, 200);
  assert.equal((qHit.data.data || []).length, 1, 'Filtering by ?branchId finds matching record');

  // Rename brA -> cascade updates snapshot branch string while keeping branchIds link intact
  const renamedBrA = `IDTest-Alpha-Renamed-${stamp}`;
  const brUpRes = await req('PUT', `/api/hr/branches/${brA._id}`, { name: renamedBrA }, admToken);
  assert.equal(brUpRes.status, 200);
  const clientAfterBrRename = await Client.findById(createdClient._id).lean();
  assert.ok(clientAfterBrRename.branch.includes(renamedBrA), 'Branch rename cascades display label via branchIds link');
  assert.ok(clientAfterBrRename.branchIds.map(String).includes(String(brA._id)), 'branchIds preserved after rename');
  console.log('PASS TC-ID-02: ID-only Client creation, ?branchId filtering, and Branch rename cascade verified');

  // ── TC-ID-03: ID-only Role assignment on Staff + User, login claim, and Role rename resilience ──
  const customAccess = normalizeAccess(
    buildAccessFromPages(['/today', '/clients', '/accounts/expenses', '/profile'], { edit: true, del: false }),
    { isSuperAdmin: false }
  );
  const roleRes = await req(
    'POST',
    '/api/roles',
    {
      name: `IDRole_${stamp}`,
      accessScope: 'branch',
      branchIds: [String(brA._id)],
      access: customAccess,
      allowedClientSections: ['overview', 'expenses']
    },
    admToken
  );
  assert.equal(roleRes.status, 201, `Role create failed: ${roleRes.data.message}`);
  const customRole = roleRes.data.data;
  cleanup.roleIds.push(customRole._id);
  assert.deepEqual(customRole.branchIds.map(String), [String(brA._id)], 'Role persists branchIds from branchIds payload');

  const staffRes = await req(
    'POST',
    '/api/staff',
    {
      firstName: 'Kavya',
      lastName: `IDTest_${stamp}`,
      joiningDate: '2026-12-01',
      branchIds: [String(brA._id)],
      createLogin: true,
      username: `idstaff_${stamp}`,
      email: `idstaff_${stamp}@test.local`,
      password: 'Password123',
      roleId: String(customRole._id)
    },
    admToken
  );
  assert.equal(staffRes.status, 201, `Staff ID create failed: ${staffRes.data.message}`);
  const createdStaff = staffRes.data.data;
  cleanup.staffIds.push(createdStaff._id);
  assert.equal(String(createdStaff.roleId), String(customRole._id), 'Staff stores roleId');
  assert.deepEqual(createdStaff.branchIds.map(String), [String(brA._id)], 'Staff stores branchIds');

  const linkedUser = await User.findOne({ staffRef: createdStaff._id }).lean();
  assert.ok(linkedUser, 'Synced User created');
  cleanup.userIds.push(linkedUser._id);
  assert.equal(String(linkedUser.roleId), String(customRole._id), 'Synced User stores roleId');
  assert.deepEqual(linkedUser.branchIds.map(String), [String(brA._id)], 'Synced User stores branchIds');

  const loginRes = await req('POST', '/api/auth/login', { identifier: linkedUser.username, password: 'Password123' });
  assert.equal(loginRes.status, 200);
  assert.equal(String(loginRes.data.user.roleId), String(customRole._id), 'Login response includes roleId');
  assert.deepEqual(loginRes.data.user.branchIds, [String(brA._id)], 'Login response includes branchIds');
  const decodedJwt = jwt.decode(loginRes.data.token);
  assert.equal(String(decodedJwt.roleId), String(customRole._id), 'JWT token carries roleId claim');

  // Rename Role and confirm User & Staff sync via roleId and login still resolves policy by roleId
  const renamedRoleName = `IDRole_Renamed_${stamp}`;
  const renameRoleRes = await req('PUT', `/api/roles/${customRole._id}`, { name: renamedRoleName }, admToken);
  assert.equal(renameRoleRes.status, 200, `Role rename failed: ${renameRoleRes.data.message}`);
  const [userAfterRoleRename, staffAfterRoleRename] = await Promise.all([
    User.findById(linkedUser._id).lean(),
    Staff.findById(createdStaff._id).lean()
  ]);
  assert.equal(userAfterRoleRename.role, renamedRoleName, 'User.role updated by roleId cascade');
  assert.equal(staffAfterRoleRename.accessLevel, renamedRoleName, 'Staff.accessLevel updated by roleId cascade');

  const meRes = await req('GET', '/api/auth/me', null, loginRes.data.token);
  assert.equal(meRes.status, 200);
  assert.equal(meRes.data.user.role, renamedRoleName, 'Session resolves renamed role via JWT roleId claim');

  // Filter /api/hr/logins by ?roleId=&branchId=
  const loginsRes = await req('GET', `/api/hr/logins?roleId=${customRole._id}&branchId=${brA._id}`, null, admToken);
  assert.equal(loginsRes.status, 200);
  assert.ok((loginsRes.data.data || []).some((u) => String(u._id) === String(linkedUser._id)), '/api/hr/logins filters by ?roleId & ?branchId');
  assert.ok(Array.isArray(loginsRes.data.rolesCatalog) && loginsRes.data.rolesCatalog.some((r) => String(r._id) === String(customRole._id)), 'rolesCatalog exposes _id');
  console.log('PASS TC-ID-03: ID-only Role binding (Staff, User, JWT, /logins filter, and rename cascade) verified');

  // ── TC-ID-04: Expense & EMI Category ID binding, rename cascade & delete guard ──
  const expCatRes = await req(
    'POST',
    '/api/accounts/expense-categories',
    { code: `ECID-${stamp}`.slice(0, 14), name: `IDExpCat_${stamp}`, branchIds: [String(brA._id)] },
    admToken
  );
  assert.equal(expCatRes.status, 201, `ExpenseCategory create failed: ${expCatRes.data.message}`);
  const expCat = expCatRes.data.data;
  cleanup.expCatIds.push(expCat._id);

  // Create Expense passing ONLY categoryId & branchIds (no category name or branch name)
  const expRes = await req(
    'POST',
    '/api/accounts/expenses',
    {
      name: `Cloud Hosting ${stamp}`,
      purpose: `Cloud Hosting ${stamp}`,
      categoryId: String(expCat._id),
      amount: 4500,
      paymentMode: 'Bank Transfer',
      branchIds: [String(brA._id)],
      date: '2026-12-15'
    },
    admToken
  );
  assert.equal(expRes.status, 201, `Expense ID create failed: ${expRes.data.message}`);
  const createdExp = expRes.data.data;
  cleanup.expenseIds.push(createdExp._id);
  assert.equal(String(createdExp.categoryId), String(expCat._id), 'Expense persists categoryId');
  assert.equal(createdExp.category, expCat.name, 'Expense snapshot category label synced');
  assert.deepEqual(createdExp.branchIds.map(String), [String(brA._id)], 'Expense persists branchIds');

  // Query by ?categoryId=
  const expFilterRes = await req('GET', `/api/accounts/expenses?categoryId=${expCat._id}`, null, admToken);
  assert.equal(expFilterRes.status, 200);
  assert.ok((expFilterRes.data.data || []).some((e) => String(e._id) === String(createdExp._id)), 'Expense filter ?categoryId returns record');

  // Rename ExpenseCategory -> Expense snapshot label updates via categoryId
  const renamedExpCatName = `IDExpCat_Renamed_${stamp}`;
  const renameExpCatRes = await req('PUT', `/api/accounts/expense-categories/${expCat._id}`, { name: renamedExpCatName }, admToken);
  assert.equal(renameExpCatRes.status, 200);
  const expAfterRename = await Expense.findById(createdExp._id).lean();
  assert.equal(expAfterRename.category, renamedExpCatName, 'Expense category display name cascades via categoryId');

  // Delete referenced ExpenseCategory -> blocked (409) via categoryId count
  const delBlockedExpCat = await req('DELETE', `/api/accounts/expense-categories/${expCat._id}`, null, admToken);
  assert.equal(delBlockedExpCat.status, 409, 'Referenced ExpenseCategory delete blocked with 409');

  // Create EMI with categoryId
  const emiRes = await req(
    'POST',
    '/api/accounts/emi',
    {
      productName: `ID Server ${stamp}`,
      categoryId: String(expCat._id),
      principal: 12000,
      emiCount: 6,
      interestRate: 0,
      startDate: '2026-12-01',
      branchIds: [String(brA._id)]
    },
    admToken
  );
  assert.equal(emiRes.status, 201, `EMI ID create failed: ${emiRes.data.message}`);
  cleanup.emiIds.push(emiRes.data.data._id);
  assert.equal(String(emiRes.data.data.categoryId), String(expCat._id), 'EMI persists categoryId');
  console.log('PASS TC-ID-04: Expense & EMI categoryId binding, filter, rename cascade, and delete guard verified');

  // ── TC-ID-05: Asset Category ID binding, rename cascade & delete guard ──
  const assetCatRes = await req(
    'POST',
    '/api/accounts/asset-categories',
    { code: `ACID-${stamp}`.slice(0, 14), name: `IDAssetCat_${stamp}`, branchIds: [String(brB._id)] },
    admToken
  );
  assert.equal(assetCatRes.status, 201, `AssetCategory create failed: ${assetCatRes.data.message}`);
  const assetCat = assetCatRes.data.data;
  cleanup.assetCatIds.push(assetCat._id);

  const assetRes = await req(
    'POST',
    '/api/accounts/assets',
    {
      assetName: `Workstation ${stamp}`,
      categoryId: String(assetCat._id),
      quantity: 1,
      purchaseDate: '2026-12-10',
      purchaseCost: 65000,
      branchIds: [String(brB._id)]
    },
    admToken
  );
  assert.equal(assetRes.status, 201, `Asset ID create failed: ${assetRes.data.message}`);
  const createdAsset = assetRes.data.data;
  cleanup.assetIds.push(createdAsset._id);
  assert.equal(String(createdAsset.categoryId), String(assetCat._id), 'Asset persists categoryId');
  assert.equal(createdAsset.category, assetCat.name, 'Asset snapshot category label synced');

  const renamedAssetCatName = `IDAssetCat_Renamed_${stamp}`;
  const renameAssetCatRes = await req('PUT', `/api/accounts/asset-categories/${assetCat._id}`, { name: renamedAssetCatName }, admToken);
  assert.equal(renameAssetCatRes.status, 200);
  const assetAfterRename = await Asset.findById(createdAsset._id).lean();
  assert.equal(assetAfterRename.category, renamedAssetCatName, 'Asset category label cascades via categoryId');

  const assetFilterRes = await req('GET', `/api/accounts/assets?categoryId=${assetCat._id}`, null, admToken);
  assert.equal(assetFilterRes.status, 200);
  assert.ok((assetFilterRes.data.data || []).some((a) => String(a._id) === String(createdAsset._id)), 'Asset filter ?categoryId returns record');

  const delBlockedAssetCat = await req('DELETE', `/api/accounts/asset-categories/${assetCat._id}`, null, admToken);
  assert.equal(delBlockedAssetCat.status, 409, 'Referenced AssetCategory delete blocked with 409');
  console.log('PASS TC-ID-05: Asset categoryId binding, filter, rename cascade, and delete guard verified');

  // ── TC-ID-06: backfillIdReferences populates legacy rows missing ObjectIds ──
  await Promise.all([
    Expense.updateOne({ _id: createdExp._id }, { $unset: { categoryId: '', branchIds: '' } }),
    Asset.updateOne({ _id: createdAsset._id }, { $unset: { categoryId: '', branchIds: '' } }),
    User.updateOne({ _id: linkedUser._id }, { $unset: { roleId: '', branchIds: '' } }),
    Staff.updateOne({ _id: createdStaff._id }, { $unset: { roleId: '', branchIds: '' } })
  ]);
  await backfillIdReferences();
  const [bfExp, bfAsset, bfUser, bfStaff] = await Promise.all([
    Expense.findById(createdExp._id).lean(),
    Asset.findById(createdAsset._id).lean(),
    User.findById(linkedUser._id).lean(),
    Staff.findById(createdStaff._id).lean()
  ]);
  assert.equal(String(bfExp.categoryId), String(expCat._id), 'Backfill restores Expense.categoryId');
  assert.ok(bfExp.branchIds.map(String).includes(String(brA._id)), 'Backfill restores Expense.branchIds');
  assert.equal(String(bfAsset.categoryId), String(assetCat._id), 'Backfill restores Asset.categoryId');
  assert.equal(String(bfUser.roleId), String(customRole._id), 'Backfill restores User.roleId');
  assert.equal(String(bfStaff.roleId), String(customRole._id), 'Backfill restores Staff.roleId');
  console.log('PASS TC-ID-06: Startup backfillIdReferences() repairs legacy records seamlessly');

  // ── TC-ID-07: ServiceType ID binding on Client Credentials, rename cascade & 409 delete guard ──
  const svcRes = await req(
    'POST',
    '/api/service-types',
    { name: `IDSvc_${stamp}`, branchIds: [String(brA._id)], status: 'Active' },
    admToken
  );
  assert.equal(svcRes.status, 201, `ServiceType create failed: ${svcRes.data.message}`);
  const svcDoc = svcRes.data.data;
  cleanup.svcTypeIds.push(svcDoc._id);

  const credRes = await req(
    'POST',
    `/api/clients/${createdClient.clientId}/credentials`,
    {
      serviceTypeId: String(svcDoc._id),
      username: `vault_user_${stamp}`,
      password: 'VaultSecret!123',
      loginUrl: 'https://console.example.com'
    },
    admToken
  );
  assert.equal(credRes.status, 201, `Credential create failed: ${credRes.data.message}`);
  const storedCred = (credRes.data.data.credentials || [])[0];
  assert.equal(String(storedCred.serviceTypeId), String(svcDoc._id), 'Credential persists canonical serviceTypeId');
  assert.equal(storedCred.type, svcDoc.name, 'Credential syncs type display label');

  const renamedSvc = `IDSvc_Renamed_${stamp}`;
  const svcRenameRes = await req('PUT', `/api/service-types/${svcDoc._id}`, { name: renamedSvc }, admToken);
  assert.equal(svcRenameRes.status, 200);
  const clAfterSvcRename = await Client.findById(createdClient._id).lean();
  assert.equal(clAfterSvcRename.credentials[0].type, renamedSvc, 'ServiceType rename cascades to Client.credentials[].type');
  console.log('PASS TC-ID-07: Client Credential serviceTypeId binding & rename cascade verified');

  // ── TC-ID-08: ProjectStage rename cascade + Client Project leadEngineerId & Staff rename cascade ──
  const stgRes = await req(
    'POST',
    '/api/project-stages',
    { name: `IDStage_${stamp}`, branchIds: [String(brA._id)], status: 'Active' },
    admToken
  );
  assert.equal(stgRes.status, 201);
  const stgDoc = stgRes.data.data;
  cleanup.stageIds.push(stgDoc._id);

  const projCrRes = await req(
    'POST',
    `/api/clients/${createdClient.clientId}/projects`,
    {
      title: `IDProj_${stamp}`,
      leadEngineerId: String(createdStaff._id),
      stageIds: [String(stgDoc._id)],
      contractValue: 120000
    },
    admToken
  );
  assert.equal(projCrRes.status, 201, `Client project create failed: ${projCrRes.data.message}`);
  const createdProj = (projCrRes.data.data.projects || [])[0];
  assert.equal(String(createdProj.leadEngineerId), String(createdStaff._id), 'Project stores canonical leadEngineerId');
  assert.equal(createdProj.leadEngineer, createdStaff.name, 'Project syncs leadEngineer snapshot name');

  const renamedStage = `IDStage_Renamed_${stamp}`;
  assert.equal((await req('PUT', `/api/project-stages/${stgDoc._id}`, { name: renamedStage }, admToken)).status, 200);
  const renamedStaffName = `StaffRenamed_${stamp}`;
  assert.equal((await req('PUT', `/api/staff/${createdStaff._id}`, { firstName: 'StaffRenamed', lastName: String(stamp) }, admToken)).status, 200);

  const clAfterCascades = await Client.findById(createdClient._id).lean();
  assert.equal(clAfterCascades.projects[0].stages[0].name, renamedStage, 'ProjectStage rename cascades to project timeline stage name');
  assert.equal(clAfterCascades.projects[0].leadEngineer, renamedStaffName.replace('_', ' '), 'Staff rename cascades to project leadEngineer');
  console.log('PASS TC-ID-08: ProjectStage & Staff leadEngineerId rename cascades verified');

  // ── TC-ID-09: Invoice gstTaxRateId & projectId binding, filter, cascades, and GstTaxRate 409 guard ──
  const gstRes = await req(
    'POST',
    '/api/gst-rates',
    { hsnCode: `99${String(stamp).slice(-4)}`, gstRate: 18, serviceName: `ID GST ${stamp}`, taxType: 'Standard', status: 'Active', branchIds: [String(brA._id)] },
    admToken
  );
  assert.equal(gstRes.status, 201, `GstTaxRate create failed: ${gstRes.data.message}`);
  const gstDoc = gstRes.data.data;
  cleanup.gstSlabIds.push(gstDoc._id);

  const invRes = await req(
    'POST',
    '/api/invoices',
    {
      clientMode: 'registered',
      clientId: createdClient.clientId,
      clientName: createdClient.company,
      projectId: createdProj.id,
      branchIds: [String(brA._id)],
      gstCategory: 'B2B',
      gstType: 'CGST+SGST',
      gstTaxRateId: String(gstDoc._id),
      issueDate: '2026-12-10',
      dueDate: '2026-12-25',
      items: [{ description: 'Architecture Consulting', price: 10000, qty: 1 }]
    },
    admToken
  );
  assert.equal(invRes.status, 201, `Invoice create failed: ${invRes.data.message}`);
  const invDoc = invRes.data.data;
  cleanup.invoiceIds.push(invDoc._id);
  assert.equal(String(invDoc.gstTaxRateId), String(gstDoc._id), 'Invoice stores canonical gstTaxRateId');
  assert.equal(invDoc.gstRate, 18, 'Invoice derives gstRate from GstTaxRate');
  assert.equal(invDoc.hsn, gstDoc.hsnCode, 'Invoice derives hsn from GstTaxRate');
  assert.equal(invDoc.projectId, createdProj.id, 'Invoice stores canonical projectId');
  assert.equal(invDoc.projectName, createdProj.title, 'Invoice resolves projectName from projectId');

  const invFilter = await req('GET', `/api/invoices?gstTaxRateId=${gstDoc._id}&projectId=${encodeURIComponent(createdProj.id)}`, null, admToken);
  assert.equal(invFilter.status, 200);
  assert.ok((invFilter.data.data || []).some((x) => String(x._id) === String(invDoc._id)), 'Invoice filter ?gstTaxRateId&projectId returns record');

  const newHsn = `88${String(stamp).slice(-4)}`;
  assert.equal((await req('PUT', `/api/gst-rates/${gstDoc._id}`, { hsnCode: newHsn }, admToken)).status, 200);
  const newProjTitle = `IDProj_Renamed_${stamp}`;
  assert.equal((await req('PUT', `/api/clients/${createdClient.clientId}/projects/${createdProj.id}`, { title: newProjTitle }, admToken)).status, 200);
  const invAfterCascades = await Invoice.findById(invDoc._id).lean();
  assert.equal(invAfterCascades.hsn, newHsn, 'GstTaxRate HSN rename cascades to Invoice.hsn');
  assert.equal(invAfterCascades.projectName, newProjTitle, 'Project rename cascades to Invoice.projectName via projectId');

  const delBlockedGst = await req('DELETE', `/api/gst-rates/${gstDoc._id}`, null, admToken);
  assert.equal(delBlockedGst.status, 409, 'Referenced GstTaxRate delete blocked with 409');
  console.log('PASS TC-ID-09: Invoice gstTaxRateId & projectId binding, filter, cascades & 409 guard verified');

  // ── TC-ID-10: backfillIdReferences restores serviceTypeId, leadEngineerId, gstTaxRateId & projectId ──
  await Promise.all([
    Client.updateOne({ _id: createdClient._id }, { $set: { 'credentials.0.serviceTypeId': null, 'projects.0.leadEngineerId': null } }),
    Invoice.updateOne({ _id: invDoc._id }, { $set: { gstTaxRateId: null, projectId: '' } })
  ]);
  await backfillIdReferences();
  const [bfClient, bfInv] = await Promise.all([
    Client.findById(createdClient._id).lean(),
    Invoice.findById(invDoc._id).lean()
  ]);
  assert.equal(String(bfClient.credentials[0].serviceTypeId), String(svcDoc._id), 'Backfill restores Client credential serviceTypeId');
  assert.equal(String(bfClient.projects[0].leadEngineerId), String(createdStaff._id), 'Backfill restores Client project leadEngineerId');
  assert.equal(String(bfInv.gstTaxRateId), String(gstDoc._id), 'Backfill restores Invoice.gstTaxRateId');
  assert.equal(bfInv.projectId, createdProj.id, 'Backfill restores Invoice.projectId');
  console.log('PASS TC-ID-10: Backfill restores serviceTypeId, leadEngineerId, gstTaxRateId & projectId');

  console.log('\nALL 10/10 ID STANDARDIZATION BACKEND E2E CHECKS PASSED');
} finally {
  // Clean up test data & journal entries
  const sourceIds = [
    ...cleanup.expenseIds.map(String),
    ...cleanup.assetIds.map(String),
    ...cleanup.invoiceIds.map(String)
  ];
  if (sourceIds.length) {
    await JournalEntry.deleteMany({ sourceId: { $in: sourceIds.flatMap((id) => [id, `${id}#rev`]) } }).catch(() => {});
  }
  await Promise.all([
    cleanup.expenseIds.length ? Expense.deleteMany({ _id: { $in: cleanup.expenseIds } }) : null,
    cleanup.emiIds.length ? Emi.deleteMany({ _id: { $in: cleanup.emiIds } }) : null,
    cleanup.expCatIds.length ? ExpenseCategory.deleteMany({ _id: { $in: cleanup.expCatIds } }) : null,
    cleanup.assetIds.length ? Asset.deleteMany({ _id: { $in: cleanup.assetIds } }) : null,
    cleanup.assetCatIds.length ? AssetCategory.deleteMany({ _id: { $in: cleanup.assetCatIds } }) : null,
    cleanup.invoiceIds.length ? Invoice.deleteMany({ _id: { $in: cleanup.invoiceIds } }) : null,
    cleanup.gstSlabIds.length ? GstTaxRate.deleteMany({ _id: { $in: cleanup.gstSlabIds } }) : null,
    cleanup.clientIds.length ? Client.deleteMany({ _id: { $in: cleanup.clientIds } }) : null,
    cleanup.svcTypeIds.length ? ServiceType.deleteMany({ _id: { $in: cleanup.svcTypeIds } }) : null,
    cleanup.stageIds.length ? ProjectStage.deleteMany({ _id: { $in: cleanup.stageIds } }) : null,
    cleanup.staffIds.length ? Staff.deleteMany({ _id: { $in: cleanup.staffIds } }) : null,
    cleanup.userIds.length ? User.deleteMany({ _id: { $in: cleanup.userIds } }) : null,
    cleanup.roleIds.length ? Role.deleteMany({ _id: { $in: cleanup.roleIds } }) : null,
    cleanup.branchIds.length ? Branch.deleteMany({ _id: { $in: cleanup.branchIds } }) : null
  ]).catch(() => {});
  if (server) server.close();
  await mongoose.disconnect().catch(() => {});
}
