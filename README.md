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

### Core Backend Endpoints
- `GET /api/health` — liveness check
- `GET /api/brain?publishedOnly=false` — full graph snapshot (`neurons` + `synapses`)
- `GET /api/brain/fire?topic=poker` — 2-hop firing cascade
- `GET /api/brain/ai-config` — active AI provider modes (no secrets)
- `GET/POST /api/neurons`, `GET/PATCH/DELETE /api/neurons/{id}` — neuron CRUD
- `GET/POST/DELETE /api/synapses` — manual undirected synapse wiring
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
