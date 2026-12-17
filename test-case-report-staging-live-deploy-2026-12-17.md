# Staging & Live Deployment Test Case Report — Aedentek CRM (Real-Time Live Sync & Client Expenses)

**Deployment Timestamp:** 2026-12-17 10:21 UTC (15:51 IST)  
**VPS Host:** `201.18.218.148` (`/var/www/aedentek-crm-docker`)  
**Previous Live Commit:** `8dcf8a4`  
**Deployed Commit:** `2300736` (`main` pushed to `https://github.com/aedentekgit/aedentek.git`)  
**Deploy Method:** Pre-deploy MongoDB backups (`mongodump`) → `git push origin main` → `/var/www/aedentek-crm-docker/deploy/aedentek-crm-deploy.sh` (`docker compose build` + `docker compose up -d` + automated Staging & Live smoke verification)

---

## 1. Deployed Environments

| Environment | Container | Image Tag | Internal Binding | Nginx / Public URL | Database |
|---|---|---|---|---|---|
| **Staging** | `aedentek-crm-staging` | `aedentekgithub/aedentek-crm:staging` | `127.0.0.1:5064->5000/tcp` | `http://staging.crm.aedentek.com` (Nginx vhost) | `aedentek_crm_staging` |
| **Live (Production)** | `aedentek-crm-live` | `aedentekgithub/aedentek-crm:latest` | `127.0.0.1:5063->5000/tcp` | `https://crm.aedentek.com` (`https://crm.aedentek.in` → `301` redirect) | `aedentek_crm_live` |

> Previous container images were tagged `-rollback` prior to rebuild (`aedentekgithub/aedentek-crm:latest-rollback` & `aedentekgithub/aedentek-crm:staging-rollback`).

---

## 2. Pre-Deployment Checks & Database Backups

| ID | Step | Observed Outcome | Status |
|---|---|---|---|
| **PRE-01** | Local API/SSE & Expense Client suite ([live-sync-and-expense-client.test.mjs](file:///Users/aedenteka/Downloads/Projects/CRM/Aedentek%20CRM/Aedentek%20CRM/backend/tests/live-sync-and-expense-client.test.mjs)) | `6 / 6` PASS | **PASS** |
| **PRE-02** | Local Auth/RBAC/Branch regression suites (`auth-hardening`, `branch-global`, `rbac-complete-fix`, `rbac-matrix`, `user-logins`) | `56 / 56` assertions PASS across 5 suites | **PASS** |
| **PRE-03** | Local Multi-Tab Chromium E2E ([e2e-live-sync-and-expense-ui.mjs](file:///Users/aedenteka/.gemini/antigravity/brain/183e06ec-72f1-4d41-ae1c-6586c9778e3e/scratch/e2e-live-sync-and-expense-ui.mjs)) | `8 / 8` checks PASS (`0` console/page errors) | **PASS** |
| **PRE-04** | Git commit & push (`8dcf8a4..2300736`) to `origin/main` | `22` files committed & pushed cleanly | **PASS** |
| **PRE-05** | Live & Staging `mongodump` backups on VPS | `/root/backups/aedentek_crm_live-20261217-102102.archive` (`43K`), `/root/backups/aedentek_crm_staging-20261217-102102.archive` (`42K`) | **PASS** |

---

## 3. Staging & Live Post-Deployment Verification

| ID | Target | Test Case | Expected Result | Observed Result | Status |
|---|---|---|---|---|---|
| **DEP-01** | VPS Repo | Deployed commit verification | `2300736` | `2300736` | **PASS** |
| **DEP-02** | Staging (`127.0.0.1:5064`) | `deploy/aedentek-crm-deploy.sh check` | `health=200`, unauth/mock/`?role=Admin`/backdoor/old-secret=`401` | All `6` smoke checks passed (`aedentek_crm_staging`) | **PASS** |
| **DEP-03** | Live (`127.0.0.1:5063`) | `deploy/aedentek-crm-deploy.sh check` | `health=200`, unauth/mock/`?role=Admin`/backdoor/old-secret=`401` | All `6` smoke checks passed (`aedentek_crm_live`) | **PASS** |
| **DEP-04** | Live HTTPS (`crm.aedentek.com`) | `GET https://crm.aedentek.com/api/health` | `200`, `database.name === aedentek_crm_live` | `200`, `db=aedentek_crm_live` | **PASS** |
| **DEP-05** | Legacy `.in` Redirect | `GET https://crm.aedentek.in/api/health` | `301` → `https://crm.aedentek.com/api/health` | `301` → `https://crm.aedentek.com/api/health` | **PASS** |
| **DEP-06** | Staging Nginx Vhost | `GET http://staging.crm.aedentek.com/api/health` (`--resolve`) | `200`, `aedentek_crm_staging`, `X-Robots-Tag: noindex, nofollow, noarchive` | Verified (`200` + `noindex` header + `aedentek_crm_staging`) | **PASS** |
| **DEP-07** | Live & Staging SSE Route Guard | Unauthenticated `GET /api/events` | `401` on both Live & Staging | Live `401`, Staging `401` | **PASS** |
| **DEP-08** | Live Updated Frontend Bundles | Inspect `/assets/ui-D4_WaMI9.js`, `/assets/accounts-Acc7mK2p.js`, `/assets/pager.js` | Contains `initLiveSyncRuntime`, `useLiveSync`, `Expense type`, client validation | Verified (`159,309` B, `228,378` B, `6,467` B) | **PASS** |
| **DEP-09** | Staging Updated Frontend Bundles | Inspect Staging `/assets/ui-D4_WaMI9.js` & `/assets/accounts-Acc7mK2p.js` | Contains `initLiveSyncRuntime` & `Please select a client for a client expense` | Verified via Staging Nginx | **PASS** |
| **DEP-10** | Direct Container Port Isolation | Probe `201.18.218.148:5063` & `:5064` externally | Blocked externally (`TIMEOUT`) | `5063=TIMEOUT`, `5064=TIMEOUT` | **PASS** |
| **DEP-11** | Live Headless Browser Check | Puppeteer load of `https://crm.aedentek.com/login` + bundle check | Login renders cleanly with `0` console/page errors | `hasForm: true`, `hasBtn: true`, `uiOk: true`, `acctOk: true`, `errors: 0` | **PASS** |
| **DEP-12** | Co-Hosted Services Audit | `docker ps` + `pm2 jlist` | All other VPS containers & PM2 apps undisturbed | `shaz-live/staging`, `smartfin-live/staging`, `mongodb` & active PM2 APIs online (`0` restarts) | **PASS** |
