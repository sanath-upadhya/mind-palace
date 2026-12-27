CREATE TABLE recall_prompts (
    id               VARCHAR(128) PRIMARY KEY,
    prompt           TEXT NOT NULL,
    answer_neuron_id VARCHAR(128) NOT NULL REFERENCES neurons (id) ON DELETE CASCADE,
    hint             TEXT NOT NULL,
    streak           INTEGER NOT NULL DEFAULT 0 CHECK (streak >= 0),
    best_streak      INTEGER NOT NULL DEFAULT 0 CHECK (best_streak >= 0),
    attempts         INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    correct_count    INTEGER NOT NULL DEFAULT 0 CHECK (correct_count >= 0),
    mastery_score    DOUBLE PRECISION NOT NULL DEFAULT 0.0
        CHECK (mastery_score >= 0.0 AND mastery_score <= 1.0),
    last_reviewed_at TIMESTAMPTZ,
    next_review_at   TIMESTAMPTZ,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_recall_prompts_answer_neuron_id ON recall_prompts (answer_neuron_id);
CREATE INDEX idx_recall_prompts_due ON recall_prompts (next_review_at NULLS FIRST, mastery_score ASC);

CREATE TABLE recall_attempts (
    id                BIGSERIAL PRIMARY KEY,
    prompt_id         VARCHAR(128) NOT NULL REFERENCES recall_prompts (id) ON DELETE CASCADE,
    guessed_neuron_id VARCHAR(128) REFERENCES neurons (id) ON DELETE SET NULL,
    correct           BOOLEAN NOT NULL,
    streak_after      INTEGER NOT NULL CHECK (streak_after >= 0),
    mastery_after     DOUBLE PRECISION NOT NULL CHECK (mastery_after >= 0.0 AND mastery_after <= 1.0),
    answered_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_recall_attempts_prompt_id ON recall_attempts (prompt_id);
CREATE INDEX idx_recall_attempts_answered_at ON recall_attempts (answered_at DESC, id DESC);
