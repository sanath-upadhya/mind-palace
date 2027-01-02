#!/bin/bash
# Checks deploy/backup end to end with a throwaway PostgreSQL (pgvector/pgvector:pg16) and a fresh
# age key: builds the image, backs up a database with a vector column, checks the local and
# "off the machine" copies (a local folder stands in for the bucket), drops the table, restores,
# and checks the rows came back. Also: the password from OpenBao's file, and a wrong password
# failing. CI runs it; it needs Docker. It never touches the server.
set -euo pipefail

cd "$(dirname "$0")/.."
work=$(mktemp -d)
NET=mind-palace-backup-test
IMAGE=mind-palace-backup:ci
PW=ci-only-db-password
cleanup() {
  docker rm -f mp-backup-test-db > /dev/null 2>&1 || true
  docker network rm "$NET" > /dev/null 2>&1 || true
  # Files made by root in the containers.
  docker run --rm -v "$work:/w" alpine rm -rf /w/backups /w/remote /w/secrets > /dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT
fail() { echo "FAIL: $*" >&2; exit 1; }
ok() { echo "ok: $*"; }

docker build -q -t "$IMAGE" deploy/backup > /dev/null
ok "the image builds (and its age check passes)"

docker network create "$NET" > /dev/null
docker run -d --name mp-backup-test-db --network "$NET" --network-alias postgres \
  -e POSTGRES_DB=mindpalace -e POSTGRES_USER=mindpalace -e POSTGRES_PASSWORD="$PW" \
  pgvector/pgvector:pg16 > /dev/null
for _ in $(seq 60); do
  docker exec mp-backup-test-db pg_isready -U mindpalace -d mindpalace > /dev/null 2>&1 && break
  sleep 1
done
psql() { docker exec -i mp-backup-test-db psql -U mindpalace -d mindpalace -tAq "$@"; }
# pg_isready can answer during the image's first-start restart; wait for a real query.
for _ in $(seq 30); do psql -c 'select 1' > /dev/null 2>&1 && break; sleep 1; done
psql << 'SQL'
CREATE EXTENSION IF NOT EXISTS vector;
CREATE TABLE neuron (id int PRIMARY KEY, title text, embedding vector(3));
INSERT INTO neuron VALUES (1, 'poker', '[1,2,3]'), (2, 'cricket', '[4,5,6]');
SQL

docker run --rm --entrypoint age-keygen "$IMAGE" -pq > "$work/key.txt" 2> "$work/pub.txt"
recipient=$(grep -o 'age1[0-9a-z]*' "$work/pub.txt" | head -1)
[ -n "$recipient" ] || fail "no age public key"
mkdir -p "$work/backups" "$work/remote" "$work/secrets"

backup() {
  docker run --rm --network "$NET" -e BACKUP_AGE_RECIPIENT="$recipient" -e BACKUP_REMOTE=/remote \
    -v "$work/backups:/backups" -v "$work/remote:/remote" --entrypoint backup.sh "$@" "$IMAGE"
}

out=$(backup -e POSTGRES_PASSWORD="$PW")
grep -q '"event":"backup_done"' <<< "$out" || fail "no backup_done line: $out"
grep -qF "$PW" <<< "$out" && fail "the password was printed"
file=$(find "$work/backups" -maxdepth 1 -name 'mind-palace-*.dump.age' -printf '%f\n' | head -1)
[ -n "$file" ] || fail "no backup in /backups"
[ -f "$work/remote/daily/$file" ] || fail "the backup wasn't copied to the remote's daily folder"
grep -q 'age-encryption.org' <<< "$(head -c 30 "$work/backups/$file")" || fail "the backup isn't age-encrypted"
ok "backs up with the password from POSTGRES_PASSWORD, encrypted, and copies it off"

psql -c 'DROP TABLE neuron'
docker run --rm --network "$NET" -e POSTGRES_PASSWORD="$PW" \
  -v "$work/backups/$file:/restore/backup.dump.age:ro" -v "$work/key.txt:/restore/key.txt:ro" \
  --entrypoint restore.sh "$IMAGE" > /dev/null
[ "$(psql -c "SELECT title || embedding::text FROM neuron ORDER BY id" | tr '\n' ' ')" = "poker[1,2,3] cricket[4,5,6] " ] ||
  fail "the restored rows don't match"
ok "restores the table with its vectors"

printf '%s' "$PW" > "$work/secrets/SPRING_DATASOURCE_PASSWORD"
sleep 61   # a new minute, so the next backup gets its own file name
out=$(backup -v "$work/secrets:/run/secrets:ro")
grep -q '"event":"backup_done"' <<< "$out" || fail "the password from OpenBao's file didn't work: $out"
ok "backs up with the password from OpenBao's file"

if backup -e POSTGRES_PASSWORD=wrong > "$work/out" 2>&1; then
  fail "a wrong password should fail"
fi
grep -q '"event":"backup_failed"' "$work/out" || fail "no backup_failed line"
[ -f "$work/backups/.last-failure" ] || fail "no .last-failure marker for the health check"
ok "a wrong password fails and marks the service unhealthy"

echo "All backup checks passed."
