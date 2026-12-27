package com.sanathupadhya.mindpalace.ai;

import java.util.List;

/**
 * Zero-cost provider used when running in {@link AiMode#PRECOMPUTED} mode.
 */
public class PrecomputedEmbeddingProvider implements EmbeddingProvider {

    @Override
    public AiMode mode() {
        return AiMode.PRECOMPUTED;
    }

    @Override
    public List<Double> embed(String text) {
        return List.of();
    }
}
