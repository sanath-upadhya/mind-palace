# Sourced by backup.sh and restore.sh. The database password: from the file the OpenBao secrets
# copy writes (docker-compose.openbao.yml mounts it at /run/secrets), else from POSTGRES_PASSWORD.
db_password() {
  local file=/run/secrets/SPRING_DATASOURCE_PASSWORD
  if [ -s "$file" ]; then
    cat "$file"
  elif [ -n "${POSTGRES_PASSWORD:-}" ]; then
    printf '%s' "$POSTGRES_PASSWORD"
  else
    echo "No database password: neither $file nor POSTGRES_PASSWORD." >&2
    return 1
  fi
}
