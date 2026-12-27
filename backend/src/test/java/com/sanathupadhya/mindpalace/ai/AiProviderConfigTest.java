package com.sanathupadhya.mindpalace.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;

class AiProviderConfigTest {

    private final AiProviderConfig config = new AiProviderConfig();

    @Test
    void defaultsToPrecomputedForBothProviders() {
        AiProperties props = new AiProperties(null, null, null, null, null);
        assertThat(props.resolvedEmbeddingMode()).isEqualTo(AiMode.PRECOMPUTED);
        assertThat(props.resolvedThreaderMode()).isEqualTo(AiMode.PRECOMPUTED);

        EmbeddingProvider embedder = config.embeddingProvider(props);
        ThreaderProvider threader = config.threaderProvider(props);
        assertThat(embedder.mode()).isEqualTo(AiMode.PRECOMPUTED);
        assertThat(threader.mode()).isEqualTo(AiMode.PRECOMPUTED);
        assertThat(embedder.embed("poker")).isEmpty();
    }

    @Test
    void supportsHybridOverridesIndependently() {
        AiProperties props = new AiProperties("ollama", "", "api", null, null);
        assertThat(props.resolvedEmbeddingMode()).isEqualTo(AiMode.OLLAMA);
        assertThat(props.resolvedThreaderMode()).isEqualTo(AiMode.API);

        assertThat(config.embeddingProvider(props).mode()).isEqualTo(AiMode.OLLAMA);
        assertThat(config.threaderProvider(props).mode()).isEqualTo(AiMode.API);
    }

    @Test
    void rejectsUnknownAiMode() {
        assertThatThrownBy(() -> AiMode.parse("magic-llm"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("precomputed, ollama, api");
    }
}
