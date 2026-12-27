package com.sanathupadhya.mindpalace.ai;

import com.sanathupadhya.mindpalace.domain.Neuron;
import java.util.List;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Wires {@link EmbeddingProvider} and {@link ThreaderProvider} beans based on
 * {@code AI_PROVIDER}, {@code EMBEDDING_PROVIDER}, and {@code THREADER_PROVIDER}.
 */
@Configuration
public class AiProviderConfig {

    @Bean
    public EmbeddingProvider embeddingProvider(AiProperties properties) {
        AiMode mode = properties.resolvedEmbeddingMode();
        return switch (mode) {
            case PRECOMPUTED -> new PrecomputedEmbeddingProvider();
            case OLLAMA, API -> new PendingEmbeddingProvider(mode);
        };
    }

    @Bean
    public ThreaderProvider threaderProvider(AiProperties properties) {
        AiMode mode = properties.resolvedThreaderMode();
        return switch (mode) {
            case PRECOMPUTED -> new PrecomputedThreaderProvider();
            case OLLAMA, API -> new PendingThreaderProvider(mode);
        };
    }

    /**
     * Placeholder for OLLAMA / API embedding clients scheduled for PR 5.
     */
    static final class PendingEmbeddingProvider implements EmbeddingProvider {
        private final AiMode mode;

        PendingEmbeddingProvider(AiMode mode) {
            this.mode = mode;
        }

        @Override
        public AiMode mode() {
            return mode;
        }

        @Override
        public List<Double> embed(String text) {
            throw new UnsupportedOperationException(
                    "Embedding provider for mode " + mode + " will be implemented in the AI indexer PR."
            );
        }
    }

    /**
     * Placeholder for OLLAMA / API threader clients scheduled for PR 5.
     */
    static final class PendingThreaderProvider implements ThreaderProvider {
        private final AiMode mode;

        PendingThreaderProvider(AiMode mode) {
            this.mode = mode;
        }

        @Override
        public AiMode mode() {
            return mode;
        }

        @Override
        public List<ProposedSynapse> suggestSynapses(Neuron source, List<Neuron> candidates) {
            throw new UnsupportedOperationException(
                    "Threader provider for mode " + mode + " will be implemented in the AI indexer PR."
            );
        }
    }
}
