# syntax=docker/dockerfile:1
# Nightly backups of Mind Palace's database (backup.sh). Built on the same image as the database
# (pgvector/pgvector:pg16), so pg_dump and pg_restore match it; age encrypts; rclone copies off
# the machine; curl pings Healthchecks.io. Copied from Churn of Ages' deploy/backup (same age
# version and checks).
#   docker build -t mind-palace-backup:local deploy/backup
FROM rclone/rclone:1.76.0 AS rclone

FROM pgvector/pgvector:pg16
ARG TARGETARCH
COPY --from=rclone /usr/local/bin/rclone /usr/local/bin/rclone
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir -p /backups

# age from its official release, not Debian's package: the backup key is a post-quantum one
# ("age1pq1..."), which age reads only from v1.3.0 on. Debian's age looks for an
# age-plugin-pq program instead and every backup fails. The SHA-256 sums pin the exact files;
# each was checked against the release's Sigsum proof (github.com/FiloSottile/age, SIGSUM.md):
#   sigsum-verify -k age-sigsum-key.pub -P sigsum-generic-2025-1 age-....tar.gz.proof < age-....tar.gz
# To move to a newer age, change the version and both sums, checked the same way. The build
# fails unless age encrypts to a fresh post-quantum key and decrypts the file again.
RUN set -eu; \
    version=v1.3.2; \
    arch="${TARGETARCH:-$(dpkg --print-architecture)}"; \
    case "$arch" in \
      amd64) sum=cbe24006683f8eb669266162894b9a522a1af52f2665fbc63a4bb032ed26ac10 ;; \
      arm64) sum=6b8dc4333c53a5a57c9e5834e3a48f92605d7154014cd07269ff3327db5d37f4 ;; \
      *) echo "No pinned age download for $arch" >&2; exit 1 ;; \
    esac; \
    curl -fsSL -o /tmp/age.tar.gz \
      "https://github.com/FiloSottile/age/releases/download/$version/age-$version-linux-$arch.tar.gz"; \
    echo "$sum  /tmp/age.tar.gz" | sha256sum -c -; \
    tar -xzf /tmp/age.tar.gz -C /usr/local/bin --strip-components=1 \
      age/age age/age-keygen age/age-inspect; \
    rm /tmp/age.tar.gz; \
    tmp=$(mktemp -d); \
    age-keygen -pq -o "$tmp/key.txt" 2>/dev/null; \
    echo mind-palace > "$tmp/plain"; \
    age -r "$(age-keygen -y "$tmp/key.txt")" -o "$tmp/plain.age" "$tmp/plain"; \
    [ "$(age -d -i "$tmp/key.txt" "$tmp/plain.age")" = mind-palace ]; \
    rm -rf "$tmp"; \
    age --version

COPY log.sh db-password.sh /usr/local/bin/
COPY --chmod=755 backup.sh backup-loop.sh healthcheck.sh restore.sh /usr/local/bin/
HEALTHCHECK --interval=5m --timeout=10s --start-period=30s --retries=1 CMD ["healthcheck.sh"]
ENTRYPOINT ["backup-loop.sh"]
