# Mind Palace

A personal digital **Mind Palace** modeled as a living human brain. Every topic, book, paper, game, or film you've learned is a neuron grouped by cognitive region. Saying or typing a topic (e.g. **"poker"**) fires an animated synaptic wave showing which primary and secondary nodes trigger and *how* they connect.

## Design & Mockup
- [docs/spec.md](docs/spec.md) — product vision, core features, Active Recall priority, and VPS-friendly architecture.
- [docs/mockup-brain.html](docs/mockup-brain.html) — interactive human-brain activation mockup (open directly in a browser).

## Planned Layout
| Path | Contents |
|---|---|
| `backend/` | API, graph/synapse store, Active Recall engine, and pluggable AI indexer interface (Java 21 + Spring Boot + PostgreSQL/`pgvector`, or Python/FastAPI) |
| `frontend/` | Interactive brain UI & Recall Challenge mode (React + TypeScript + Canvas/WebGL) |
| `docs/` | Spec, architecture notes, and interactive mockups |

## AI Without Overloading the VPS
Browsing the brain, firing cascades, and running **Recall Challenge** mode only read pre-computed nodes, edges, and prompts—no LLM is required on the VPS at runtime. Enrichment (embeddings, motif tagging, thread explanations, and recall questions) sits behind a pluggable provider so you can run it via:
- Local **Ollama** on your Mac (batch sync, matching `ai-agents`)
- A lightweight **API** call on capture
- Pre-computed / seeded data during early development

## Workflow & Branch Protection
`main` is protected:
- **No direct pushes** to `main` (all changes go through a pull request).
- Every PR runs [`.github/workflows/ci.yml`](.github/workflows/ci.yml):
  - **Repo hygiene & workflow checks**
  - **Backend tests & build**
  - **Frontend tests, lint & build**
- PRs can only be merged after all required CI checks pass.
- Force pushes and branch deletion on `main` are blocked.
