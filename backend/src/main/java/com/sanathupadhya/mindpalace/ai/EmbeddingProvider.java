package com.sanathupadhya.mindpalace.ai;

import java.util.List;

/**
 * Generates semantic vector embeddings for neuron text.
 */
public interface EmbeddingProvider {

    AiMode mode();

    List<Double> embed(String text);
}
