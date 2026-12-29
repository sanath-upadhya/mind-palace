package com.sanathupadhya.mindpalace.domain;

/**
 * Memory retention health status for a neuron derived from its Active Recall prompts.
 */
public enum MemoryHeatStatus {
    STRONG,
    FADING,
    DUE,
    UNTRACKED
}
