// Regression tests for API authentication hardening (outside NODE_ENV=test):
// - requests without a verified JWT are rejected with 401
// - mock tokens, X-User-Role headers and ?role= cannot grant access
// - a signed JWT's role cannot be raised by client headers
// - public endpoints stay reachable
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '../.env') });

process.env.NODE_ENV = 'test'; // import without auto-starting the server
const { default: app } = await import('../src/server.js');
const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { seedUserData } = await import('../src/utils/seedUsers.js').catch(() => ({}));
const { generateToken } = await import('../src/middleware/rbac.js');

const PORT = 5097;
const BASE = `http://localhost:${PORT}`;
const call = async (p, opts = {}) => {
  const res = await fetch(BASE + p, opts);
  return res.status;
};
const bearer = (t, extra = {}) => ({ headers: { Authorization: `Bearer ${t}`, ...extra } });

let passed = 0;
let failed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log(`✓ [PASS] ${name}`); }
  catch (err) { failed++; console.error(`✗ [FAIL] ${name}: ${err.message}`); }
}

await connectDB();
if (typeof seedUserData === 'function') await seedUserData();
const server = http.createServer(app);
await new Promise((r) => server.listen(PORT, r));

// Switch to production-style auth for every request below.
process.env.NODE_ENV = 'production';
delete process.env.ALLOW_INSECURE_DEV_AUTH;

// Outside test mode a token must belong to a real persisted user (forged ids are rejected), so the
// tokens are minted for the seeded demo accounts — exactly what /api/auth/login would issue.
const { default: User } = await import('../src/models/User.js');
const tokenFor = async (username) => {
  const u = await User.findOne({ username });
  if (!u) throw new Error(`seed user '${username}' missing`);
  return generateToken(u);
};
const staff = await tokenFor('staff');
const manager = await tokenFor('manager');
const admin = await tokenFor('admin');

try {
  await test('No credentials -> 401 on protected endpoint', async () => assert.equal(await call('/api/salary-structures'), 401));
  await test('No credentials -> 401 on workspace endpoint', async () => assert.equal(await call('/api/clients'), 401));
  await test('Mock "admin-token" is rejected (401)', async () => assert.equal(await call('/api/salary-structures', bearer('admin-token')), 401));
  await test('X-User-Role: Admin without token is rejected (401)', async () => assert.equal(await call('/api/salary-structures', { headers: { 'X-User-Role': 'Admin' } }), 401));
  await test('?role=Admin without token is rejected (401)', async () => assert.equal(await call('/api/salary-structures?role=Admin'), 401));
  await test('Public-path substring in query cannot skip auth (401)', async () => assert.equal(await call('/api/salary-structures?x=/api/auth/login'), 401));
  await test('Tampered JWT is rejected (401)', async () => assert.equal(await call('/api/clients', bearer(staff.slice(0, -3) + 'abc')), 401));
  await test('Staff JWT -> salary structures forbidden (403)', async () => assert.equal(await call('/api/salary-structures', bearer(staff)), 403));
  await test('Staff JWT + X-User-Role: Admin header still forbidden (403)', async () =>
    assert.equal(await call('/api/salary-structures', bearer(staff, { 'X-User-Role': 'Admin', 'X-Access-Level': 'Admin' })), 403));
  await test('Staff JWT -> credential settings section forbidden (403)', async () => assert.equal(await call('/api/settings/smtp', bearer(staff)), 403));
  await test('Staff JWT -> settings write forbidden (403)', async () =>
    assert.equal(await call('/api/settings/theme', { method: 'PUT', headers: { Authorization: `Bearer ${staff}`, 'Content-Type': 'application/json' }, body: '{}' }), 403));
  await test('Staff JWT -> /api/settings returns only shared sections', async () => {
    const res = await fetch(BASE + '/api/settings', bearer(staff));
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.deepEqual(Object.keys(body.data).sort(), ['bankDetails', 'gstSettings', 'invoiceSender', 'theme']);
  });
  await test('Staff JWT -> accounts dashboard forbidden (403)', async () => assert.equal(await call('/api/accounts/dashboard', bearer(staff)), 403));
  await test('Staff JWT -> clients allowed (200)', async () => assert.equal(await call('/api/clients', bearer(staff)), 200));
  await test('Manager JWT -> payroll forbidden (403)', async () => assert.equal(await call('/api/hr/payroll', bearer(manager)), 403));
  await test('Manager JWT + X-User-Role: Admin -> payroll still forbidden (403)', async () =>
    assert.equal(await call('/api/hr/payroll', bearer(manager, { 'X-User-Role': 'Admin' })), 403));
  await test('Manager JWT -> staff list allowed (200)', async () => assert.equal(await call('/api/staff', bearer(manager)), 200));
  await test('Admin JWT -> salary structures allowed (200)', async () => assert.equal(await call('/api/salary-structures', bearer(admin)), 200));
  await test('Upload without credentials -> 401', async () =>
    assert.equal(await call('/api/uploads', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ filename: 'x.txt', data: 'aGk=' }) }), 401));
  await test('Health endpoint stays public (200)', async () => assert.equal(await call('/api/health'), 200));
  await test('Login endpoint stays public (not 401 for bad creds -> 400/401 from handler)', async () => {
    const res = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'nobody@x.y', password: 'wrong' }) });
    const body = await res.json();
    assert.notEqual(body.code, 'AUTH_REQUIRED');
  });

  // ---- Security review 2026-12-01 regressions ----
  const { default: jwt } = await import('jsonwebtoken');
  const { JWT_SECRET } = await import('../src/middleware/rbac.js');
  const post = (p, token, body) => fetch(BASE + p, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body || {})
  });
  await test('Validly signed token for a non-existent user is rejected (401)', async () =>
    assert.equal(await call('/api/salary-structures', bearer(jwt.sign({ id: 'attacker', role: 'Admin' }, JWT_SECRET))), 401));
  await test('Staff cannot wipe the client directory (403)', async () =>
    assert.equal((await post('/api/clients/reset', staff)).status, 403));
  await test('Logout revokes that token; a second session stays valid', async () => {
    const t1 = await tokenFor('staff');
    const t2 = await tokenFor('staff');
    assert.equal((await post('/api/auth/logout', t1)).status, 200);
    assert.equal(await call('/api/auth/me', bearer(t1)), 401);
    assert.equal((await post('/api/auth/refresh', t1)).status, 401);
    assert.equal(await call('/api/auth/me', bearer(t2)), 200);
  });
  await test('Stale tab logout (Bearer) does not revoke the newer session in the shared cookie', async () => {
    const stale = await tokenFor('staff');
    const fresh = await tokenFor('staff');
    const res = await fetch(BASE + '/api/auth/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${stale}`, Cookie: `tessly_jwt=${encodeURIComponent(fresh)}` }
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('set-cookie'), null); // cookie (fresh session) left alone
    assert.equal(await call('/api/auth/me', bearer(stale)), 401);
    assert.equal(await call('/api/auth/me', bearer(fresh)), 200);
  });
  await test('Refresh past the absolute session lifetime is refused (SESSION_EXPIRED)', async () => {
    const u = await User.findOne({ username: 'staff' });
    const old = generateToken(u, { sessionStart: Math.floor(Date.now() / 1000) - 8 * 24 * 60 * 60 });
    const res = await post('/api/auth/refresh', old);
    assert.equal(res.status, 401);
    assert.equal((await res.json()).code, 'SESSION_EXPIRED');
  });
  await test('Repeated failed logins are throttled (429)', async () => {
    const { resetLoginLimiter } = await import('../src/middleware/loginLimiter.js');
    const codes = [];
    for (let i = 0; i < 6; i++) codes.push((await post('/api/auth/login', null, { identifier: 'manager', password: 'wrong-' + i })).status);
    resetLoginLimiter();
    assert.deepEqual(codes, [401, 401, 401, 401, 401, 429]);
  });
  await test('Uploads of active content are refused (415)', async () =>
    assert.equal((await post('/api/uploads', staff, { filename: 'x.html', data: 'PHNjcmlwdD4=' })).status, 415));
  await test('Untrusted CORS origin is not reflected', async () => {
    const res = await fetch(BASE + '/api/health', { headers: { Origin: 'https://evil.example' } });
    assert.equal(res.headers.get('access-control-allow-origin'), null);
  });
  await test('Regex metacharacters in search do not error (200)', async () =>
    assert.equal(await call('/api/clients?q=' + encodeURIComponent('(a+)+$['), bearer(staff)), 200));
} finally {
  process.env.NODE_ENV = 'test';
  await new Promise((r) => server.close(r));
  await disconnectDB();
}

console.log(`\n${passed}/${passed + failed} auth hardening tests passed`);
process.exit(failed ? 1 : 0);
