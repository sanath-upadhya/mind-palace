package com.sanathupadhya.mindpalace.domain;

/**
 * Lifecycle state of AI enrichment (embeddings, auto-wired synapses, recall prompts).
 */
public enum EnrichmentStatus {
    READY,
    PENDING,
    MANUAL
}
