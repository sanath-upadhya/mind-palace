#!/usr/bin/env bash
# Pull-based release deployer for Mind Palace (mind.sanathupadhya.com).
#
# Run by mind-palace-deploy.timer every ~5 minutes as:
#   bash /opt/mind-palace/deploy/auto-deploy.sh
#
# Flow:
#   1. Pull ghcr.io/sanath-upadhya/mind-palace-backend:latest and
#      ghcr.io/sanath-upadhya/mind-palace-web:latest.
#   2. If both image IDs match the running containers, exit quietly.
#   3. Otherwise back up the database (when backups are on), tag the currently
#      running images for rollback, bring up the new images via
#      docker-compose.prod.yml, and check /healthz + /api/health.
#   4. If health checks fail, record the failed pair in .deploy-state (so it is
#      not retried every 5 minutes) and roll back to the previous images.
#
# Deliberately NOT done here: `git pull` of this checkout. Image releases are
# automatic; compose/script/systemd changes are pulled manually. The postgres
# volume (mindpalace_pgdata) is never touched.
#
# Switched off on purpose: when App controls on sanathupadhya.com (server-edge's app-switch)
# has Mind Palace switched off, it's listed in /var/lib/app-switch/off.json, and this deployer
# does nothing at all, not even a pull. Without this, its stopped containers would look like "no
# running release" and the next cycle would start them again within 5 minutes. Switching it on
# again in App controls removes it from that file, and the next cycle deploys any newer release
# as usual.
#
# Secrets: from .env, or, when .env sets
#   COMPOSE_FILE=docker-compose.prod.yml:docker-compose.openbao.yml
# from the server's shared OpenBao: before each deploy, the one-off secrets-init container copies
# them into their volume (docker-compose.openbao.yml, README.md "Secrets in OpenBao"). If
# that fails, nothing is deployed and the running release stays. Either way, a release isn't
# deployed while a required secret is missing (deploy.config_invalid).
#
# Optional environment overrides:
#   MINDPALACE_APP_DIR       compose directory (default /opt/mind-palace)
#   MINDPALACE_COMPOSE_FILE  compose file(s), colon-separated (default: COMPOSE_FILE from .env, else
#                            docker-compose.prod.yml)
#   MINDPALACE_BACKEND_IMAGE backend image (default GHCR :latest)
#   MINDPALACE_WEB_IMAGE     web image (default GHCR :latest)
#   MINDPALACE_HEALTH_URL    web health endpoint (default http://127.0.0.1:3500/healthz)
#   MINDPALACE_API_HEALTH_URL API health endpoint (default http://127.0.0.1:3500/api/health)
#   MINDPALACE_SWITCH_OFF_FILE App controls' list of switched-off apps (default /var/lib/app-switch/off.json)

set -uo pipefail

APP_DIR="${MINDPALACE_APP_DIR:-/opt/mind-palace}"
BACKEND_IMAGE="${MINDPALACE_BACKEND_IMAGE:-ghcr.io/sanath-upadhya/mind-palace-backend:latest}"
WEB_IMAGE="${MINDPALACE_WEB_IMAGE:-ghcr.io/sanath-upadhya/mind-palace-web:latest}"
HEALTH_URL="${MINDPALACE_HEALTH_URL:-http://127.0.0.1:3500/healthz}"
API_HEALTH_URL="${MINDPALACE_API_HEALTH_URL:-http://127.0.0.1:3500/api/health}"
ROLLBACK_BACKEND="mind-palace-backend:rollback"
ROLLBACK_WEB="mind-palace-web:rollback"
STATE_FILE="$APP_DIR/.deploy-state"
UP_TIMEOUT=300

json_escape() {
  local value="$1"
  value="${value//\\/\\\\}"
  value="${value//\"/\\\"}"
  printf '%s' "${value//[[:cntrl:]]/ }"
}

# log LEVEL EVENT MESSAGE writes one JSON line; event names are listed in docs/logging.md.
log() {
  printf '{"@timestamp":"%s","level":"%s","service":"mind-palace-deploy","event":"%s","message":"%s"}\n' \
    "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$1" "$2" "$(json_escape "$3")"
}

# systemd stops a run that exceeds TimeoutStartSec, possibly halfway through a deploy.
trap 'log ERROR deploy.interrupted "deploy run was stopped before it finished"; exit 143' TERM INT

cd "$APP_DIR" || { log ERROR deploy.config_invalid "cannot cd to $APP_DIR"; exit 1; }

# Which compose files: the override, else .env's COMPOSE_FILE (which docker compose reads too, so
# commands by hand use the same files), else the production file. Set here, not taken from the
# calling shell, where another app's shortcut may have set its own.
env_setting() { [ -f .env ] && sed -n "s/^$1=//p" .env | tail -n 1 | tr -d "\"'\r"; }
COMPOSE_FILE="${MINDPALACE_COMPOSE_FILE:-$(env_setting COMPOSE_FILE)}"
export COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"
unset COMPOSE_PROJECT_NAME
case ":$COMPOSE_FILE:" in
  *:docker-compose.openbao.yml:*) OPENBAO=1 ;;
  *) OPENBAO=0 ;;
esac

# One deploy at a time; a slow pull/restart must not stack up timer runs.
exec 9>"$APP_DIR/.deploy.lock"
if ! flock -n 9; then
  log INFO deploy.already_running "another deploy is already running; skipping this cycle"
  exit 0
fi

# Switched off on purpose with App controls (see the top of this file): leave it off.
SWITCH_OFF_FILE="${MINDPALACE_SWITCH_OFF_FILE:-/var/lib/app-switch/off.json}"
if [ -f "$SWITCH_OFF_FILE" ] && grep -q '"mind"' "$SWITCH_OFF_FILE"; then
  exit 0  # quiet: this runs every 5 minutes while the app is off
fi

check_health() {
  local attempt
  for attempt in 1 2 3 4 5 6; do
    if curl -sf --max-time 5 "$HEALTH_URL" >/dev/null \
      && curl -sf --max-time 5 "$API_HEALTH_URL" >/dev/null; then
      return 0
    fi
    sleep 5
  done
  return 1
}

compose_up() {
  MINDPALACE_BACKEND_IMAGE="$1" MINDPALACE_WEB_IMAGE="$2" \
    timeout "$UP_TIMEOUT" docker compose up --detach --wait
}

running_image_id() {
  local service="$1" cid
  cid="$(docker compose ps -q "$service" 2>/dev/null || true)"
  if [ -n "$cid" ]; then
    docker inspect --format '{{.Image}}' "$cid" 2>/dev/null || true
  fi
}

if ! docker pull --quiet "$BACKEND_IMAGE" >/dev/null; then
  log ERROR deploy.pull_failed "docker pull $BACKEND_IMAGE failed (registry unreachable or package not public?)"
  exit 1
fi
if ! docker pull --quiet "$WEB_IMAGE" >/dev/null; then
  log ERROR deploy.pull_failed "docker pull $WEB_IMAGE failed (registry unreachable or package not public?)"
  exit 1
fi

pulled_backend_id="$(docker image inspect --format '{{.Id}}' "$BACKEND_IMAGE")"
pulled_web_id="$(docker image inspect --format '{{.Id}}' "$WEB_IMAGE")"
pulled_pair="${pulled_backend_id}|${pulled_web_id}"

running_backend_id="$(running_image_id backend)"
running_web_id="$(running_image_id web)"
running_pair="${running_backend_id}|${running_web_id}"

if [ "$pulled_pair" = "$running_pair" ]; then
  exit 0
fi

if [ -f "$STATE_FILE" ]; then
  failed_pair="$(head -n 1 "$STATE_FILE")"
  if [ "$pulled_pair" = "$failed_pair" ]; then
    log WARN deploy.release_blocked "skipping $pulled_pair: this release failed a previous deploy; push a fixed release to retry"
    exit 0
  fi
fi

# The secrets, before anything changes: checked in .env, or copied from OpenBao into their volume.
if [ "$OPENBAO" -eq 1 ]; then
  if ! init_out="$(docker compose --profile openbao-init run --rm --no-deps -T secrets-init 2>&1)"; then
    log ERROR deploy.config_invalid "could not copy the secrets from OpenBao: $(printf '%s' "$init_out" | tail -n 3 | tr '\n' ' '); the running release stays"
    exit 1
  fi
else
  for name in POSTGRES_PASSWORD MINDPALACE_OWNER_TOKEN; do
    if [ -z "$(env_setting "$name")" ]; then
      log ERROR deploy.config_invalid "$name is missing from .env (or add docker-compose.openbao.yml to COMPOSE_FILE); the running release stays"
      exit 1
    fi
  done
fi

# A backup before the new release starts (its migrations only go forward), when backups are on
# (docker-compose.backup.yml) and the backup service runs. If it fails, nothing is deployed.
if [ -n "$(docker compose ps --status running --quiet backup 2>/dev/null)" ]; then
  if ! backup_out="$(docker compose exec -T backup backup.sh 2>&1)"; then
    log ERROR deploy.backup_failed "the backup before the deploy failed: $(printf '%s' "$backup_out" | tail -n 2 | tr '\n' ' '); the running release stays"
    exit 1
  fi
fi

log INFO deploy.started "new release backend=$pulled_backend_id web=$pulled_web_id (running backend=${running_backend_id:-none} web=${running_web_id:-none}); deploying"

rollback_available=0
if [ -n "$running_backend_id" ] && [ -n "$running_web_id" ]; then
  if docker tag "$running_backend_id" "$ROLLBACK_BACKEND" 2>/dev/null \
    && docker tag "$running_web_id" "$ROLLBACK_WEB" 2>/dev/null; then
    rollback_available=1
  else
    log WARN deploy.rollback_unavailable "could not tag running images for rollback; rollback will NOT be available for this deploy"
  fi
fi

if compose_up "$BACKEND_IMAGE" "$WEB_IMAGE" && check_health; then
  rm -f "$STATE_FILE"
  log INFO deploy.succeeded "backend=$pulled_backend_id web=$pulled_web_id, health checks passed"
  exit 0
fi

log ERROR deploy.failed "release did not start or failed health checks: backend=$pulled_backend_id web=$pulled_web_id; recording failed release pair"
printf '%s\nfailed %s\n' "$pulled_pair" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >"$STATE_FILE"

if [ "$rollback_available" -eq 1 ]; then
  log WARN deploy.rollback_started "rolling back to previous backend=$running_backend_id web=$running_web_id"
  if compose_up "$ROLLBACK_BACKEND" "$ROLLBACK_WEB" && check_health; then
    log WARN deploy.rollback_succeeded "previous version restored and healthy"
  else
    log ERROR deploy.rollback_failed "rollback also failed health checks; manual intervention needed"
  fi
else
  log ERROR deploy.rollback_failed "no rollback images available; manual intervention needed"
fi
exit 1
