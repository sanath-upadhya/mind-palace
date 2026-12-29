package com.sanathupadhya.mindpalace.domain;

import java.time.Instant;
import java.util.List;

/**
 * Per-neuron memory heat/decay metrics and per-lobe summary statistics
 * derived from Active Recall prompts.
 */
public record RecallHeatmap(
        Instant generatedAt,
        List<NeuronHeat> neurons,
        List<LobeHeatSummary> lobes
) {
    public record NeuronHeat(
            String neuronId,
            BrainLobe lobe,
            double heat,
            MemoryHeatStatus status,
            int promptCount,
            int dueCount,
            int bestStreak,
            Instant lastReviewedAt,
            Instant nextReviewAt
    ) {
    }

    public record LobeHeatSummary(
            BrainLobe lobe,
            double averageHeat,
            int trackedCount,
            int dueCount,
            int untrackedCount
    ) {
    }
}
