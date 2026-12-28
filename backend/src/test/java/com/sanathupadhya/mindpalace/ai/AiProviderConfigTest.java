package com.sanathupadhya.mindpalace.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.sanathupadhya.mindpalace.ai.AiProperties.ApiSettings;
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
        assertThat(embedder).isInstanceOf(PrecomputedEmbeddingProvider.class);
        assertThat(threader).isInstanceOf(PrecomputedThreaderProvider.class);
        assertThat(embedder.mode()).isEqualTo(AiMode.PRECOMPUTED);
        assertThat(threader.mode()).isEqualTo(AiMode.PRECOMPUTED);
        assertThat(embedder.embed("poker")).isEmpty();
        assertThat(threader.suggestSynapses(null, null)).isEmpty();
    }

    @Test
    void createsConcreteOllamaAndApiProvidersAndSupportsHybridOverrides() {
        AiProperties ollamaProps = new AiProperties("ollama", "", "", null, null);
        assertThat(config.embeddingProvider(ollamaProps)).isInstanceOf(OllamaEmbeddingProvider.class);
        assertThat(config.threaderProvider(ollamaProps)).isInstanceOf(OllamaThreaderProvider.class);
        assertThat(ollamaProps.ollama().embedModel()).isEqualTo("nomic-embed-text");

        AiProperties apiProps = new AiProperties("api", "", "", null, null);
        assertThat(config.embeddingProvider(apiProps)).isInstanceOf(ApiEmbeddingProvider.class);
        assertThat(config.threaderProvider(apiProps)).isInstanceOf(ApiThreaderProvider.class);

        AiProperties hybridProps = new AiProperties("ollama", "", "api", null, null);
        assertThat(hybridProps.resolvedEmbeddingMode()).isEqualTo(AiMode.OLLAMA);
        assertThat(hybridProps.resolvedThreaderMode()).isEqualTo(AiMode.API);
        assertThat(config.embeddingProvider(hybridProps)).isInstanceOf(OllamaEmbeddingProvider.class);
        assertThat(config.threaderProvider(hybridProps)).isInstanceOf(ApiThreaderProvider.class);
    }

    @Test
    void neverExposesApiKeyInToString() {
        String rawSecret = "super-secret-live-key-12345";
        ApiSettings apiSettings = new ApiSettings(
                "https://generativelanguage.googleapis.com/",
                rawSecret,
                "gemini-2.5-flash"
        );
        AiProperties props = new AiProperties("api", "", "", null, apiSettings);

        assertThat(apiSettings.toString())
                .doesNotContain(rawSecret)
                .contains("[REDACTED]");
        assertThat(props.toString()).doesNotContain(rawSecret);
        assertThat(apiSettings.resolvedEmbedModel()).isEqualTo("gemini-embedding-001");
        assertThat(apiSettings.resolvedChatModel()).isEqualTo("gemini-2.5-flash");
    }

    @Test
    void rejectsUnknownAiMode() {
        assertThatThrownBy(() -> AiMode.parse("magic-llm"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("precomputed, ollama, api");
    }
}
