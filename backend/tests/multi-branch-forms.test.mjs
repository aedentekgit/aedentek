/**
 * Comprehensive integration tests for Multi-Branch selection across forms, APIs,
 * filtering, cascades, Payroll/HR, Accounts, Clients, Finance, Workspace, and RBAC.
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
process.env.PORT = '5097';

const { default: app } = await import('../src/server.js');
const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { seedRoles } = await import('../src/controllers/roleController.js');
const { seedUserData } = await import('../src/utils/seedUsers.js');
const { generateToken } = await import('../src/middleware/rbac.js');
const {
  validateBranchSelection,
  matchesBranch,
  splitBranchList
} = await import('../src/utils/branchHelper.js');

const { default: Branch } = await import('../src/models/Branch.js');
const { default: User } = await import('../src/models/User.js');
const { default: Role } = await import('../src/models/Role.js');
const { default: Client } = await import('../src/models/Client.js');
const { default: ServiceType } = await import('../src/models/ServiceType.js');
const { default: ProjectStage } = await import('../src/models/ProjectStage.js');
const { default: OfferLetterTemplate } = await import('../src/models/OfferLetterTemplate.js');
const { GstTaxRate } = await import('../src/models/GstTaxRate.js');
const { SettingsProfile } = await import('../src/models/SettingsProfile.js');
const { default: Shift } = await import('../src/models/Shift.js');
const { default: LeaveType } = await import('../src/models/LeaveType.js');
const { default: ExpenseCategory } = await import('../src/models/accounts/ExpenseCategory.js');
const { default: Expense } = await import('../src/models/accounts/Expense.js');
const { default: Staff } = await import('../src/models/Staff.js');
const { Deal } = await import('../src/models/Workspace.js');

const PORT = 5097;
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

const cleanup = {
  branches: [], users: [], roles: [], clients: [], svc: [], stg: [],
  olt: [], gst: [], prof: [], shifts: [], leaves: [], expCat: [], exp: [],
  staff: [], deals: []
};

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

  // Create 3 active test branches
  const brA = await req('POST', '/api/hr/branches', { name: `MBAlpha-${stamp}`, code: `MA${String(stamp).slice(-3)}`, status: 'Active' }, admTok);
  const brB = await req('POST', '/api/hr/branches', { name: `MBBeta-${stamp}`, code: `MB${String(stamp).slice(-3)}`, status: 'Active' }, admTok);
  const brC = await req('POST', '/api/hr/branches', { name: `MBGamma-${stamp}`, code: `MG${String(stamp).slice(-3)}`, status: 'Active' }, admTok);
  assert.equal(brA.status, 201);
  assert.equal(brB.status, 201);
  assert.equal(brC.status, 201);
  const bA = brA.data.data.name;
  const bB = brB.data.data.name;
  const bC = brC.data.data.name;
  cleanup.branches.push(brA.data.data._id, brB.data.data._id, brC.data.data._id);

  const multiAB = `${bA}, ${bB}`;

  // 1. Unit tests for branchHelper multi-branch parsing & validation
  assert.deepEqual(splitBranchList(`${bA}, ${bB}, ${bA.toLowerCase()}`), [bA, bB]);
  assert.deepEqual(splitBranchList([bA, bB]), [bA, bB]);
  assert.deepEqual(splitBranchList(`${bA}, All Branches`), ['All Branches']);
  assert.equal(matchesBranch(multiAB, bA), true);
  assert.equal(matchesBranch(multiAB, bB), true);
  assert.equal(matchesBranch(multiAB, bC), false);

  const valArr = await validateBranchSelection([bA, bB], { allowAll: false });
  assert.equal(valArr.ok, true);
  assert.equal(valArr.branch, multiAB);

  const valBad = await validateBranchSelection(`${bA}, NonExistentBranch_${stamp}`, { allowAll: false, strictDb: true });
  assert.equal(valBad.ok, false);
  console.log('✓ [PASS] 1. branchHelper parses, deduplicates, validates, and matches multi-branch values');

  // 2. Masters: Service Type & Project Stage & Offer Letter Template multi-branch CRUD + ?branch filter
  const svc = await req('POST', '/api/service-types', { name: `MBSvc_${stamp}`, branch: multiAB, status: 'Active' }, admTok);
  assert.equal(svc.status, 201, JSON.stringify(svc.data));
  assert.equal(svc.data.data.branch, multiAB);
  cleanup.svc.push(svc.data.data._id);

  const svcHitA = await req('GET', `/api/service-types?branch=${encodeURIComponent(bA)}`, null, admTok);
  const svcHitB = await req('GET', `/api/service-types?branch=${encodeURIComponent(bB)}`, null, admTok);
  const svcHitC = await req('GET', `/api/service-types?branch=${encodeURIComponent(bC)}`, null, admTok);
  assert.ok(svcHitA.data.data.some((x) => x._id === svc.data.data._id));
  assert.ok(svcHitB.data.data.some((x) => x._id === svc.data.data._id));
  assert.ok(!svcHitC.data.data.some((x) => x._id === svc.data.data._id));

  const stg = await req('POST', '/api/project-stages', { name: `MBStg_${stamp}`, branch: [bB, bC], status: 'Active' }, admTok);
  assert.equal(stg.status, 201);
  assert.equal(stg.data.data.branch, `${bB}, ${bC}`);
  cleanup.stg.push(stg.data.data._id);

  const olt = await req('POST', '/api/hr/offer-letter-templates', {
    name: `MBOlt_${stamp}`, code: `MO${String(stamp).slice(-4)}`, branch: multiAB, status: 'Active'
  }, admTok);
  assert.equal(olt.status, 201);
  assert.equal(olt.data.data.branch, multiAB);
  cleanup.olt.push(olt.data.data._id);
  console.log('✓ [PASS] 2. Service Types, Project Stages & Offer Templates persist & filter multi-branch');

  // 3. Finance Settings: GST Tax Slab & SettingsProfile multi-branch
  const gst = await req('POST', '/api/gst-rates', {
    hsnCode: '998399', serviceName: `MBTax_${stamp}`, gstRate: 18, branch: multiAB, status: 'Active'
  }, admTok);
  assert.equal(gst.status, 201);
  assert.equal(gst.data.data.branch, multiAB);
  cleanup.gst.push(gst.data.data._id);

  const prof = await req('POST', '/api/settings-profiles', {
    type: 'invoiceSender', branch: multiAB,
    data: { companyName: `MB Co ${stamp}`, companyEmail: `mb_${stamp}@ex.com`, companyAddress: '100 Multi Branch Way, Mumbai', crmBranch: multiAB }
  }, admTok);
  assert.equal(prof.status, 201);
  assert.equal(prof.data.data.branch, multiAB);
  cleanup.prof.push(prof.data.data._id);
  console.log('✓ [PASS] 3. Finance GST Slabs & Settings Profiles persist multi-branch');

  // 4. Clients (single-branch enforced), Deals, HR (Shifts, Leave Types, Staff), Accounts (Expense Category & Expense)
  const cliRejectMulti = await req('POST', '/api/clients', {
    company: `MBClientRej_${stamp}`, name: 'Multi Branch Contact', email: `mbcrej_${stamp}@ex.com`, phone: '9820011223',
    branch: multiAB
  }, admTok);
  assert.equal(cliRejectMulti.status, 400, `Expected 400 for multi-branch client, got ${cliRejectMulti.status}`);

  const cli = await req('POST', '/api/clients', {
    company: `MBClient_${stamp}`, name: 'Single Branch Contact', email: `mbc_${stamp}@ex.com`, phone: '9820011223',
    branch: bB
  }, admTok);
  assert.equal(cli.status, 201, JSON.stringify(cli.data));
  assert.equal(cli.data.data.branch, bB);
  cleanup.clients.push(cli.data.data._id);
  const cliHitB = await req('GET', `/api/clients?branch=${encodeURIComponent(bB)}`, null, admTok);
  assert.ok(cliHitB.data.data.some((c) => c._id === cli.data.data._id));

  const shf = await req('POST', '/api/hr/shifts', { name: `MBShift_${stamp}`, branch: multiAB, status: 'Active' }, admTok);
  assert.equal(shf.status, 201);
  assert.equal(shf.data.data.branch, multiAB);
  cleanup.shifts.push(shf.data.data._id);
  const shfHitB = await req('GET', `/api/hr/shifts?branch=${encodeURIComponent(bB)}`, null, admTok);
  assert.ok(shfHitB.data.data.some((s) => s._id === shf.data.data._id));

  const lt = await req('POST', '/api/hr/leave-types', { name: `MBLeave_${stamp}`, branch: multiAB, status: 'Active' }, admTok);
  assert.equal(lt.status, 201);
  assert.equal(lt.data.data.branch, multiAB);
  cleanup.leaves.push(lt.data.data._id);

  const stf = await req('POST', '/api/staff', {
    firstName: 'Multi', lastName: 'BranchEmp', email: `mbemp_${stamp}@ex.com`,
    branch: multiAB, joiningDate: '2026-01-15', employmentType: 'Full-time', status: 'Active'
  }, admTok);
  assert.equal(stf.status, 201, JSON.stringify(stf.data));
  assert.equal(stf.data.data.branch, multiAB);
  cleanup.staff.push(stf.data.data._id);
  // Staff KPI branches list flattens multi-branch strings & Branch delete guard protects bA
  const brAfter = await req('GET', '/api/hr/branches', null, admTok);
  const brRowA = brAfter.data.data.find((x) => x.name === bA);
  assert.ok(brRowA && brRowA.staffCount >= 1);
  const delGuard = await req('DELETE', `/api/hr/branches/${brA.data.data._id}`, null, admTok);
  assert.equal(delGuard.status, 409);

  const ec = await req('POST', '/api/accounts/expense-categories', { code: `EC-${String(stamp).slice(-4)}`, name: `MBExpCat_${stamp}`, branch: multiAB, status: 'Active' }, admTok);
  assert.equal(ec.status, 201, JSON.stringify(ec.data));
  assert.equal(ec.data.data.branch, multiAB);
  cleanup.expCat.push(ec.data.data._id);

  const exp = await req('POST', '/api/accounts/expenses', {
    name: `MBExp_${stamp}`, category: ec.data.data.name, amount: 1500, date: '2026-12-25', branch: multiAB
  }, admTok);
  assert.equal(exp.status, 201, JSON.stringify(exp.data));
  assert.equal(exp.data.data.branch, multiAB);
  cleanup.exp.push(exp.data.data._id);

  const deal = await req('POST', '/api/deals', {
    title: `MBDeal_${stamp}`, value: 50000, stage: 'qualify', branch: multiAB
  }, admTok);
  assert.equal(deal.status, 201, JSON.stringify(deal.data));
  assert.equal(deal.data.data.branch, multiAB);
  cleanup.deals.push(deal.data.data.id || deal.data.data._id);
  console.log('✓ [PASS] 4. Clients, HR, Accounts & Workspace forms persist & query multi-branch');

  // 5. Multi-branch RBAC enforcement (multi-branch role & single-branch user)
  const roleAB = await req('POST', '/api/roles', {
    name: `MBRoleAB_${stamp}`,
    accessScope: 'branch',
    branches: [bA, bB],
    status: 'Active',
    access: {
      '/clients': { view: true, edit: true, delete: true },
      '/deals': { view: true, edit: true, delete: true },
      '/clients/service-types': { view: true, edit: false, delete: false }
    }
  }, admTok);
  assert.equal(roleAB.status, 201);
  cleanup.roles.push(roleAB.data.data._id);

  const userAB = await User.create({
    username: `mb_user_${stamp}`, email: `mbuser_${stamp}@ex.com`,
    name: 'AB Manager', password: 'pw', role: roleAB.data.data.name, branch: multiAB, active: true
  });
  cleanup.users.push(userAB._id);
  const abTok = generateToken(userAB);

  // Allowed to write single-branch bB on clients & multiAB (both within [bA, bB]) on multi-branch resources
  const abCreateOk = await req('POST', '/api/clients', {
    company: `AB_Cli_Ok_${stamp}`, name: 'AB Contact', email: `abok_${stamp}@ex.com`, phone: '9820011229', branch: bB
  }, abTok);
  assert.equal(abCreateOk.status, 201, JSON.stringify(abCreateOk.data));
  cleanup.clients.push(abCreateOk.data.data._id);

  const abDealOk = await req('POST', '/api/deals', {
    title: `AB_Deal_Ok_${stamp}`, value: 12000, stage: 'qualify', branch: multiAB
  }, abTok);
  assert.equal(abDealOk.status, 201, JSON.stringify(abDealOk.data));
  cleanup.deals.push(abDealOk.data.data.id || abDealOk.data.data._id);

  // Denied writing bC (outside role branches) or All Branches
  const abCreateDenyC = await req('POST', '/api/clients', {
    company: `AB_Cli_DenyC_${stamp}`, name: 'AB Contact', email: `abdc_${stamp}@ex.com`, phone: '9820011230', branch: bC
  }, abTok);
  assert.equal(abCreateDenyC.status, 403);
  const abCreateDenyAll = await req('POST', '/api/clients', {
    company: `AB_Cli_DenyAll_${stamp}`, name: 'AB Contact', email: `abda_${stamp}@ex.com`, phone: '9820011231', branch: 'All Branches'
  }, abTok);
  assert.ok([400, 403].includes(abCreateDenyAll.status), `Expected 400 or 403, got ${abCreateDenyAll.status}`);

  // Single-branch user (bA only) can read multiAB ServiceType & Deal, cannot read/write bB client
  const userA = await User.create({
    username: `single_a_${stamp}`, email: `singlea_${stamp}@ex.com`,
    name: 'A Manager', password: 'pw', role: 'Manager', branch: bA, active: true
  });
  cleanup.users.push(userA._id);
  const aTok = generateToken(userA);
  assert.equal((await req('GET', `/api/deals`, null, aTok)).status, 200);
  assert.equal((await req('GET', `/api/service-types/${svc.data.data._id}`, null, aTok)).status, 200);
  assert.equal((await req('GET', `/api/clients/${cli.data.data._id}`, null, aTok)).status, 403);
  assert.equal((await req('PUT', `/api/clients/${cli.data.data._id}`, { branch: bB }, aTok)).status, 403);
  console.log('✓ [PASS] 5. Multi-branch RBAC allows intersection reads & strictly scopes writes');
} finally {
  await ServiceType.deleteMany({ _id: { $in: cleanup.svc } }).catch(() => {});
  await ProjectStage.deleteMany({ _id: { $in: cleanup.stg } }).catch(() => {});
  await OfferLetterTemplate.deleteMany({ _id: { $in: cleanup.olt } }).catch(() => {});
  await GstTaxRate.deleteMany({ _id: { $in: cleanup.gst } }).catch(() => {});
  await SettingsProfile.deleteMany({ _id: { $in: cleanup.prof } }).catch(() => {});
  await Shift.deleteMany({ _id: { $in: cleanup.shifts } }).catch(() => {});
  await LeaveType.deleteMany({ _id: { $in: cleanup.leaves } }).catch(() => {});
  await Expense.deleteMany({ _id: { $in: cleanup.exp } }).catch(() => {});
  await ExpenseCategory.deleteMany({ _id: { $in: cleanup.expCat } }).catch(() => {});
  await Staff.deleteMany({ _id: { $in: cleanup.staff } }).catch(() => {});
  await Client.deleteMany({ _id: { $in: cleanup.clients } }).catch(() => {});
  await Deal.deleteMany({ _id: { $in: cleanup.deals } }).catch(() => {});
  await User.deleteMany({ _id: { $in: cleanup.users } }).catch(() => {});
  await Role.deleteMany({ _id: { $in: cleanup.roles } }).catch(() => {});
  await Branch.deleteMany({ _id: { $in: cleanup.branches } }).catch(() => {});
  if (server) server.close();
  await disconnectDB().catch(() => {});
}
