# Mind Palace

A personal digital **Mind Palace** modeled as a living human brain (`mind.sanathupadhya.com`). Every topic, book, paper, game, or film you've learned is a neuron grouped by cognitive region. Saying or typing a topic (e.g. **"poker"**) fires an animated synaptic wave showing which primary and secondary nodes trigger and *how* they connect.

## Design & Mockup
- [docs/spec.md](docs/spec.md) — product vision, core features, Active Recall priority, and VPS-friendly architecture.
- [docs/logging.md](docs/logging.md) — log format, event catalogue, and suggested alerts.
- [docs/mockup-brain.html](docs/mockup-brain.html) — interactive human-brain activation mockup (open directly in a browser).

## Repository Layout
| Path | Contents |
|---|---|
| `backend/` | Spring Boot 3.4 (Java 21) API, PostgreSQL/`pgvector` store, firing cascade engine, Active Recall engine, owner Bearer-token auth, and pluggable AI providers (`Dockerfile` included) |
| `frontend/` | React 19 + TypeScript + HTML5 Canvas brain UI, Active Recall Challenge mode, `+ Capture` note modal, neuron CRUD, manual synapse wiring, and owner sign-in/read-only mode (`Dockerfile` + `nginx.conf` included) |
| `scripts/` | `sync-ollama.sh` batch & single-neuron enrichment helper (supports `MINDPALACE_OWNER_TOKEN`) |
| `docs/` | Spec, architecture notes, and interactive mockups |

## AI Without Overloading the VPS
Browsing the brain, firing cascades, and running **Recall Challenge** mode only read pre-computed nodes, edges, and prompts—no LLM is required on the VPS at runtime. Enrichment (embeddings, motif tagging, thread explanations, and recall questions) sits behind a pluggable provider so you can run it via:
- Local **Ollama** on your Mac (batch sync, matching `ai-agents`)
- A lightweight **API** call on capture
- Pre-computed / seeded data during local development

## Owner Authentication & Public Read-Only Mode
Mind Palace supports lightweight environment-driven owner authentication:
- **`MINDPALACE_AUTH_ENABLED=false` (default for local dev):** Full owner capabilities (`+ Capture`, neuron edit/delete, manual synapse wiring, recall prompt authoring, and `Enrich Pending`) are unlocked without a token.
- **`MINDPALACE_AUTH_ENABLED=true` (production):**
  - **Public visitors** automatically browse in **Read-Only Mode** (`GET /api/brain`, `GET /api/brain/fire`, `GET /api/neurons`, `GET /api/synapses`, `GET /api/recall/*`, and `GET /api/health` force `publishedOnly=true` automatically when unauthenticated). Visitors can still explore published topics, fire 2-hop cascades, and play Active Recall Challenges without mutating persistent mastery streaks.
  - **Owner mutations & enrichment** (`POST/PATCH/DELETE /api/neurons`, `POST/DELETE /api/synapses`, `POST /api/enrichment/**`, `POST/DELETE /api/recall/prompts`, and `GET /api/auth/verify`) verify `Authorization: Bearer <MINDPALACE_OWNER_TOKEN>` using constant-time SHA-256 digest comparison, returning `401 Unauthorized` otherwise.
  - **Frontend Sign-In:** Click **Owner Sign In** in the header to verify and store your token in tab `sessionStorage`/memory (never logged) and unlock private notes and authoring controls; **Owner Sign Out** clears the token immediately.

## Local Development (PostgreSQL + pgvector)
1. Start local PostgreSQL 16 with `pgvector`:
   ```bash
   docker compose up -d
   ```
2. Run the Spring Boot backend (applies Flyway migrations and seeds the initial brain graph on an empty DB):
   ```bash
   cd backend
   mvn spring-boot:run
   ```
3. Run all unit and PostgreSQL/`pgvector` Testcontainers integration tests:
   ```bash
   cd backend
   mvn -B -ntp verify
   ```
4. Start the React + TypeScript + Vite brain UI (proxies `/api` to `http://localhost:8080`):
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
5. Run frontend lint, typecheck, Vitest unit tests, and production bundle build:
   ```bash
   cd frontend
   npm run lint
   npm run typecheck
   npm test
   npm run build
   ```

See [`.env.example`](.env.example) for local dev settings and [`.env.prod.example`](.env.prod.example) for production settings.

### AI Enrichment Modes (Ollama, API, or Hybrid)
Mind Palace supports three pluggable AI indexing modes (configured globally via `AI_PROVIDER` or per capability via `EMBEDDING_PROVIDER` and `THREADER_PROVIDER`):

1. **`precomputed` (default, zero LLM cost):** Newly captured neurons are stored as `MANUAL`; cascades and Recall Challenges run purely off PostgreSQL.
2. **`ollama` (local Mac batch worker):** Newly captured or edited neurons queue as `PENDING`. When your Mac Ollama instance is online:
   ```bash
   # 1. Pull the default embedding (768-dim) and chat threader models on your Mac
   ollama pull nomic-embed-text
   ollama pull qwen2.5:7b

   # 2. Start Mind Palace backend in ollama mode
   AI_PROVIDER=ollama OLLAMA_BASE_URL=http://localhost:11434 mvn -f backend/pom.xml spring-boot:run

   # 3. Batch-enrich all PENDING neurons (pass MINDPALACE_OWNER_TOKEN when auth is enabled)
   MINDPALACE_OWNER_TOKEN=your-token ./scripts/sync-ollama.sh
   # Re-enrich a specific neuron on demand:
   MINDPALACE_OWNER_TOKEN=your-token ./scripts/sync-ollama.sh --neuron poker
   ```
   *(If your backend runs on the remote VPS, tunnel local Mac Ollama on demand via `ssh -R 11434:localhost:11434 <vps-host>` and run `MINDPALACE_URL=https://mind.sanathupadhya.com MINDPALACE_OWNER_TOKEN=... ./scripts/sync-ollama.sh --skip-ollama-check`.)*
3. **`api` (instant capture threading):** Set `AI_PROVIDER=api` (or hybrid `EMBEDDING_PROVIDER=ollama` + `THREADER_PROVIDER=api`) with `AI_API_KEY`, `AI_API_BASE_URL` (defaults to Gemini REST; also supports OpenAI-compatible `/v1` endpoints), and `AI_API_MODEL`. Capturing a note automatically embeds and wires cross-domain synapses; if the API is temporarily unreachable, capture still succeeds and leaves the neuron `PENDING` for later retry.

## Production Deployment (Docker Compose + `server-edge` Caddy)
Mind Palace runs as a self-contained Compose project (`mind-palace` in `/opt/mind-palace`) behind the shared VPS Caddy edge proxy (`sanath-upadhya/server-edge`):

- **Port allocation on `127.0.0.1`:**
  - `3000` — `poker.sanathupadhya.com`
  - `3200` — `churn.sanathupadhya.com`
  - `3300` — `sanathupadhya.com/api/contact`
  - `3400` — `cricket.sanathupadhya.com`
  - `3500` — `mind.sanathupadhya.com` (`MINDPALACE_PORT`, bound to `127.0.0.1` only so Docker never bypasses `ufw`)

### Deploying on the VPS
1. Clone into `/opt/mind-palace` and create `.env` from [`.env.prod.example`](.env.prod.example):
   ```bash
   git clone https://github.com/sanath-upadhya/mind-palace.git /opt/mind-palace
   cd /opt/mind-palace
   cp .env.prod.example .env
   chmod 600 .env
   # Edit .env and set strong random values for POSTGRES_PASSWORD and MINDPALACE_OWNER_TOKEN
   # (or keep them in the server's OpenBao instead: see Secrets in OpenBao below)
   ```
2. Build and start the 3-container stack (`postgres` with `pgvector/pgvector:pg16`, non-root `backend`, and unprivileged `web` nginx proxy):
   ```bash
   docker compose -f docker-compose.prod.yml up -d --build --wait
   curl -fsS http://127.0.0.1:3500/api/health
   ```
3. Point DNS `mind.sanathupadhya.com` directly at the VPS (**DNS only** / grey cloud in Cloudflare) and merge `caddy/sites/mind.caddy` in `sanath-upadhya/server-edge` (which forwards `mind.sanathupadhya.com` to `127.0.0.1:3500` with HSTS, `app_security_headers`, and per-visitor rate limits).

### Core Backend Endpoints
- `GET /api/health` — liveness & auth-mode status (`status`, `authEnabled`, `authenticated`, `publishedOnly`)
- `GET /api/auth/verify` — verifies `Authorization: Bearer <token>` (`200` valid, `401` invalid when auth enabled)
- `GET /api/brain?publishedOnly=false` — graph snapshot (`neurons` + `synapses`; forces `publishedOnly=true` when unauthenticated)
- `GET /api/brain/fire?topic=poker` — 2-hop firing cascade (forces `publishedOnly=true` when unauthenticated)
- `GET /api/brain/ai-config` — active AI provider modes (no secrets)
- `GET/POST /api/neurons`, `GET/PATCH/DELETE /api/neurons/{id}` — neuron CRUD (writes require owner token)
- `GET/POST/DELETE /api/synapses` — manual undirected synapse wiring (writes require owner token)
- `POST /api/enrichment/run`, `POST /api/enrichment/{neuronId}` — batch-enrich `PENDING` neurons or re-enrich a single neuron (requires owner token)
- `GET /api/recall/next`, `POST /api/recall/answer`, `GET /api/recall/stats`, `GET/POST/DELETE /api/recall/prompts` — Active Recall with spaced-repetition mastery & streak tracking (`POST/DELETE /api/recall/prompts` require owner token)

## Release & Auto-Deploy (GHCR + systemd)
Cutting a `v*.*.*` tag on `main` triggers [`.github/workflows/release.yml`](.github/workflows/release.yml), which verifies the tag is on `main`, runs backend & frontend tests, and pushes both images to GHCR:
- `ghcr.io/sanath-upadhya/mind-palace-backend:vX.Y.Z` (and `:latest`)
- `ghcr.io/sanath-upadhya/mind-palace-web:vX.Y.Z` (and `:latest`)

On the VPS, [`deploy/auto-deploy.sh`](deploy/auto-deploy.sh) (run every 5 minutes by `mind-palace-deploy.timer`) pulls `:latest`, restarts the stack only when an image ID changes, verifies `/healthz` and `/api/health`, and automatically rolls back if health checks fail.

### One-time VPS setup
```bash
# 1. Pull the repo changes containing deploy/
cd /opt/mind-palace && git pull --ff-only origin main
chmod +x /opt/mind-palace/deploy/auto-deploy.sh

# 2. Install & enable the systemd timer (checks every 5 minutes)
sudo cp /opt/mind-palace/deploy/systemd/mind-palace-deploy.{service,timer} /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now mind-palace-deploy.timer

# 3. Verify timer status (and optionally trigger once)
sudo systemctl list-timers mind-palace-deploy.timer
sudo systemctl start mind-palace-deploy.service
sudo journalctl -u mind-palace-deploy -n 30 --no-pager
```

*(Note: if your GHCR packages are private, run `docker login ghcr.io` once as root on the VPS, or make both packages public in GitHub → Packages settings so pulls work without a token.)*

### Secrets in OpenBao
The three secrets (`POSTGRES_PASSWORD`, `MINDPALACE_OWNER_TOKEN`, and `AI_API_KEY` if used) can live in the server's shared OpenBao (run by `sanath-upadhya/server-edge`, its README's "OpenBao") instead of in `.env`. They're in `secret/mind-palace` as `postgres-password`, `owner-token` and `ai-api-key`, and Mind Palace logs in with its own AppRole, `mind-palace-init`, which can read only that. Its login is in `/etc/mind-palace/openbao` (root only). Both were set up by the OpenBao root session.

With `COMPOSE_FILE=docker-compose.prod.yml:docker-compose.openbao.yml` in `.env`, both `docker compose` and `deploy/auto-deploy.sh` add [`docker-compose.openbao.yml`](docker-compose.openbao.yml). Before each deploy its one-off `secrets-init` container reads the secret and writes one file per secret into the Docker volume `mind-palace_openbao-secrets` (owner uid 10001, mode 400). The backend reads them as settings of the same names and PostgreSQL reads its password from the same file, so none of them is an environment variable any more. The volume keeps them across restarts and reboots. To change a secret, change it in OpenBao and run `secrets-init` again (step 2), then `up` (step 5).

Switching over, once, as root on the server:

1. Pull this change (the timer never pulls the checkout), and keep a copy of `.env` to go back to:
   ```bash
   cd /opt/mind-palace && git pull --ff-only origin main
   ```
   ```bash
   install -m 600 .env /root/mind-palace.env.before-openbao
   ```
2. Copy the secrets from OpenBao into the new volume, which nothing uses yet:
   ```bash
   COMPOSE_FILE=docker-compose.prod.yml:docker-compose.openbao.yml docker compose --profile openbao-init run --rm --no-deps -T secrets-init
   ```
3. Check they match `.env`. Each line should end with `same` (the AI key line says `not set` if you don't use one):
   ```bash
   docker run --rm --env-file .env -v mind-palace_openbao-secrets:/new:ro alpine sh -c 'c() { [ "$1" = "$(cat /new/$2 2>/dev/null)" ] && echo "$2 same" || echo "$2 DIFFERENT"; }; c "$POSTGRES_PASSWORD" SPRING_DATASOURCE_PASSWORD; c "$MINDPALACE_OWNER_TOKEN" MINDPALACE_OWNER_TOKEN; if [ -n "$AI_API_KEY" ]; then c "$AI_API_KEY" AI_API_KEY; else echo "AI_API_KEY not set"; fi'
   ```
4. Take the secrets out of `.env` and add the compose files:
   ```bash
   sed -i '/^POSTGRES_PASSWORD=/d; /^MINDPALACE_OWNER_TOKEN=/d; /^AI_API_KEY=/d' .env
   ```
   ```bash
   echo 'COMPOSE_FILE=docker-compose.prod.yml:docker-compose.openbao.yml' >> .env
   ```
5. Restart on the running release's images, reading the secrets from the volume:
   ```bash
   MINDPALACE_BACKEND_IMAGE=ghcr.io/sanath-upadhya/mind-palace-backend:latest MINDPALACE_WEB_IMAGE=ghcr.io/sanath-upadhya/mind-palace-web:latest docker compose up -d --no-build --wait
   ```
6. Check it: `curl -fsS http://127.0.0.1:3500/api/health` says `"status":"UP"`, and signing in with the owner token at `https://mind.sanathupadhya.com` works.

To go back: `cp /root/mind-palace.env.before-openbao .env` and run step 5 again. Once it has run for a few days, delete `/root/mind-palace.env.before-openbao`, the last copy of the secrets outside OpenBao.

### Backups
Mind Palace's database can be backed up every night, the same way as the Hold'em app's and Churn of Ages': [`docker-compose.backup.yml`](docker-compose.backup.yml) adds a `backup` service ([`deploy/backup/`](deploy/backup/)) that runs `pg_dump` at `BACKUP_AT` (default 04:30 UTC), encrypts the dump with age to the same public key, keeps 3 copies in its volume and copies each one off the server with rclone, to the same bucket in its own folder (7 daily, 4 weekly, 6 monthly). The private key stays in your password manager, so nobody with the server, or the bucket, can read a backup without it. `deploy/auto-deploy.sh` also takes a backup before each new release, and deploys nothing if that fails. The service shows as unhealthy after a failed backup, and `HEALTHCHECKS_BACKUP_URL` can ping Healthchecks.io after each one. Its image is built on the server from `deploy/backup/`; after a change there, run `docker compose build backup && docker compose up -d backup`.

It's switched on by `docker-compose.backup.yml` in `COMPOSE_FILE` in `.env`, with two settings there. As root on the server:

1. Pull this change (the timer never pulls the checkout):
   ```bash
   cd /opt/mind-palace && unset COMPOSE_FILE COMPOSE_PROJECT_NAME && git pull --ff-only origin main
   ```
2. Add the settings to `.env`. `BACKUP_AGE_RECIPIENT` is the same as in `/etc/holdem/holdem.env` (this copies it); `BACKUP_REMOTE` is the same bucket as the Hold'em app's `BACKUP_REMOTE`, with `mind-palace` as the last folder:
   ```bash
   grep '^BACKUP_AGE_RECIPIENT=' /etc/holdem/holdem.env >> .env
   ```
   ```bash
   grep '^BACKUP_REMOTE=' /etc/holdem/holdem.env /etc/churn/churn.env
   ```
   ```bash
   echo 'BACKUP_REMOTE=b2:YOUR-BUCKET/mind-palace' >> .env    # the bucket from the line above
   ```
3. Add the file to `COMPOSE_FILE` (or add the line, if `.env` has none yet):
   ```bash
   grep -q '^COMPOSE_FILE=' .env && sed -i '/^COMPOSE_FILE=/ s/$/:docker-compose.backup.yml/' .env || echo 'COMPOSE_FILE=docker-compose.prod.yml:docker-compose.backup.yml' >> .env
   ```
4. Build and start the backup service:
   ```bash
   docker compose build backup && docker compose up -d --no-deps backup
   ```
5. Take the first backup now and check it reached the bucket. The first command ends with a `backup_done` line; the second lists the file:
   ```bash
   docker compose exec backup backup.sh
   ```
   ```bash
   docker compose exec backup sh -c 'rclone lsf "$BACKUP_REMOTE/daily"'
   ```

To restore (replaces everything in the database): copy a backup out (`docker compose cp backup:/backups/<file> .`, or `rclone copy` from the bucket), put the age private key in a file, and run `./scripts/restore-backup.sh <file> <key-file>`, which stops the backend, restores and starts it again. Delete the key file afterwards. CI runs [`scripts/backup-test.sh`](scripts/backup-test.sh), a backup and restore against a throwaway database.

## Logging
Production logs are one JSON object per line, and every line worth alerting on carries a stable `event` name. See [docs/logging.md](docs/logging.md) for the event catalogue and suggested alerts.

## Workflow & Branch Protection
`main` is protected:
- **No direct pushes** to `main` (all changes go through a pull request).
- Every PR runs [`.github/workflows/ci.yml`](.github/workflows/ci.yml):
  - **Repo hygiene & workflow checks**
  - **Backend tests & build**
  - **Frontend tests, lint & build**
- PRs can only be merged after all required CI checks pass.
- Force pushes and branch deletion on `main` are blocked.
