# Test Case Report — Full E2E + Security Review (Senior Developer Audit)

| | |
|---|---|
| **Date** | 2026-12-01 |
| **Scope** | Backend API (Express 4 + Mongoose 8), React SPA (Vite build), auth/RBAC, uploads, deploy config |
| **Environments** | Dev: `localhost:1234` (SPA) + `localhost:5001` (API, dev DB) · Isolated E2E: `localhost:5002` (DB `aedentek_crm_e2e`) · Unit/API tests: DB `aedentek_crm_test` |
| **Method** | Manual code review of all routes, middleware, auth and models → 56 live API security probes → Puppeteer role/page audit (Admin / Manager / Staff / custom role) → existing backend suites → `npm audit` |
| **Safety** | Data-changing probes (client reset, punch, uploads) ran **only** against the isolated e2e DB. Dev data on :5001 was not modified. |

---

## 1. Executive summary

| Area | Result |
|---|---|
| Live security probes | **39 PASS / 17 FAIL** (56 cases) |
| Role/page UI audit (Puppeteer) | **135 / 135 PASS**, 0 uncaught JS errors |
| Backend test suites | **10 / 14 suites green** (4 fail on missing seed data — test-isolation defect, not app regression) |
| Dependency CVEs (`npm audit`) | **0** backend · **0** frontend |
| Confirmed vulnerabilities | **5 High · 8 Medium · 6 Low · 2 Info** |

**What is solid:** JWT verification (alg:none and garbage tokens rejected), server-authoritative roles (header/query role spoofing blocked), query-string auth-bypass blocked, NoSQL operator injection on login blocked, user enumeration prevented, password hashes/authKey never serialized, bcrypt hashing, Admin-tier escalation by Manager blocked, settings credential sections hidden from non-admins, upload filename traversal neutralised, zero dependency CVEs, HttpOnly + SameSite cookie.

**Fix first (High):** SEC-01 client-directory wipe by Staff · SEC-02 stored XSS via uploads · SEC-03 plaintext client credentials exposed to Staff · SEC-04 no login brute-force protection · SEC-05 CORS reflects every origin with credentials.

---

## 2. Vulnerability findings (ranked)

### 🔴 HIGH

#### SEC-01 — ✅ FIXED — Any signed-in user (incl. Staff) can wipe the entire client directory
- **Where:** [clientRoutes.js:28](backend/src/routes/clientRoutes.js:28) → `resetClients` in [clientController.js:1184](backend/src/controllers/clientController.js:1184)
- **Evidence (e2e DB):** `POST /api/clients/reset` with a **Staff** token → `200`, clients 6 → 3 (all real records deleted, demo seed re-inserted). Same endpoint on invoices/propagations is correctly Admin-only.
- **Impact:** Irrecoverable loss of all client data, projects, billing, documents, credentials by the lowest-privilege role.
- **Fix:** `router.post('/reset', requireRole([ROLES.ADMIN]), resetClients)` — and ideally disable all `/reset` endpoints when `NODE_ENV=production`.

#### SEC-02 — ✅ FIXED — Stored XSS via `/api/uploads` (HTML/SVG served from the app origin) → admin account takeover
- **Where:** [server.js:160-173](backend/src/server.js:160) (no extension/MIME allow-list), served by `express.static(UPLOAD_DIR)` at [server.js:156](backend/src/server.js:156)
- **Evidence:** Staff uploads `x.html` containing `<script>` → `GET /uploads/<name>.html` returns `200 text/html` from the same origin; `x.svg` with `onload` → `image/svg+xml`.
- **Impact:** A Staff user sends an Admin a link to the upload; the script runs on the CRM origin and reads `sessionStorage['tessly:token']` (the JWT is stored there — see SEC-16) → full Admin takeover. Applies wherever the SPA is served by the API (Docker/prod/staging).
- **Fix:** Allow-list extensions (`.png .jpg .jpeg .webp .pdf .docx .xlsx …`), reject `.html/.htm/.svg/.js/.xml`; serve `/uploads` with `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`; ideally serve uploads from a separate cookie-less domain; enforce a size cap.

#### SEC-03 — ✅ FIXED — Client login credentials stored in plaintext and returned to every role
- **Where:** `credentialSubSchema.password` in [Client.js:46](backend/src/models/Client.js:46); `GET /api/clients` has no projection for credentials ([clientController.js:688](backend/src/controllers/clientController.js:688)).
- **Evidence:** Staff `GET /api/clients` → `credentials[].password` present in clear text.
- **Impact:** Every Staff account (and any XSS/token theft) exposes customers' hosting/CMS/panel passwords.
- **Fix:** Encrypt at rest (AES-256-GCM with a key from env/KMS), exclude `credentials.password` from list responses (`.select('-credentials.password')`), add an explicit, audited "reveal" endpoint restricted to Admin/Manager.

#### SEC-04 — ✅ FIXED — No brute-force / rate limiting on login
- **Where:** [authRoutes.js:13](backend/src/routes/authRoutes.js:13); no rate limiter anywhere in [server.js](backend/src/server.js).
- **Evidence:** 25 consecutive wrong passwords for `admin` → all `401`, never `429`/lockout.
- **Impact:** Online password guessing against Admin accounts.
- **Fix:** `express-rate-limit` on `/api/auth/login` (e.g. 5/min per IP+identifier) plus progressive lockout per account; log failures.

#### SEC-05 — ✅ FIXED — CORS reflects any Origin with `credentials: true`
- **Where:** [server.js:47-59](backend/src/server.js:47) — both branches call `callback(null, true)`; also `origin.includes('localhost')` matches `evil-localhost.com`.
- **Evidence:** `Origin: https://evil.example` → `Access-Control-Allow-Origin: https://evil.example`, `Access-Control-Allow-Credentials: true`.
- **Impact:** Any website can make credentialed API calls and read responses. Currently softened by the `SameSite=Lax` cookie (not sent on cross-site fetch), but becomes full data theft for any same-site subdomain or if SameSite is ever relaxed. Rated High because it removes a whole defence layer.
- **Fix:** Exact allow-list: `origin: [process.env.CLIENT_ORIGIN, 'http://localhost:1234']`, reject everything else.

### 🟠 MEDIUM

| ID | Finding | Evidence | Fix |
|---|---|---|---|
| **SEC-06** ✅ FIXED | Logout does not revoke the JWT; `/refresh` renews a token forever (sliding, no absolute lifetime) | After `POST /api/auth/logout`, same token → `/api/auth/me 200` and `/api/auth/refresh 200` ([authRoutes.js:109](backend/src/routes/authRoutes.js:109)) | On logout rotate `user.authKey` (already checked in middleware) or keep a deny-list; add absolute session max-age (e.g. 7 days via `iat`/original-login claim). |
| **SEC-07** ✅ FIXED | Any user can punch attendance for any employee | Staff `POST /api/hr/staff-attendance/punch {biometricId:<other>}` → `201` ([hrRoutes.js:66](backend/src/routes/hrRoutes.js:66)) | Restrict to a device API key / HR role, or force `biometricId` = caller's own linked staff. |
| **SEC-08** ✅ FIXED | User input compiled as raw RegExp (crash + ReDoS) | `GET /api/clients?q=(` → `500 Invalid regular expression`; `?q[$ne]=x` → `500`. Sites: [clientController.js:673](backend/src/controllers/clientController.js:673), [:677](backend/src/controllers/clientController.js:677), [hrAttendanceController.js:21](backend/src/controllers/hrAttendanceController.js:21), [offerLetterController.js:55](backend/src/controllers/offerLetterController.js:55) | Use existing `safeContains()` from [hrCrud.js:90](backend/src/utils/hrCrud.js:90); coerce query params with `String()` and reject arrays/objects. |
| **SEC-09** ✅ FIXED | Missing security headers | No `X-Content-Type-Options`, `X-Frame-Options`, `HSTS`, `CSP`, `Referrer-Policy`; `X-Powered-By: Express` | `app.use(helmet())` + `app.disable('x-powered-by')`; tune CSP for the SPA. |
| **SEC-10** ✅ FIXED | Manager sees staff bank & salary data although policy says `hr.salary: false` | Manager `GET /api/staff` returns `accountNumber`, `ifscCode`, `salary` | Strip financial fields from staff list/detail unless `permissions.hr.salary`. |
| **SEC-11** ✅ FIXED | Staging runs with `NODE_ENV=staging` → demo users with public passwords (`admin/password123`) seeded, stack traces returned, cookie not `Secure` | [docker-compose.yml:68](docker-compose.yml:68) sets no `SEED_DEMO_USERS=false`; [seedUsers.js:101](backend/src/utils/seedUsers.js:101); [errorHandler.js:44](backend/src/middleware/errorHandler.js:44) | **Verify `.env.staging`.** Add `SEED_DEMO_USERS=false` to staging, gate stack traces on `NODE_ENV === 'development'`, `secure: NODE_ENV !== 'development'`. |
| **SEC-12** ✅ FIXED | Hard-coded fallback JWT secret in source | [rbac.js:11](backend/src/middleware/rbac.js:11). Locally a token forged with it for a **non-existent** user id → Admin `200`. Deploy script checks prod, but the app only warns. | Throw at startup if `JWT_SECRET` is missing and `NODE_ENV !== 'development'`; reject tokens whose `id` doesn't resolve to a DB user. |
| **SEC-13** ✅ FIXED | Mass-assignment surface | `{ ...req.body }` / `Object.assign(doc, req.body)` in [invoiceController.js:102](backend/src/controllers/invoiceController.js:102), [propagationController.js:88](backend/src/controllers/propagationController.js:88), [hrBranchController.js:69](backend/src/controllers/hrBranchController.js:69), [:96](backend/src/controllers/hrBranchController.js:96) | Pick an explicit allow-list of fields (as `updateStaff` already does). |

### 🟡 LOW / ℹ️ INFO

| ID | Finding | Location | Fix |
|---|---|---|---|
| SEC-14 | Plaintext password fallback (`stored === plain`) | [User.js:65](backend/src/models/User.js:65), [password.js:47](backend/src/utils/password.js:47) | Remove; force reset for any non-hashed record. |
| SEC-15 | MongoDB **admin** credentials committed in git history (`docker-compose.yml`) | `git log -S mongodb://` | Rotate that password (runbook step 6) — history cannot be un-published. |
| SEC-16 | JWT duplicated in `sessionStorage` (`tessly:token/jwt/authKey`) though an HttpOnly cookie exists | SPA bundle | Rely on the HttpOnly cookie only; keeps tokens out of reach of XSS. |
| SEC-17 | 40 MB JSON body limit on every route; uploads have no size/type quota | [server.js:62](backend/src/server.js:62) | 1 MB default; larger limit only on upload route; disk quota. |
| SEC-18 | Dev quick-login with seeded passwords shipped in the production bundle | `index-*.js` (`setPw(... 'marble88' : 'password123')`) | Gate behind `import.meta.env.DEV` so it is tree-shaken from prod. |
| SEC-19 | Stack traces in API errors (non-production) | [errorHandler.js:44](backend/src/middleware/errorHandler.js:44) | See SEC-11. |
| INFO-1 | `/api/health` (unauthenticated) exposes DB name and uptime | [server.js:131](backend/src/server.js:131) | Return only `status`. |
| INFO-2 | Login/refresh 500 handlers echo `error.message` | [authRoutes.js:97](backend/src/routes/authRoutes.js:97) | Generic message; log details server-side. |

---

## 0. Final re-test after all High + Medium fixes (2026-12-01)

| Check | Before fixes | After fixes |
|---|---|---|
| Live security probe (§3, 56 cases, fresh server) | 39 PASS / 17 FAIL | **51 PASS / 3 expected** ¹ |
| High-fix verification | — | **30 / 30** |
| Medium-fix verification | — | **29 / 29** |
| UI role/page audit (Admin/Manager/Staff × 45 routes) | 135 / 135 | **135 / 135**, 0 JS errors ² |
| Backend suites (16) | 12 green | **12 green** — same 4 seed-dependent suites (TEST-01), identical counts |
| `auth-hardening` suite | 21 tests | **30 / 30** (9 new regression tests) |

¹ Remaining probe "fails" are by design: **RBAC-16** probe body lacks required fields (400) — proven 403 with a complete body; **INJ-04** stack trace appears only when `NODE_ENV=development` (verified masked on `staging`); **HDR-02** HSTS is sent only on production/staging (HTTPS).
² Two audit runs mid-session timed out on the Staff sign-in step; it could not be reproduced afterwards (5 consecutive passing runs, including an instrumented one). Investigation found and fixed a real related edge case (stale-tab logout revoking a newer session via the shared cookie).

**Open items (not fixed):** Low/Info findings SEC-14 – SEC-19, INFO-1/2; TEST-01 (non-hermetic suites); rotating the MongoDB admin password in git history (SEC-15); removing existing demo accounts from the staging DB.

---

## 2a. Fix status — High findings (2026-12-01)

All five High findings are fixed and re-verified live on the isolated e2e server (31/31 verification checks pass).

| ID | Fix | Files |
|---|---|---|
| SEC-01 | `POST /api/clients/reset` now `requireRole([ROLES.ADMIN])` | [clientRoutes.js](backend/src/routes/clientRoutes.js) |
| SEC-02 | Upload allow-list (images, pdf, office, txt/csv/rtf, zip) → other types `415`; 15 MB cap → `413` (`UPLOAD_MAX_BYTES`); `/uploads` served with `nosniff`, a sandboxing CSP (except PDF) and `Content-Disposition: attachment` for non-image/PDF; upload error no longer echoes internals | [server.js](backend/src/server.js) |
| SEC-03 | Credential passwords encrypted at rest (AES-256-GCM, `enc:v1:` prefix) via schema setter/getter; existing plaintext migrated on startup (idempotent); passwords blanked in every `/api/clients` response for roles other than Admin/Manager (blank is ignored on update, so Staff edits never wipe a secret) | [secretBox.js](backend/src/utils/secretBox.js), [Client.js](backend/src/models/Client.js), [clientRoutes.js](backend/src/routes/clientRoutes.js), [server.js](backend/src/server.js) |
| SEC-04 | Login limiter: 5 failures per IP+account / 15 min → `429` + `Retry-After`; 50 failures per IP; success resets the account counter. Tunable via `LOGIN_MAX_FAILURES`, `LOGIN_MAX_FAILURES_PER_IP`, `LOGIN_WINDOW_MS`; `TRUST_PROXY` added so the real client IP is used behind nginx. Login 500 no longer echoes `error.message` | [loginLimiter.js](backend/src/middleware/loginLimiter.js), [authRoutes.js](backend/src/routes/authRoutes.js), [server.js](backend/src/server.js) |
| SEC-05 | CORS allow-list: `CLIENT_ORIGIN` (comma-separated) + `localhost`/`127.0.0.1` any port outside production (parsed with `URL`, so `evil-localhost.com` no longer matches); disallowed origins get no CORS headers. `X-Powered-By` removed | [server.js](backend/src/server.js) |

**Verification (e2e :5002):** Staff/Manager reset → 403 · `.html .htm .svg .js .xml`/no-ext → 415 · PNG inline + `nosniff` · DOCX → attachment · 16 MB → 413 · Admin/Manager see decrypted credentials, Staff list & detail blank · DB stores `enc:v1:` ciphertext · Staff edit with blank password keeps secret · 5 bad logins → 6th is 429 (even with the right password), other accounts unaffected, success resets counter · `https://evil.example` and `https://evil-localhost.com` get no `Access-Control-Allow-Origin`, `localhost:1234` does.

**Deploy actions required:** set `CREDENTIALS_KEY` (`openssl rand -hex 32`, different per environment, never change it afterwards) and `TRUST_PROXY=1` in `.env.live` / `.env.staging` (added to the `deploy/env.*.example` files). Until `CREDENTIALS_KEY` is set, credentials are encrypted with a key derived from `JWT_SECRET`; setting `CREDENTIALS_KEY` later is safe (old values still decrypt and are re-encrypted on next save).

**Behaviour changes to note:** Staff and custom roles no longer see client credential passwords; uploads of other file types are refused; a mistyped password 5× locks that account from that IP for 15 minutes.

---

## 2b. Fix status — Medium findings (2026-12-01)

All eight Medium findings are fixed and re-verified live on the isolated e2e server (29/29 checks), with permanent regression tests added to `backend/tests/auth-hardening.test.mjs` (now 30 tests).

| ID | Fix | Files |
|---|---|---|
| SEC-06 | Every JWT now carries a `jti` and the original sign-in time `sat`. `POST /api/auth/logout` verifies the token and records its `jti` in a new `RevokedToken` collection (TTL-indexed, auto-expires with the token); the auth middleware and `/refresh` reject revoked tokens (`TOKEN_REVOKED`). Only that session is signed out — other devices stay signed in. Refresh keeps `sat`, so a session can't be extended past `SESSION_MAX_AGE_SECONDS` (default 7 days → `SESSION_EXPIRED`). Logout prefers the tab's own token and clears the shared cookie only when it holds that same session (a stale tab can't sign out a newer session); the SPA's `performLogoutGlobal` now sends its own token. | [rbac.js](backend/src/middleware/rbac.js), [authRoutes.js](backend/src/routes/authRoutes.js), [RevokedToken.js](backend/src/models/RevokedToken.js), `frontend/assets/index-DG0_cRQu.js` |
| SEC-07 | `POST /api/hr/staff-attendance/punch`: Admin, Manager and custom roles with the Attendance page may punch for anyone; everyone else only for the staff profile linked to their own login (`PUNCH_NOT_ALLOWED`) | [hrRoutes.js](backend/src/routes/hrRoutes.js) |
| SEC-08 | New global `sanitizeRequest` strips `$`-operator and `__proto__/constructor/prototype` keys from every body and query; `q/search/month/category` always coerced to strings; regex sites escape input (`escapeRegex`) | [sanitize.js](backend/src/middleware/sanitize.js), [clientController.js](backend/src/controllers/clientController.js), [hrAttendanceController.js](backend/src/controllers/hrAttendanceController.js), [offerLetterController.js](backend/src/controllers/offerLetterController.js) |
| SEC-09 | Helmet-equivalent headers on every response (`nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, `COOP`, `Permissions-Policy`, HSTS on production/staging). CSP: API `default-src 'none'`; SPA `script-src 'self'` + SHA-256 hash of the inline pre-paint script (computed from the served `index.html` at startup), Google Fonts allowed. `X-Powered-By` removed. | [securityHeaders.js](backend/src/middleware/securityHeaders.js), [server.js](backend/src/server.js) |
| SEC-10 | Salary elements and bank fields are removed from every `/api/staff` response and ignored in create/update bodies unless the role has `hr.salary` (Admin by default) | [hrRoutes.js](backend/src/routes/hrRoutes.js) |
| SEC-11 | Staging gets `SEED_DEMO_USERS=false`; demo seeding now defaults to on only for `development`/`test`; stack traces only when `NODE_ENV=development`; 5xx messages masked outside development; session cookie `Secure` on production **and** staging; `TRUST_PROXY=1` added to both services | [docker-compose.yml](docker-compose.yml), [seedUsers.js](backend/src/utils/seedUsers.js), [errorHandler.js](backend/src/middleware/errorHandler.js), [authRoutes.js](backend/src/routes/authRoutes.js) |
| SEC-12 | Server refuses to start on production/staging without `JWT_SECRET`; outside test mode a validly signed token must belong to an existing user (non-ObjectId or unknown ids → 401). `.env` is now loaded before any module reads `process.env` (`config/env.js` imported first) — previously `JWT_SECRET` set only in `.env` was silently ignored. | [rbac.js](backend/src/middleware/rbac.js), [env.js](backend/src/config/env.js), [server.js](backend/src/server.js) |
| SEC-13 | Create/update handlers drop server-managed fields (`_id`, `id`, `__v`, `createdAt`, `updatedAt`); new invoices drop `paidAmount/balance/payment*` (payments only via `/:id/payment`, which posts the journal) | [sanitize.js](backend/src/middleware/sanitize.js), [invoiceController.js](backend/src/controllers/invoiceController.js), [propagationController.js](backend/src/controllers/propagationController.js), [hrBranchController.js](backend/src/controllers/hrBranchController.js) |

**Verification (e2e :5002):** token has `jti`+`sat` · revoked after logout (me + refresh 401) · second session unaffected · refresh keeps `sat` · 8-day-old session → `SESSION_EXPIRED` · forged-user tokens 401 · Staff punch for colleague 403, Manager 200 · `( (a+)+$ .* [` searches 200 and literal · `?q[$ne]=x`, `?q=a&q=b` 200 · `$gt` in login body stripped · `__proto__` stripped · API/SPA headers present, inline-script hash in CSP; SPA renders with fonts/theme and zero console errors · Manager staff list has no salary/bank fields, Admin does, Manager PUT can't change them · pre-paid invoice create → `paid=0, status=Sent` · branch update ignores `_id`.

**Test-suite change:** `auth-hardening.test.mjs` minted tokens for fake user ids (`'sec-staff'`) — exactly what SEC-12 now rejects — so it now mints them for the seeded users, and gained 9 tests for SEC-01/02/04/05/06/08/12 plus the multi-tab logout case.

**Behaviour changes to note:** a session ends 7 days after sign-in even with activity; Managers no longer see or edit staff pay/bank details; non-HR users can only punch their own attendance; staging no longer re-creates demo accounts (existing demo users in the staging DB are **not** removed — delete them or change their passwords).

---

## 3. Live API security test cases (isolated e2e server, :5002)

| ID | Area | Test case | Expected | Actual | Status |
|---|---|---|---|---|---|
| AUTH-01 | Auth | Admin login, valid credentials | 200 + JWT | 200, role Admin | ✅ PASS |
| AUTH-02 | Auth | Manager login | role Manager | 200, Manager | ✅ PASS |
| AUTH-03 | Auth | Staff login | role Staff | 200, Staff | ✅ PASS |
| AUTH-04 | Auth | Wrong password | 401 | 401 | ✅ PASS |
| AUTH-05 | Auth | Unknown user → same generic message (no enumeration) | identical | identical | ✅ PASS |
| AUTH-06 | Auth | NoSQL `{$ne:null}` in login body | no login | 401 | ✅ PASS |
| AUTH-07 | Auth | Regex wildcard `.*` as username | 401 | 401 | ✅ PASS |
| AUTH-08 | Auth | Test master password outside test mode | 401 | 401 | ✅ PASS |
| AUTH-09 | Auth | Protected API, no token | 401 | 401 | ✅ PASS |
| AUTH-10 | Auth | Malformed bearer token | 401 | 401 | ✅ PASS |
| AUTH-11 | Auth | `alg:none` forged token | 401 | 401 | ✅ PASS |
| AUTH-12 | Auth | Token signed with fallback secret from source | 401 | **200 (Admin)** — local env has no `JWT_SECRET` | ❌ FAIL (SEC-12) |
| AUTH-13 | Auth | Staff token + `X-User-Role: Admin` | 403 | 403 | ✅ PASS |
| AUTH-14 | Auth | Staff token + `?role=Admin` | 403 | 403 | ✅ PASS |
| AUTH-15 | Auth | `?x=/api/auth/login` public-path bypass | 401 | 401 | ✅ PASS |
| AUTH-16 | Auth | `/api/auth/login/../../roles` traversal | ≠200 | 401 | ✅ PASS |
| AUTH-17 | Auth | `/api/auth/me` role is server-derived | Staff | Staff | ✅ PASS |
| AUTH-18 | Session | Token rejected after logout | 401 | **200** | ❌ FAIL (SEC-06) |
| AUTH-19 | Session | Refresh after logout refused | 401 | **200** | ❌ FAIL (SEC-06) |
| AUTH-20 | Session | Refresh with invalid/expired token | 401 | 401 `REFRESH_TOKEN_EXPIRED` | ✅ PASS |
| AUTH-21 | Auth | 25 rapid failed logins throttled | 429/lockout | **401 ×25** | ❌ FAIL (SEC-04) |
| AUTH-22 | Session | Cookie flags | HttpOnly + SameSite | HttpOnly; SameSite=Lax | ✅ PASS |
| RBAC-01 | RBAC | Staff → `/api/invoices` | 403 | 403 | ✅ PASS |
| RBAC-02 | RBAC | Staff → `/api/accounts/dashboard` | 403 | 403 | ✅ PASS |
| RBAC-03 | RBAC | Staff → `/api/staff` | 403 | 403 | ✅ PASS |
| RBAC-04 | RBAC | Staff → `/api/hr/payroll` | 403 | 403 | ✅ PASS |
| RBAC-05 | RBAC | Manager → `/api/hr/payroll` | 403 | 403 | ✅ PASS |
| RBAC-06 | RBAC | Manager → `/api/salary-structures` | 403 | 403 | ✅ PASS |
| RBAC-07 | RBAC | Manager → `/api/roles` | 403 | 403 | ✅ PASS |
| RBAC-08 | RBAC | Manager `PUT /api/settings` | 403 | 403 | ✅ PASS |
| RBAC-09 | RBAC | Staff → `/api/settings/smtp` | 403 | 403 | ✅ PASS |
| RBAC-10 | RBAC | Staff `/api/settings` filtered to shared sections | 4 shared only | theme, invoiceSender, bankDetails, gstSettings | ✅ PASS |
| RBAC-11 | RBAC | Admin → `/api/roles` | 200 | 200 | ✅ PASS |
| RBAC-12 | RBAC | Manager → `/api/invoices` | 200 | 200 | ✅ PASS |
| RBAC-13 | RBAC | Staff `DELETE /api/clients/:id` | 403 | 403 | ✅ PASS |
| RBAC-14 | RBAC | Staff `POST /api/invoices/reset` | 403 | 403 | ✅ PASS |
| RBAC-15 | RBAC | Manager `POST /api/invoices/reset` | 403 | 403 | ✅ PASS |
| RBAC-16 | RBAC | Manager creates staff login with Admin access | 403 | 403 "Only Administrators can assign Admin-tier login access" | ✅ PASS |
| RBAC-17 | RBAC | Staff `POST /api/clients/reset` | 403 | **200, 6 → 3 clients** | ❌ FAIL (SEC-01) |
| RBAC-18 | RBAC | Staff punches attendance for another employee | 403 | **201** | ❌ FAIL (SEC-07) |
| UPL-01 | Upload | Staff uploads `.html`, served same-origin | rejected / attachment | **200 text/html** | ❌ FAIL (SEC-02) |
| UPL-02 | Upload | Staff uploads `.svg` with `onload` | rejected / sanitized | **image/svg+xml** | ❌ FAIL (SEC-02) |
| UPL-03 | Upload | `../../evil.js` filename traversal | random name in uploads dir | `/uploads/<ts>-<rand>.js` | ✅ PASS |
| DATA-01 | Exposure | Staff sees client credential passwords | masked | **plaintext** | ❌ FAIL (SEC-03) |
| DATA-02 | Exposure | Manager staff list bank/salary fields | hidden | **accountNumber, ifscCode, salary** | ❌ FAIL (SEC-10) |
| DATA-03 | Exposure | Password hash / authKey in responses | absent | absent | ✅ PASS |
| INJ-01 | Injection | `?q=(` client search | 200/400 | **500** | ❌ FAIL (SEC-08) |
| INJ-02 | Injection | User regex executed by DB (ReDoS) | escaped | executed | ❌ FAIL (SEC-08) |
| INJ-03 | Injection | `?q[$ne]=x` | <500 | **500** | ❌ FAIL (SEC-08) |
| INJ-04 | Errors | Stack trace in error body | none | **stack returned** | ❌ FAIL (SEC-19) |
| INJ-05 | Errors | Malformed JSON body | 400 | 400 | ✅ PASS |
| INJ-06 | Injection | HTML payload in client name | stored as text, escaped by React | 201; no app `dangerouslySetInnerHTML` sinks | ✅ PASS |
| HDR-01 | CORS | `Origin: https://evil.example` | not allowed | **reflected + credentials** | ❌ FAIL (SEC-05) |
| HDR-02 | Headers | helmet-style headers | present | **5 missing** | ❌ FAIL (SEC-09) |
| HDR-03 | Headers | `X-Powered-By` | absent | **Express** | ❌ FAIL (SEC-09) |
| HDR-04 | Info | `/api/health` disclosure | minimal | DB name + uptime | ✅ PASS (Info) |

---

## 4. Backend automated suites (DB `aedentek_crm_test`)

| Suite | Result | Notes |
|---|---|---|
| auth | ✅ pass | |
| rbac | ✅ 15/15 | |
| auth-hardening | ✅ 21/21 | |
| employee-rbac-auth-key | ✅ pass | |
| api | ✅ pass | |
| finance | ✅ pass | |
| client | ✅ pass | |
| hr | ✅ 134/134 | |
| accounts | ✅ 153/153 | |
| emi-fees | ✅ 61/61 | |
| branch | ❌ 1/5 | expects seeded "Bandra"/"Andheri" branches |
| emi | ❌ 27/29 | expects ≥3 seeded EMI plans |
| inward-expense | ❌ 1/3 | expects seeded expense + inward rows |
| dashboard-range | ❌ 13/15 | range assertions need seeded finance data |

**TEST-01 (defect in test harness):** these 4 suites call `connectDB()` but never run `seedHrData/seedAccountsData`; they only pass against a DB that a server start has already seeded. Make each suite seed its own fixtures (or call the seeders in setup) so CI is deterministic.

---

## 5. UI role/page E2E audit (Puppeteer, :5002)

Script: `frontend/test/audit-all-pages-and-roles.mjs` (`AUDIT_URL=http://localhost:5002`). Each role signs in through the real login form and visits all 45 routes.

| Role | Routes checked | Allowed & loaded | Correctly restricted (403 screen) | Failures |
|---|---|---|---|---|
| Admin | 45 | all | — | 0 |
| Manager | 45 | workspace, finance, accounts, HR basics, team | masters, salary/payroll/advances/adjustments, roles, branches, shifts, leave types, settings | 0 |
| Staff | 45 | today, clients, projects, deals, inbox, calendar, outreach, library, profile, support | finance, accounts, all HR, masters, team, settings | 0 |
| **Total** | **135** | | | **0 failed · 0 uncaught JS errors** |

**Note:** the UI guard is correct, but the UI is not the security boundary — SEC-01, SEC-03, SEC-07 and SEC-10 are reachable by calling the API directly even though the matching screens are hidden/restricted for that role.

---

## 6. Supply chain

`npm audit` — backend: 0 vulnerabilities · frontend: 0 vulnerabilities. Backend has a minimal dependency set (express, mongoose, jsonwebtoken, bcryptjs, cors, morgan, dotenv).

---

## 7. Recommended fix order

1. **Today:** SEC-01 (one-line `requireRole`), SEC-02 (upload allow-list + `nosniff` + attachment), SEC-05 (CORS allow-list), SEC-15 (rotate Mongo admin password).
2. **This week:** SEC-03 (encrypt + hide credentials), SEC-04 (rate limit), SEC-06 (rotate `authKey` on logout), SEC-07, SEC-08, SEC-09 (`helmet`), SEC-10, SEC-11 (staging env).
3. **Next sprint:** SEC-12 fail-fast secret, SEC-13 field allow-lists, SEC-14/16/17/18 hardening, TEST-01 hermetic tests.
4. Add the probe cases in §3 as a permanent `backend/tests/security.test.mjs` regression suite.
