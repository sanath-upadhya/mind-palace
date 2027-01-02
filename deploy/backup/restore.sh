#!/bin/bash
# Restores one backup made by backup.sh into the database, replacing what is there.
# Run through scripts/restore-backup.sh, which stops the backend first and mounts:
#   /restore/backup.dump.age   the backup file
#   /restore/key.txt           the age private key (from your password manager; never kept here)
set -euo pipefail
PG_HOST="${PG_HOST:-postgres}"
PG_DB="${PG_DB:-mindpalace}"
PG_USER="${PG_USER:-mindpalace}"
. /usr/local/bin/db-password.sh

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
age -d -i /restore/key.txt -o "$work/postgres.dump" /restore/backup.dump.age

echo "Restoring PostgreSQL..."
PGPASSWORD="$(db_password)" \
  pg_restore -h "$PG_HOST" -U "$PG_USER" -d "$PG_DB" --clean --if-exists --no-owner "$work/postgres.dump"
echo "Restore done."
