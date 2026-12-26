/**
 * Branch Office Public IP Restriction & Detection E2E Suite
 * Covers:
 *   - Unit validation for IPv4, IPv6, CIDR notation, and Netmask matching (ipHelper.js)
 *   - Multi-company setup (Dhevab, Welcome, Sarab, Aedentek India CIDR, Aedentek Malaysia)
 *   - /api/hr/branches/my-ip detection behind proxy (X-Forwarded-For)
 *   - strict mode: blocks login (403 IP_RESTRICTED) & active JWT API requests outside office IP
 *   - attendance_only mode: allows remote CRM login/browse, restricts attendance punches to office IP
 *   - disabled mode: open access from anywhere
 *   - Per-user allowRemoteAccess exemption & Super Admin exemption
 */

import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '../.env') });

process.env.NODE_ENV = 'test';
process.env.TRUST_PROXY = '1';
process.env.PORT = '5095';

const { default: app } = await import('../src/server.js');
const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { seedRoles } = await import('../src/controllers/roleController.js');
const { seedUserData } = await import('../src/utils/seedUsers.js');
const { default: Branch } = await import('../src/models/Branch.js');
const { default: User } = await import('../src/models/User.js');
const { default: Staff } = await import('../src/models/Staff.js');
const { default: StaffAttendance } = await import('../src/models/StaffAttendance.js');
const { hashBcrypt } = await import('../src/utils/password.js');
const {
  cleanIp,
  parseAllowedIpEntries,
  validateIpOrCidr,
  normalizeAndValidateAllowedIps,
  ipMatchesAllowedList
} = await import('../src/utils/ipHelper.js');

const PORT = 5095;
const BASE_URL = `http://localhost:${PORT}`;
let server;

let passed = 0;
let failed = 0;
const check = (cond, label, detail = '') => {
  if (cond) {
    passed += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failed += 1;
    console.error(`  ✗ ${label}${detail ? ` (${detail})` : ''}`);
  }
};

function request(method, reqPath, { body = null, token = null, ip = null } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(reqPath, BASE_URL);
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (ip) headers['X-Forwarded-For'] = ip;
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

const ts = Date.now();
const COMPANY_NAMES = {
  dhevab: `Dhevab-${ts}`,
  welcome: `Welcome-${ts}`,
  sarab: `Sarab-${ts}`,
  india: `Aedentek India-${ts}`,
  malaysia: `Aedentek Malaysia-${ts}`
};
const CREATED_BRANCH_IDS = [];
const CREATED_USER_IDS = [];
const CREATED_STAFF_IDS = [];

async function runTests() {
  console.log('--- STARTING BRANCH OFFICE PUBLIC IP TESTS ---');
  await connectDB();
  await seedRoles();
  await seedUserData();
  app.set('trust proxy', 1);
  server = app.listen(PORT, () => console.log(`[TEST-SERVER] Listening on ${BASE_URL}`));

  try {
    // 1. Unit tests for ipHelper.js
    console.log('\n[1] IP/CIDR Validation & Matching Unit Checks');
    check(cleanIp('::ffff:49.205.10.20') === '49.205.10.20', 'cleanIp strips ::ffff: IPv4-mapped prefix');
    check(cleanIp('[2001:db8::1]:443') === '2001:db8::1', 'cleanIp strips IPv6 brackets and port');
    check(
      JSON.stringify(parseAllowedIpEntries('49.205.10.20, 49.205.10.20\n103.44.20.0/24; ::ffff:118.100.55.12')) ===
      JSON.stringify(['49.205.10.20', '103.44.20.0/24', '118.100.55.12']),
      'parseAllowedIpEntries deduplicates and normalizes mixed separators'
    );
    check(validateIpOrCidr('49.205.12.0/24').ok === true, 'validateIpOrCidr accepts valid IPv4 CIDR');
    check(validateIpOrCidr('999.10.10.1').ok === false, 'validateIpOrCidr rejects invalid IPv4');
    check(validateIpOrCidr('49.205.12.0/99').ok === false, 'validateIpOrCidr rejects out-of-range CIDR prefix');
    check(normalizeAndValidateAllowedIps(['49.205.12.1', 'not-an-ip']).ok === false, 'normalizeAndValidateAllowedIps catches invalid entry in array');
    check(ipMatchesAllowedList('49.205.12.88', ['49.205.12.0/24']) === true, 'CIDR /24 matches IP inside subnet');
    check(ipMatchesAllowedList('49.205.13.88', ['49.205.12.0/24']) === false, 'CIDR /24 rejects IP outside subnet');

    // Login as seeded Super Admin
    const adminLogin = await request('POST', '/api/auth/login', {
      body: { email: 'admin@tessly.local', password: 'password123' },
      ip: '198.51.100.1'
    });
    const adminToken = adminLogin.data?.token;
    check(adminLogin.status === 200 && Boolean(adminToken), 'Super Admin signs in cleanly');

    // 2. Branch API IP Policy Validation & Multi-Company Creation
    console.log('\n[2] Branch Creation, IP Validation & Multi-Company Static Public IPs');
    const emptyStrict = await request('POST', '/api/hr/branches', {
      token: adminToken,
      body: { name: `NoIp-${ts}`, ipRestrictionMode: 'strict', allowedIps: [] }
    });
    check(emptyStrict.status === 400 && !emptyStrict.data?.success, 'Rejects strict mode when no allowedIps are configured');

    const badIpBranch = await request('POST', '/api/hr/branches', {
      token: adminToken,
      body: { name: `BadIp-${ts}`, ipRestrictionMode: 'strict', allowedIps: ['300.1.1.1'] }
    });
    check(badIpBranch.status === 400 && !badIpBranch.data?.success, 'Rejects malformed IP address on branch save');

    const companyDefs = [
      { key: 'dhevab', name: COMPANY_NAMES.dhevab, city: 'Chennai', mode: 'strict', ips: ['49.205.10.20'] },
      { key: 'welcome', name: COMPANY_NAMES.welcome, city: 'Mumbai', mode: 'disabled', ips: ['103.44.20.55'] },
      { key: 'sarab', name: COMPANY_NAMES.sarab, city: 'Bengaluru', mode: 'attendance_only', ips: ['203.0.113.50'] },
      { key: 'india', name: COMPANY_NAMES.india, city: 'Pune', mode: 'strict', ips: ['49.205.12.0/24'] },
      { key: 'malaysia', name: COMPANY_NAMES.malaysia, city: 'Kuala Lumpur', mode: 'strict', ips: ['118.100.55.12'] }
    ];

    const createdBranches = {};
    for (const def of companyDefs) {
      const res = await request('POST', '/api/hr/branches', {
        token: adminToken,
        body: {
          name: def.name,
          city: def.city,
          ipRestrictionMode: def.mode,
          allowedIps: def.ips,
          status: 'Active'
        }
      });
      check(res.status === 201 && res.data?.data?._id, `Created company branch ${def.name} (${def.mode})`);
      if (res.data?.data?._id) {
        CREATED_BRANCH_IDS.push(res.data.data._id);
        createdBranches[def.key] = res.data.data;
      }
    }

    // 3. Public IP auto-detection endpoint
    console.log('\n[3] Current Public IP Detection (/api/hr/branches/my-ip)');
    const myIpDhevab = await request('GET', '/api/hr/branches/my-ip', { token: adminToken, ip: '49.205.10.20' });
    check(
      myIpDhevab.status === 200 &&
      myIpDhevab.data?.data?.ip === '49.205.10.20' &&
      myIpDhevab.data?.data?.matchedBranches?.some((b) => b.name === COMPANY_NAMES.dhevab),
      'my-ip detects Dhevab WAN IP and returns matched branch'
    );

    const myIpUnknown = await request('GET', '/api/hr/branches/my-ip', { token: adminToken, ip: '198.51.100.99' });
    check(
      myIpUnknown.status === 200 &&
      myIpUnknown.data?.data?.ip === '198.51.100.99' &&
      !myIpUnknown.data?.data?.matchedBranches?.some((b) => Object.values(COMPANY_NAMES).includes(b.name)),
      'my-ip reports unknown IP cleanly with no matching restricted company'
    );

    // Provision Users & Staff for Dhevab, Welcome, Sarab, India, Malaysia via /api/hr/logins & Staff
    const makeStaffAndLogin = async ({ tag, branchDoc, allowRemote = false, roleName = 'Staff' }) => {
      const st = await Staff.create({
        staffCode: `STF-${tag}-${ts}`,
        employeeCode: `EMP-${tag}-${ts}`,
        firstName: tag,
        lastName: 'Member',
        email: `${tag.toLowerCase()}@example.test`,
        branch: branchDoc.name,
        branchIds: [branchDoc._id],
        biometricId: `BIO-${tag}-${ts}`,
        joiningDate: '2026-12-01',
        status: 'Active'
      });
      CREATED_STAFF_IDS.push(st._id);

      const u = await User.create({
        username: tag.toLowerCase(),
        name: `${tag} Member`,
        email: `${tag.toLowerCase()}@example.test`,
        password: hashBcrypt('secret123'),
        branch: branchDoc.name,
        branchIds: [branchDoc._id],
        role: roleName,
        accessLevel: roleName,
        staffRef: st._id,
        active: true,
        allowRemoteAccess: allowRemote
      });
      CREATED_USER_IDS.push(u._id);
      return { staff: st, user: u };
    };

    const dhevabActor = await makeStaffAndLogin({ tag: `dhevab${ts}`, branchDoc: createdBranches.dhevab });
    const indiaActor = await makeStaffAndLogin({ tag: `india${ts}`, branchDoc: createdBranches.india });
    const malaysiaActor = await makeStaffAndLogin({ tag: `my${ts}`, branchDoc: createdBranches.malaysia });
    const welcomeActor = await makeStaffAndLogin({ tag: `welcome${ts}`, branchDoc: createdBranches.welcome });
    const sarabActor = await makeStaffAndLogin({ tag: `sarab${ts}`, branchDoc: createdBranches.sarab });

    // 4. Strict Mode Enforcement on Login + Cross-Company Isolation + Active JWT
    console.log('\n[4] Strict Mode Login & Active Token API Enforcement');
    const dhevabOutsideLogin = await request('POST', '/api/auth/login', {
      body: { username: dhevabActor.user.username, password: 'secret123' },
      ip: '198.51.100.99'
    });
    check(
      dhevabOutsideLogin.status === 403 && dhevabOutsideLogin.data?.code === 'IP_RESTRICTED',
      'Dhevab user blocked from logging in outside office IP (403 IP_RESTRICTED)'
    );

    const dhevabCrossBranchLogin = await request('POST', '/api/auth/login', {
      body: { username: dhevabActor.user.username, password: 'secret123' },
      ip: '118.100.55.12' // Aedentek Malaysia's IP!
    });
    check(
      dhevabCrossBranchLogin.status === 403 && dhevabCrossBranchLogin.data?.code === 'IP_RESTRICTED',
      'Dhevab user blocked when connecting from Aedentek Malaysia IP'
    );

    const dhevabOfficeLogin = await request('POST', '/api/auth/login', {
      body: { username: dhevabActor.user.username, password: 'secret123' },
      ip: '49.205.10.20'
    });
    const dhevabToken = dhevabOfficeLogin.data?.token;
    check(
      dhevabOfficeLogin.status === 200 && Boolean(dhevabToken),
      'Dhevab user succeeds login from Dhevab office IP (49.205.10.20)'
    );

    // Same token works inside office IP, blocked outside office IP
    const dhevabApiInside = await request('GET', '/api/hr/branches/options', {
      token: dhevabToken,
      ip: '49.205.10.20'
    });
    check(dhevabApiInside.status === 200, 'Dhevab active JWT allowed inside office IP');

    const dhevabApiRoam = await request('GET', '/api/hr/branches/options', {
      token: dhevabToken,
      ip: '198.51.100.99'
    });
    check(
      dhevabApiRoam.status === 403 && dhevabApiRoam.data?.code === 'IP_RESTRICTED',
      'Dhevab active JWT blocked immediately when IP moves outside office Wi-Fi'
    );

    // CIDR match & non-match for Aedentek India
    const indiaSubnetLogin = await request('POST', '/api/auth/login', {
      body: { username: indiaActor.user.username, password: 'secret123' },
      ip: '49.205.12.88'
    });
    check(indiaSubnetLogin.status === 200, 'Aedentek India CIDR /24 allows login from 49.205.12.88');

    const indiaOutsideLogin = await request('POST', '/api/auth/login', {
      body: { username: indiaActor.user.username, password: 'secret123' },
      ip: '49.205.13.88'
    });
    check(indiaOutsideLogin.status === 403, 'Aedentek India CIDR /24 blocks 49.205.13.88');

    const malaysiaLogin = await request('POST', '/api/auth/login', {
      body: { username: malaysiaActor.user.username, password: 'secret123' },
      ip: '118.100.55.12'
    });
    check(malaysiaLogin.status === 200, 'Aedentek Malaysia allows login from 118.100.55.12');

    // 5. Attendance-only Mode (Sarab) & Disabled Mode (Welcome)
    console.log('\n[5] Attendance-Only & Disabled Modes');
    const sarabRemoteLogin = await request('POST', '/api/auth/login', {
      body: { username: sarabActor.user.username, password: 'secret123' },
      ip: '198.51.100.99'
    });
    const sarabToken = sarabRemoteLogin.data?.token;
    check(sarabRemoteLogin.status === 200 && Boolean(sarabToken), 'Sarab (attendance_only) user can sign in from anywhere');

    const sarabRemoteCrm = await request('GET', '/api/hr/branches/options', {
      token: sarabToken,
      ip: '198.51.100.99'
    });
    check(sarabRemoteCrm.status === 200, 'Sarab (attendance_only) user can use CRM APIs remotely');

    const punchBody = {
      biometricId: sarabActor.staff.biometricId,
      deviceId: 'OFFICE-GATE-1',
      timestamp: '2026-12-26T09:15:00Z'
    };
    const sarabPunchRemote = await request('POST', '/api/hr/staff-attendance/punch', {
      token: sarabToken,
      ip: '198.51.100.99',
      body: punchBody
    });
    check(
      sarabPunchRemote.status === 403 && sarabPunchRemote.data?.code === 'IP_RESTRICTED',
      'Sarab (attendance_only) blocks attendance punch outside office IP (403 IP_RESTRICTED)'
    );

    const sarabPunchOffice = await request('POST', '/api/hr/staff-attendance/punch', {
      token: sarabToken,
      ip: '203.0.113.50',
      body: punchBody
    });
    check(sarabPunchOffice.status === 201 && sarabPunchOffice.data?.success, 'Sarab attendance punch succeeds inside office IP (203.0.113.50)');

    const welcomeRemoteLogin = await request('POST', '/api/auth/login', {
      body: { username: welcomeActor.user.username, password: 'secret123' },
      ip: '198.51.100.99'
    });
    check(welcomeRemoteLogin.status === 200, 'Welcome (disabled) user can sign in from any public IP');

    // 6. Per-user allowRemoteAccess & Super Admin Exemptions via /api/hr/logins
    console.log('\n[6] Per-User Allow Remote Access Toggle & Super Admin Exemption');
    const toggleRemote = await request('PUT', `/api/hr/logins/${dhevabActor.user._id}`, {
      token: adminToken,
      ip: '198.51.100.99',
      body: { allowRemoteAccess: true }
    });
    check(toggleRemote.status === 200 && toggleRemote.data?.data?.allowRemoteAccess === true, 'PUT /api/hr/logins/:id enables allowRemoteAccess');

    const loginsList = await request('GET', `/api/hr/logins?q=${encodeURIComponent(dhevabActor.user.username)}`, {
      token: adminToken,
      ip: '198.51.100.99'
    });
    const matchedLogin = loginsList.data?.data?.find((r) => String(r._id) === String(dhevabActor.user._id));
    check(matchedLogin && matchedLogin.allowRemoteAccess === true, 'GET /api/hr/logins returns allowRemoteAccess flag');

    const dhevabBypassLogin = await request('POST', '/api/auth/login', {
      body: { username: dhevabActor.user.username, password: 'secret123' },
      ip: '198.51.100.99'
    });
    check(
      dhevabBypassLogin.status === 200 && dhevabBypassLogin.data?.user?.allowRemoteAccess === true,
      'Dhevab user with allowRemoteAccess=true can sign in outside office IP'
    );

    const adminAnyIp = await request('GET', '/api/hr/branches', { token: adminToken, ip: '198.51.100.222' });
    check(adminAnyIp.status === 200, 'Super Admin remains exempt and can administer Branches from any IP');
  } catch (err) {
    failed += 1;
    console.error('\n[TEST-ERROR]', err);
  } finally {
    await StaffAttendance.deleteMany({ staffRef: { $in: CREATED_STAFF_IDS } });
    await Staff.deleteMany({ _id: { $in: CREATED_STAFF_IDS } });
    await User.deleteMany({ _id: { $in: CREATED_USER_IDS } });
    await Branch.deleteMany({ _id: { $in: CREATED_BRANCH_IDS } });
    await Branch.deleteMany({ name: { $in: [`NoIp-${ts}`, `BadIp-${ts}`] } });
    console.log(`\nBRANCH OFFICE PUBLIC IP RESULT: ${passed} passed, ${failed} failed`);
    server.close();
    await disconnectDB();
    process.exit(failed > 0 ? 1 : 0);
  }
}

runTests();
