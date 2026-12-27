package com.sanathupadhya.mindpalace.ai;

import java.util.Locale;

/**
 * Supported AI indexing / threading modes, selectable via environment variables.
 */
public enum AiMode {
    /** Zero LLM calls; uses pre-computed / seeded or manually wired synapses. */
    PRECOMPUTED,
    /** Runs against an Ollama server (e.g., on your Mac for batch enrichment). */
    OLLAMA,
    /** Calls an external HTTP LLM API on capture for instant threading. */
    API;

    public static AiMode parse(String raw) {
        if (raw == null || raw.isBlank()) {
            return PRECOMPUTED;
        }
        try {
            return AiMode.valueOf(raw.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException ex) {
            throw new IllegalArgumentException(
                    "Invalid AI provider mode '" + raw + "'. Expected one of: precomputed, ollama, api"
            );
        }
    }
}
