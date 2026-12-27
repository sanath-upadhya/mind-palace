package com.sanathupadhya.mindpalace.ai;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Environment-driven configuration for the 3-mode AI indexing/threading layer.
 *
 * <p>Supports a single {@code AI_PROVIDER} toggle as well as independent overrides
 * via {@code EMBEDDING_PROVIDER} and {@code THREADER_PROVIDER} for hybrid setups.
 */
@ConfigurationProperties(prefix = "mindpalace.ai")
public record AiProperties(
        String provider,
        String embeddingProvider,
        String threaderProvider,
        OllamaSettings ollama,
        ApiSettings api
) {
    public AiProperties {
        provider = (provider == null || provider.isBlank()) ? "precomputed" : provider;
        embeddingProvider = embeddingProvider == null ? "" : embeddingProvider;
        threaderProvider = threaderProvider == null ? "" : threaderProvider;
        ollama = ollama == null ? new OllamaSettings("http://localhost:11434", "nomic-embed-text", "qwen2.5:7b") : ollama;
        api = api == null ? new ApiSettings("https://generativelanguage.googleapis.com", "", "gemini-2.5-flash") : api;
    }

    public AiMode resolvedEmbeddingMode() {
        return embeddingProvider.isBlank() ? AiMode.parse(provider) : AiMode.parse(embeddingProvider);
    }

    public AiMode resolvedThreaderMode() {
        return threaderProvider.isBlank() ? AiMode.parse(provider) : AiMode.parse(threaderProvider);
    }

    public record OllamaSettings(String baseUrl, String embedModel, String chatModel) {
    }

    public record ApiSettings(String baseUrl, String apiKey, String model) {
        public boolean hasApiKey() {
            return apiKey != null && !apiKey.isBlank();
        }
    }
}
