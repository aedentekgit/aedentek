# Deployment & Verification Test Case Report — Aedentek CRM (Staging & Live)

**Deployment Date:** 2026-12-17 (IST)  
**VPS Host:** `201.18.218.148` (`srv2044180`, Ubuntu Linux, Hostinger VPS)  
**Server Directory:** `/var/www/aedentek-crm-docker`  
**Previous Commit:** `725c973`  
**Deployed Commit:** `b3a9c2c` (`main` pushed to `https://github.com/aedentekgit/aedentek.git`)  
**Deploy Method:** Database Backups → GitHub `origin/main` → `deploy/aedentek-crm-deploy.sh` (`docker compose build` + `docker compose up -d` + automated smoke checks)  
**Overall Result:** **PASS (19/19 checks passed)**

---

## 1. Environments Deployed

| Environment | Container Name | Image | Internal Binding | Nginx / Public Endpoint | MongoDB Database |
|---|---|---|---|---|---|
| **Live (Production)** | `aedentek-crm-live` | `aedentekgithub/aedentek-crm:latest` | `127.0.0.1:5063->5000/tcp` | `https://crm.aedentek.com` (`https://crm.aedentek.in` → `301` redirect) | `aedentek_crm_live` |
| **Staging** | `aedentek-crm-staging` | `aedentekgithub/aedentek-crm:staging` | `127.0.0.1:5064->5000/tcp` | `http://staging.crm.aedentek.com` (via Nginx vhost; see DNS note below) | `aedentek_crm_staging` |

> **DNS Note for Staging:** `crm.aedentek.com` and `crm.aedentek.in` resolve in public DNS to `201.18.218.148`, whereas `staging.crm.aedentek.com` and `dev.crm.aedentek.com` do not currently have public DNS `A` records configured. Staging is running, routed via Nginx on port 80 (verified with `--resolve staging.crm.aedentek.com:80:201.18.218.148`), and ready for TLS activation once DNS `A` records are added.

---

## 2. Pre-Deployment Verification & Database Backups

| Step | Action | Observed Result | Status |
|---|---|---|---|
| **PRE-01** | Pre-commit backend regression suites (`branch-global.test.mjs`, `rbac-complete-fix.test.mjs`, `rbac-matrix.test.mjs`, `user-logins.test.mjs`) | `4/4` test suites passed locally (`0` failures) | **PASS** |
| **PRE-02** | Git commit & push local fixes to `origin/main` | Committed `66` files (`b3a9c2c`) and pushed `725c973..b3a9c2c` | **PASS** |
| **PRE-03** | Live MongoDB backup (`/root/backups/aedentek_crm_live-20261217-081127.archive`) | Archived via `mongodump` (`43K` gzip archive) + rollback commit recorded (`725c973`) | **PASS** |
| **PRE-04** | Staging MongoDB backup (`/root/backups/aedentek_crm_staging-20261217-081127.archive`) | Archived via `mongodump` (`42K` gzip archive) | **PASS** |

---

## 3. Staging & Live Smoke + E2E Test Cases (Post-Deploy)

| Test ID | Target | Test Case | Expected Result | Observed Result | Status |
|---|---|---|---|---|---|
| **TC-DEP-01** | Staging (`127.0.0.1:5064`) | `GET /api/health` | `200`, `database.name === aedentek_crm_staging` | `200`, `aedentek_crm_staging` | **PASS** |
| **TC-DEP-02** | Live (`127.0.0.1:5063`) | `GET /api/health` | `200`, `database.name === aedentek_crm_live` | `200`, `aedentek_crm_live` | **PASS** |
| **TC-DEP-03** | Live Public HTTPS | `GET https://crm.aedentek.com/api/health` | `200`, `aedentek_crm_live` | `200`, `database.name: "aedentek_crm_live"` | **PASS** |
| **TC-DEP-04** | Legacy Domain Redirect | `GET https://crm.aedentek.in/api/health` | `301` → `https://crm.aedentek.com/api/health` | `301` → `https://crm.aedentek.com/api/health` | **PASS** |
| **TC-DEP-05** | Staging Nginx Vhost | `http://staging.crm.aedentek.com` (`--resolve` to `201.18.218.148`) | `200`, `X-Robots-Tag: noindex, nofollow, noarchive`, `20261217d` assets | `200`, `noindex` header + `?v=20261217d` served | **PASS** |
| **TC-DEP-06** | Live Frontend HTML (`b3a9c2c`) | `GET https://crm.aedentek.com/` | Serves `?v=20261217d` CSS + `@page { size: A4 portrait; margin: 0; }` | Verified (`17,607` bytes, markers present) | **PASS** |
| **TC-DEP-07** | Live Finance Bundle (`b3a9c2c`) | `GET https://crm.aedentek.com/assets/finance-DfxZzuIj.js` | Updated `SpecHeader`/`SpecFooter` (`BILL OF SUPPLY` pill removed) | Verified (`327,053` bytes, no `'BILL OF SUPPLY'`) | **PASS** |
| **TC-DEP-08** | Live & Staging Auth Guard | Unauthenticated `GET /api/clients` | `401` | Live `401`, Staging `401` | **PASS** |
| **TC-DEP-09** | Live & Staging Mock Token Guard | `Authorization: Bearer admin-token` | `401` | Live `401`, Staging `401` | **PASS** |
| **TC-DEP-10** | Live & Staging Role Query Guard | `GET /api/clients?role=Admin` | `401` | Live `401`, Staging `401` | **PASS** |
| **TC-DEP-11** | Live & Staging Backdoor Guard | `POST /api/auth/login` with legacy `dev1234` credentials | `401` | Live `401`, Staging `401` | **PASS** |
| **TC-DEP-12** | Live & Staging Old Secret Guard | JWT forged with deprecated fallback secret | `401` | Live `401`, Staging `401` | **PASS** |
| **TC-DEP-13** | External Firewall / Binding | Direct fetch `http://201.18.218.148:5063` & `:5064` | Blocked / unreachable externally | Both `:5063` & `:5064` timed out / refused | **PASS** |
| **TC-DEP-14** | Live Headless Browser UI | Puppeteer visit to `https://crm.aedentek.com/login` | Form renders cleanly with `0` console/page errors | `hasForm: true`, `hasSignInBtn: true`, `0` errors | **PASS** |
| **TC-DEP-15** | Container Log & Startup Audit | `docker compose logs` for `live` & `staging` | `SEED_DEMO_USERS=false`, Mongo connected cleanly | Confirmed (`[Seed] Demo user seeding disabled`) | **PASS** |

---

## 4. Co-Hosted VPS Services Isolation Check (Post-Deploy)

All other projects running on VPS `201.18.218.148` remained online and untouched:

- **Docker Containers:** `shaz-live` (Up 15h), `shaz-staging` (Up 15h), `smartfin-live` (Up 9d), `smartfin-staging` (Up 9d), `mongodb` (Up 6d).
- **PM2 Processes:** `abayamcrm-live`, `abayamcrm-staging`, `jayammeterauto-live-api`, `jayammeterauto-staging-api`, `makkalmeterauto-live-api`, `makkalmeterauto-staging-api`, `meterautoapp-live-api`, `meterautoapp-staging-api`, `vaagaimeterauto-live-api` all remain `online` (`restarts=0`); `vaagaimeterauto-staging-api` remains in its pre-deploy `stopped` state.
