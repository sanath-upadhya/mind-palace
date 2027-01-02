#!/bin/bash
# Restores a backup into Mind Palace's database on the production server, replacing what is
# there. Run as root from /opt/mind-palace, with docker-compose.backup.yml in COMPOSE_FILE (.env):
#
#   ./scripts/restore-backup.sh <backup.dump.age> <age-key-file>
#
# The backup comes from /backups in the backup container
# (docker compose cp backup:/backups/mind-palace-....dump.age .) or from the bucket (rclone copy).
# The key is the private age key from your password manager: put it in a file for the restore and
# delete it afterwards. The backend is stopped while it runs. README.md, "Backups".
set -euo pipefail
cd "$(dirname "$0")/.."

backup="${1:?Usage: restore-backup.sh <backup.dump.age> <age-key-file>}"
key="${2:?Usage: restore-backup.sh <backup.dump.age> <age-key-file>}"
backup=$(realpath "$backup")
key=$(realpath "$key")
# The compose files from .env, not from the calling shell (another app's shortcut may set them).
unset COMPOSE_FILE COMPOSE_PROJECT_NAME

if ! grep -qx backup <<< "$(docker compose config --services)"; then
  echo "Backups aren't on: add docker-compose.backup.yml to COMPOSE_FILE in .env (README.md, Backups)." >&2
  exit 1
fi

read -r -p "This replaces everything in Mind Palace's database with $(basename "$backup"). Type yes: " answer
[ "$answer" = yes ] || { echo "Stopped."; exit 1; }

docker compose stop backend
docker compose run --rm --no-deps \
  -v "$backup":/restore/backup.dump.age:ro -v "$key":/restore/key.txt:ro \
  --entrypoint restore.sh backup
docker compose start backend
echo "Restored. The backend is starting again; check: curl -fsS http://127.0.0.1:3500/api/health"
