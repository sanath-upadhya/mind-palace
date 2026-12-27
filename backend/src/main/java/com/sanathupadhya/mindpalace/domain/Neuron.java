package com.sanathupadhya.mindpalace.domain;

import java.util.List;

/**
 * A single topic, book, paper, game, film, or concept anchored in the brain.
 */
public record Neuron(
        String id,
        String label,
        String title,
        String summary,
        BrainLobe lobe,
        double x,
        double y,
        List<String> tags,
        String sourceType,
        String sourceUrl,
        boolean published,
        EnrichmentStatus enrichmentStatus
) {
    public Neuron {
        tags = tags == null ? List.of() : List.copyOf(tags);
    }
}
