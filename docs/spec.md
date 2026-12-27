# Mind Palace (`shelf.sanathupadhya.com`) — Concept & MVP Spec

## Vision
A personal digital **Mind Palace** modeled as a **living human brain**. Every topic, book, paper, game, or film you've learned is a **neuron** placed in its corresponding brain region (Strategy/Frontal, Systems/Parietal, Stories/Temporal, ML & AI/Occipital, Engineering Craft/Cerebellum).

When you say or type a topic (e.g., **"poker"**), an animated **firing cascade** propagates outward across weighted synapses, showing:
- Which **primary (Hop 1)** and **secondary (Hop 2)** nodes get triggered.
- **How** each pair is connected (type of link + concise explanation + strength score).

## Core Features to Build
1. **Living Human Brain UI**
   - Anatomical side-view brain silhouette with cortical folds, cerebellum, and brainstem (upgradeable to a rotatable 3D WebGL/Three.js brain).
   - Neurons grouped by cognitive lobe; animated action-potential pulses traveling along curved axon paths when a topic fires.
   - **"Say a topic..."** prompt bar to trigger any node (with optional browser voice input later).
2. **Synaptic Trace Inspector**
   - Displays the Origin node, **Direct Triggers (Hop 1)** with connection type & strength %, and **Secondary Echoes (Hop 2)** showing the exact path chain (e.g., `Poker → Imperfect Info → Three-Body Problem`).
3. **Active Recall Mode** *(Priority feature)*
   - Prompts you with a scenario or connection clue and asks you to click the right neuron inside the brain to fire the correct pathway and build your mastery streak.
4. **AI Associative Threading (Pluggable — no VPS LLM required)**
   - Runtime reads **pre-computed** nodes, weighted edges, embeddings, and recall prompts from Postgres/`pgvector` (or cached JSON)—fast and tiny on the VPS.
   - Indexing runs behind a clean provider interface (`EmbeddingProvider` / `ThreaderProvider`) supporting:
     - Local **Ollama** on your Mac (batch sync, matching `ai-agents`)
     - Lightweight **API** call on capture (for instant phone capture)
     - Pre-computed / seeded fixtures for early dev and tests
5. **Private Palace + Public Export**
   - Keep raw notes private behind auth; one-click **Publish** flag to share selected pathways on `sanathupadhya.com`.

## Target Stack (Fits `server-edge` VPS)
- **Backend:** Java 21 + Spring Boot + PostgreSQL (`pgvector`)
- **AI Indexer:** Pluggable (Mac Ollama batch worker, API, or hybrid)
- **Frontend:** React + TypeScript + HTML5 Canvas (or Three.js for a 3D brain)
- **Hosting:** Docker Compose behind Caddy (`server-edge`)
