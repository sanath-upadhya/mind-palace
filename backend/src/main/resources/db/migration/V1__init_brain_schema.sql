CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE neurons (
    id                VARCHAR(128) PRIMARY KEY,
    label             VARCHAR(64) NOT NULL,
    title             VARCHAR(120) NOT NULL,
    summary           TEXT NOT NULL,
    lobe              VARCHAR(32) NOT NULL
        CHECK (lobe IN ('FRONTAL', 'PARIETAL', 'TEMPORAL', 'OCCIPITAL', 'CEREBELLUM')),
    x                 DOUBLE PRECISION NOT NULL,
    y                 DOUBLE PRECISION NOT NULL,
    tags              TEXT[] NOT NULL DEFAULT '{}',
    source_type       VARCHAR(32) NOT NULL DEFAULT 'concept',
    source_url        VARCHAR(512),
    published         BOOLEAN NOT NULL DEFAULT FALSE,
    enrichment_status VARCHAR(16) NOT NULL DEFAULT 'MANUAL'
        CHECK (enrichment_status IN ('READY', 'PENDING', 'MANUAL')),
    embedding         vector(768),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_neurons_lobe ON neurons (lobe);
CREATE INDEX idx_neurons_published ON neurons (published);
CREATE INDEX idx_neurons_enrichment_status ON neurons (enrichment_status);
CREATE INDEX idx_neurons_tags_gin ON neurons USING GIN (tags);
CREATE INDEX idx_neurons_embedding_hnsw
    ON neurons USING hnsw (embedding vector_cosine_ops);

CREATE TABLE synapses (
    id          BIGSERIAL PRIMARY KEY,
    source_id   VARCHAR(128) NOT NULL REFERENCES neurons (id) ON DELETE CASCADE,
    target_id   VARCHAR(128) NOT NULL REFERENCES neurons (id) ON DELETE CASCADE,
    weight      DOUBLE PRECISION NOT NULL CHECK (weight > 0.0 AND weight <= 1.0),
    kind        VARCHAR(32) NOT NULL,
    explanation VARCHAR(500) NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_synapse_no_self_loop CHECK (source_id <> target_id)
);

-- Enforce undirected uniqueness so (a, b) and (b, a) cannot both exist
CREATE UNIQUE INDEX uq_synapses_undirected_pair
    ON synapses (LEAST(source_id, target_id), GREATEST(source_id, target_id));
CREATE INDEX idx_synapses_source_id ON synapses (source_id);
CREATE INDEX idx_synapses_target_id ON synapses (target_id);
