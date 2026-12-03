// Shared helpers for the browser tests.
//
// The app now requires a signed-in session (JWT kept in sessionStorage) and a real API.
// Older tests either served the static files with no API or assumed no sign-in, so they
// landed on the login screen. These helpers give every test the same setup:
//   - E2E_BASE: where the SPA + API are served (default: the isolated e2e backend on :5002)
//   - authPage(): signs in through the API, injects the session before any page script runs,
//     and forwards /api calls to the backend when the page is served from a different origin.
import fs from 'fs';
import http from 'http';
import path from 'path';

export const E2E_BASE = process.env.E2E_BASE || 'http://localhost:5002';
export const API_ORIGIN = process.env.E2E_API || E2E_BASE;

export const SEED_USERS = {
  Admin: { email: 'admin@tessly.local', password: 'password123' },
  Manager: { email: 'manager@tessly.local', password: 'password123' },
  Staff: { email: 'staff@tessly.local', password: 'password123' },
};

export async function apiLogin(role = 'Admin') {
  const u = SEED_USERS[role];
  const res = await fetch(`${API_ORIGIN}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(u),
  });
  const json = await res.json();
  if (!res.ok || !json.token) throw new Error(`API login failed for ${role}: HTTP ${res.status} (is the backend running at ${API_ORIGIN}?)`);
  return json;
}

/** Sign a page in as `role` before any app script runs. Call right after browser.newPage(). */
export async function authPage(page, { role = 'Admin', forwardApi = false } = {}) {
  const { token, user } = await apiLogin(role);
  const exp = Date.now() + 24 * 60 * 60 * 1000;
  await page.evaluateOnNewDocument((token, exp, role, allowed, me) => {
    try {
      sessionStorage.setItem('tessly:jwt', token);
      sessionStorage.setItem('tessly:token', token);
      sessionStorage.setItem('tessly:authKey', token);
      sessionStorage.setItem('tessly:tokenExp', String(exp));
      sessionStorage.setItem('tessly:role', role);
      if (Array.isArray(allowed)) sessionStorage.setItem('tessly:allowedPages', JSON.stringify(allowed));
      if (me) sessionStorage.setItem('tessly:me', String(me));
    } catch (e) { /* storage unavailable */ }
  }, token, exp, user.role || role, user.allowedPages || null, user.id || null);

  if (forwardApi) {
    // Page is served by a static test server with no API: forward /api calls to the real backend.
    await page.setRequestInterception(true);
    page.on('request', async (req) => {
      let u;
      try { u = new URL(req.url()); } catch { return req.continue(); }
      if (!u.pathname.startsWith('/api/') || u.origin === API_ORIGIN) return req.continue();
      try {
        const headers = { ...req.headers() };
        delete headers.host; delete headers['content-length'];
        const body = ['GET', 'HEAD'].includes(req.method()) ? undefined : req.postData();
        const r = await fetch(API_ORIGIN + u.pathname + u.search, { method: req.method(), headers, body });
        const buf = Buffer.from(await r.arrayBuffer());
        req.respond({ status: r.status, contentType: r.headers.get('content-type') || 'application/json', body: buf });
      } catch (e) {
        req.respond({ status: 502, contentType: 'application/json', body: JSON.stringify({ success: false, message: 'proxy: ' + e.message }) });
      }
    });
  }
  return { token, user };
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.json': 'application/json' };

/** Tiny static server for the built SPA (client-side routes fall back to index.html). */
export function startStaticServer(port, appDir = path.resolve(process.cwd().endsWith('frontend') ? '.' : 'frontend')) {
  const server = http.createServer((req, res) => {
    const reqPath = decodeURIComponent(req.url.split('?')[0]);
    let filePath = path.join(appDir, reqPath === '/' ? 'index.html' : reqPath);
    if (!filePath.startsWith(appDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) filePath = path.join(appDir, 'index.html');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });
  return new Promise((resolve) => server.listen(port, () => resolve(server)));
}

/** True when the backend is reachable; tests call this first to fail fast with a clear message. */
export async function requireBackend() {
  try {
    const r = await fetch(`${API_ORIGIN}/api/health`);
    if (r.ok) return;
  } catch { /* fall through */ }
  console.error(`\nBackend not reachable at ${API_ORIGIN}. Start it (see .claude/launch.json "backend-e2e") or set E2E_BASE.\n`);
  process.exit(2);
}

/** Put the issuer / bank / GST settings in a known state (the printable invoice reads them). */
export async function seedFinanceSettings() {
  const { token } = await apiLogin('Admin');
  const put = (section, body) => fetch(`${API_ORIGIN}/api/settings/${section}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  await put('invoiceSender', {
    companyName: 'Aedentek Cloud Solutions Pvt Ltd', companyTagline: 'Smart Cloud & Software Solutions', status: 'Active',
    companyContactPerson: 'Accounts Department', companyEmail: 'accounts@aedentek.in', companyPhone: '+91 80562 05305',
    companyGst: '33AAAAA0000A1Z5', companyPan: 'AABCA9988C', companyAddress: '#1, Thomas Street, Chennai 600001',
    signatoryName: 'Rahul Sen', signatoryDesignation: 'Authorised Signatory',
  });
  await put('bankDetails', {
    bankName: 'HDFC Bank', accountName: 'Aedentek Cloud Solutions Pvt Ltd', accountType: 'Current', accountNumber: '50200083921000',
    ifsc: 'HDFC0000240', branch: 'BKC Branch, Mumbai', upiId: 'aedentek@hdfcbank', status: 'Active',
  });
}

/**
 * Authenticated API caller for tests (the API now rejects anonymous requests).
 *   const api = await makeApi(); const { status, body } = await api('GET', '/api/clients');
 * Pass { json: true } to get just the parsed body (older tests expect that shape).
 */
export async function makeApi({ role = 'Admin', base = API_ORIGIN, json = false } = {}) {
  const { token } = await apiLogin(role);
  return async (method, url, payload) => {
    const r = await fetch(base + url, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: payload ? JSON.stringify(payload) : undefined,
    });
    const body = await r.json().catch(() => ({}));
    return json ? body : { status: r.status, body };
  };
}

/**
 * Re-seed the client demo data so a test starts from a known baseline.
 * This replaces existing clients, so it only runs against the isolated e2e backend
 * (port 5002) unless ALLOW_DB_RESET=1 is set.
 */
export async function reseedClientsIfSafe() {
  const safe = process.env.ALLOW_DB_RESET === '1' || /:5002$/.test(API_ORIGIN);
  if (!safe) { console.log('  (skipping client reseed: not the isolated e2e backend; set ALLOW_DB_RESET=1 to force)'); return null; }
  const { token } = await apiLogin('Admin');
  const res = await fetch(`${API_ORIGIN}/api/clients/reset`, { method: 'POST', headers: { authorization: `Bearer ${token}` } });
  return res.json();
}
