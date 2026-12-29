#!/usr/bin/env bash
# =====================================================================
# Aedentek CRM (Tessly) — Environment-scoped VPS deploy script
# Invoked by .github/workflows/deploy.yml (or manually on the VPS as root):
#   bash ./deploy.sh staging    # Build & deploy Staging container (:5064) only
#   bash ./deploy.sh live       # Build & deploy Live container (:5063) only
#   bash ./deploy.sh all        # Build & deploy Staging, then Live
#   bash ./deploy.sh check      # Run health + Phase 0 smoke checks only
#   bash ./deploy.sh rollback staging|live|all
# =====================================================================
set -euo pipefail

APP_DIR="${APP_DIR:-/var/www/aedentek-crm-docker}"
cd "$APP_DIR"

LIVE_IMG="aedentekgithub/aedentek-crm:latest"
STAGING_IMG="aedentekgithub/aedentek-crm:staging"
LIVE_URL="http://127.0.0.1:5063"
STAGING_URL="http://127.0.0.1:5064"
OLD_FALLBACK_SECRET="aedentek-crm-secure-jwt-secret-key-2026"

red()   { printf '\033[31m%s\033[0m\n' "$*"; }
green() { printf '\033[32m%s\033[0m\n' "$*"; }

check_env_file() {
  local f=$1
  if [ ! -f "$f" ]; then
    red "  missing $APP_DIR/$f (copy deploy/env.${f#.env.}.example and fill it in)"
    return 1
  fi
  local secret uri
  secret=$(grep -E '^JWT_SECRET=' "$f" | cut -d= -f2- || true)
  uri=$(grep -E '^MONGODB_URI=' "$f" | cut -d= -f2- || true)
  if [ ${#secret} -lt 32 ] || [[ "$secret" == REPLACE* ]] || [ "$secret" = "$OLD_FALLBACK_SECRET" ]; then
    red "  $f: JWT_SECRET missing, too short (<32 chars), or still the placeholder"
    return 1
  fi
  if [ -z "$uri" ] || [[ "$uri" == *REPLACE* ]]; then
    red "  $f: MONGODB_URI missing or still the placeholder"
    return 1
  fi
  if [ "$(stat -c %a "$f" 2>/dev/null || echo 600)" != "600" ]; then
    chmod 600 "$f"
  fi
  return 0
}

preflight() {
  local target=${1:-all}
  echo "==> Preflight ($target)"
  local ok=1
  if [ "$target" = "staging" ] || [ "$target" = "all" ]; then
    check_env_file .env.staging || ok=0
  fi
  if [ "$target" = "live" ] || [ "$target" = "all" ]; then
    check_env_file .env.live || ok=0
  fi
  if [ -f .env.live ] && [ -f .env.staging ]; then
    local s1 s2
    s1=$(grep -E '^JWT_SECRET=' .env.live 2>/dev/null | cut -d= -f2- || true)
    s2=$(grep -E '^JWT_SECRET=' .env.staging 2>/dev/null | cut -d= -f2- || true)
    if [ -n "$s1" ] && [ "$s1" = "$s2" ]; then
      red "  live and staging must use different JWT_SECRET values"
      ok=0
    fi
  fi
  [ "$ok" = 1 ] || { red "Preflight failed — nothing was changed."; exit 1; }
  green "  env files OK"
}

code() { curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$@" || echo 000; }

smoke() {
  local name=$1 url=$2 svc=$3 fail=0
  echo "==> Smoke tests: $name ($url)"
  local c
  c=$(code "$url/api/health");                       [ "$c" = 200 ] && green "  health                       200" || { red "  health                       $c (expected 200)"; fail=1; }
  c=$(code "$url/api/clients");                      [ "$c" = 401 ] && green "  API without login            401" || { red "  API without login            $c (expected 401)"; fail=1; }
  c=$(code "$url/api/clients" -H 'Authorization: Bearer admin-token');
                                                     [ "$c" = 401 ] && green "  mock admin-token             401" || { red "  mock admin-token             $c (expected 401)"; fail=1; }
  c=$(code "$url/api/clients?role=Admin");           [ "$c" = 401 ] && green "  ?role=Admin                  401" || { red "  ?role=Admin                  $c (expected 401)"; fail=1; }
  c=$(code -X POST "$url/api/auth/login" -H 'Content-Type: application/json' -d '{"email":"admin@tessly.local","password":"dev1234"}')
                                                     [ "$c" = 401 ] && green "  dev1234 backdoor login       401" || { red "  dev1234 backdoor login       $c (expected 401)"; fail=1; }
  local forged
  forged=$(docker compose exec -T "$svc" node -e "process.stdout.write(require('jsonwebtoken').sign({id:'x',role:'Admin',accessLevel:'Admin'},'$OLD_FALLBACK_SECRET',{expiresIn:'5m'}))" 2>/dev/null || true)
  if [ -n "$forged" ]; then
    c=$(code "$url/api/clients" -H "Authorization: Bearer $forged")
    [ "$c" = 401 ] && green "  token with old secret        401" || { red "  token with old secret        $c (expected 401) — JWT_SECRET not applied"; fail=1; }
  else
    red "  could not mint test token inside $svc"
    fail=1
  fi
  return $fail
}

rollback_one() {
  local svc=$1 img=$2
  echo "==> Rollback $svc to previous image"
  if docker image inspect "$img-rollback" >/dev/null 2>&1; then
    docker tag "$img-rollback" "$img"
    docker compose up -d --no-deps --no-build --force-recreate "$svc"
    sleep 6
    docker compose ps "$svc"
  else
    red "  no rollback image for $svc ($img-rollback)"
    return 1
  fi
}

deploy_service() {
  local svc=$1 img=$2 url=$3
  preflight "$svc"

  echo "==> Saving current $svc image for rollback"
  docker image inspect "$img" >/dev/null 2>&1 && docker tag "$img" "$img-rollback" || true

  echo "==> Building & restarting $svc ($url)"
  docker compose build "$svc"
  docker compose up -d --no-deps "$svc"

  echo "==> Waiting for $svc readiness (up to 60s)"
  local ready=0
  for i in $(seq 1 30); do
    if [ "$(code "$url/api/health")" = 200 ]; then
      ready=1
      break
    fi
    sleep 2
  done
  [ "$ready" = 1 ] || red "  $svc did not become ready within 60s"
  docker compose ps "$svc"

  echo "==> Database ($svc)"
  curl -s "$url/api/health" | python3 -c "import json,sys;print('  ${svc} db:', json.load(sys.stdin)['database']['name'])" || true

  if ! smoke "$svc" "$url" "$svc"; then
    red "$svc smoke tests failed — rolling back $svc."
    rollback_one "$svc" "$img" || true
    exit 1
  fi
  green "==> $svc deploy OK"
}

TARGET="${1:-all}"
case "$TARGET" in
  staging)
    deploy_service staging "$STAGING_IMG" "$STAGING_URL"
    ;;
  live)
    deploy_service live "$LIVE_IMG" "$LIVE_URL"
    ;;
  all|deploy)
    deploy_service staging "$STAGING_IMG" "$STAGING_URL"
    deploy_service live "$LIVE_IMG" "$LIVE_URL"
    ;;
  check)
    s=0
    smoke staging "$STAGING_URL" staging || s=1
    smoke live "$LIVE_URL" live || s=1
    exit $s
    ;;
  rollback)
    rb_target="${2:-all}"
    case "$rb_target" in
      staging) rollback_one staging "$STAGING_IMG" ;;
      live)    rollback_one live "$LIVE_IMG" ;;
      all)     rollback_one staging "$STAGING_IMG"; rollback_one live "$LIVE_IMG" ;;
      *)       red "Unknown rollback target: $rb_target"; exit 1 ;;
    esac
    ;;
  *)
    red "Usage: bash ./deploy.sh [staging|live|all|check|rollback]"
    exit 1
    ;;
esac
