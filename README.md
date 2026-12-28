# Mind Palace

A personal digital **Mind Palace** modeled as a living human brain. Every topic, book, paper, game, or film you've learned is a neuron grouped by cognitive region. Saying or typing a topic (e.g. **"poker"**) fires an animated synaptic wave showing which primary and secondary nodes trigger and *how* they connect.

## Design & Mockup
- [docs/spec.md](docs/spec.md) — product vision, core features, Active Recall priority, and VPS-friendly architecture.
- [docs/mockup-brain.html](docs/mockup-brain.html) — interactive human-brain activation mockup (open directly in a browser).

## Planned Layout
| Path | Contents |
|---|---|
| `backend/` | API, graph/synapse store, Active Recall engine, and pluggable AI indexer interface (Java 21 + Spring Boot + PostgreSQL/`pgvector`, or Python/FastAPI) |
| `frontend/` | Interactive brain UI, Active Recall Challenge mode, `+ Capture` note modal, neuron CRUD, and manual synapse wiring (React + TypeScript + Canvas) |
| `docs/` | Spec, architecture notes, and interactive mockups |

## AI Without Overloading the VPS
Browsing the brain, firing cascades, and running **Recall Challenge** mode only read pre-computed nodes, edges, and prompts—no LLM is required on the VPS at runtime. Enrichment (embeddings, motif tagging, thread explanations, and recall questions) sits behind a pluggable provider so you can run it via:
- Local **Ollama** on your Mac (batch sync, matching `ai-agents`)
- A lightweight **API** call on capture
- Pre-computed / seeded data during early development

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

See [`.env.example`](.env.example) for database and AI provider environment variables (`AI_PROVIDER`, `EMBEDDING_PROVIDER`, `THREADER_PROVIDER`).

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

   # 3. Batch-enrich all PENDING neurons (or click "Enrich Pending" in the header UI)
   ./scripts/sync-ollama.sh
   # Re-enrich a specific neuron on demand:
   ./scripts/sync-ollama.sh --neuron poker
   ```
   *(If your backend runs on a remote VPS, tunnel local Mac Ollama on demand via `ssh -R 11434:localhost:11434 <vps-host>` and run `./scripts/sync-ollama.sh --skip-ollama-check`.)*
3. **`api` (instant capture threading):** Set `AI_PROVIDER=api` (or hybrid `EMBEDDING_PROVIDER=ollama` + `THREADER_PROVIDER=api`) with `AI_API_KEY`, `AI_API_BASE_URL` (defaults to Gemini REST; also supports OpenAI-compatible `/v1` endpoints), and `AI_API_MODEL`. Capturing a note automatically embeds and wires cross-domain synapses; if the API is temporarily unreachable, capture still succeeds and leaves the neuron `PENDING` for later retry.

### Core Backend Endpoints
- `GET /api/health` — liveness check
- `GET /api/brain?publishedOnly=false` — full graph snapshot (`neurons` + `synapses`)
- `GET /api/brain/fire?topic=poker` — 2-hop firing cascade
- `GET /api/brain/ai-config` — active AI provider modes (no secrets)
- `GET/POST /api/neurons`, `GET/PATCH/DELETE /api/neurons/{id}` — neuron CRUD
- `GET/POST/DELETE /api/synapses` — manual undirected synapse wiring
- `POST /api/enrichment/run`, `POST /api/enrichment/{neuronId}` — batch-enrich `PENDING` neurons or re-enrich a single neuron (`pgvector` embeddings + cross-domain synapse proposals)
- `GET /api/recall/next`, `POST /api/recall/answer`, `GET /api/recall/stats`, `GET/POST/DELETE /api/recall/prompts` — Active Recall with spaced-repetition mastery & streak tracking

## Workflow & Branch Protection
`main` is protected:
- **No direct pushes** to `main` (all changes go through a pull request).
- Every PR runs [`.github/workflows/ci.yml`](.github/workflows/ci.yml):
  - **Repo hygiene & workflow checks**
  - **Backend tests & build**
  - **Frontend tests, lint & build**
- PRs can only be merged after all required CI checks pass.
- Force pushes and branch deletion on `main` are blocked.
