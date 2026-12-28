package com.sanathupadhya.mindpalace.ai;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.ConstructorBinding;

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
    public static final String DEFAULT_OLLAMA_BASE_URL = "http://localhost:11434";
    public static final String DEFAULT_OLLAMA_EMBED_MODEL = "nomic-embed-text";
    public static final String DEFAULT_OLLAMA_CHAT_MODEL = "qwen2.5:7b";

    public static final String DEFAULT_API_BASE_URL = "https://generativelanguage.googleapis.com";
    public static final String DEFAULT_API_MODEL = "gemini-2.5-flash";
    public static final String DEFAULT_GEMINI_EMBED_MODEL = "gemini-embedding-001";

    public AiProperties {
        provider = (provider == null || provider.isBlank()) ? "precomputed" : provider.trim();
        embeddingProvider = embeddingProvider == null ? "" : embeddingProvider.trim();
        threaderProvider = threaderProvider == null ? "" : threaderProvider.trim();
        ollama = ollama == null
                ? new OllamaSettings(DEFAULT_OLLAMA_BASE_URL, DEFAULT_OLLAMA_EMBED_MODEL, DEFAULT_OLLAMA_CHAT_MODEL)
                : ollama;
        api = api == null
                ? new ApiSettings(DEFAULT_API_BASE_URL, "", DEFAULT_API_MODEL, "")
                : api;
    }

    public AiMode resolvedEmbeddingMode() {
        return embeddingProvider.isBlank() ? AiMode.parse(provider) : AiMode.parse(embeddingProvider);
    }

    public AiMode resolvedThreaderMode() {
        return threaderProvider.isBlank() ? AiMode.parse(provider) : AiMode.parse(threaderProvider);
    }

    public record OllamaSettings(String baseUrl, String embedModel, String chatModel) {
        public OllamaSettings {
            baseUrl = stripTrailingSlashes(
                    (baseUrl == null || baseUrl.isBlank()) ? DEFAULT_OLLAMA_BASE_URL : baseUrl.trim()
            );
            embedModel = (embedModel == null || embedModel.isBlank()) ? DEFAULT_OLLAMA_EMBED_MODEL : embedModel.trim();
            chatModel = (chatModel == null || chatModel.isBlank()) ? DEFAULT_OLLAMA_CHAT_MODEL : chatModel.trim();
        }
    }

    public record ApiSettings(String baseUrl, String apiKey, String model, String embedModel) {
        @ConstructorBinding
        public ApiSettings(String baseUrl, String apiKey, String model, String embedModel) {
            this.baseUrl = stripTrailingSlashes(
                    (baseUrl == null || baseUrl.isBlank()) ? DEFAULT_API_BASE_URL : baseUrl.trim()
            );
            this.apiKey = apiKey == null ? "" : apiKey.trim();
            this.model = (model == null || model.isBlank()) ? DEFAULT_API_MODEL : model.trim();
            this.embedModel = embedModel == null ? "" : embedModel.trim();
        }

        public ApiSettings(String baseUrl, String apiKey, String model) {
            this(baseUrl, apiKey, model, "");
        }

        public boolean hasApiKey() {
            return !apiKey.isBlank();
        }

        public boolean usesGeminiNativeApi() {
            String lowerUrl = baseUrl.toLowerCase(java.util.Locale.ROOT);
            if (lowerUrl.endsWith("/v1") || lowerUrl.endsWith("/openai")) {
                return false;
            }
            if (lowerUrl.contains("generativelanguage.googleapis.com")) {
                return true;
            }
            String lowerModel = model.toLowerCase(java.util.Locale.ROOT);
            String lowerEmbed = embedModel.toLowerCase(java.util.Locale.ROOT);
            return lowerModel.startsWith("gemini")
                    || lowerModel.startsWith("models/gemini")
                    || lowerModel.contains("text-embedding-004")
                    || lowerEmbed.startsWith("gemini")
                    || lowerEmbed.startsWith("models/gemini")
                    || lowerEmbed.contains("text-embedding-004");
        }

        /**
         * Resolves the model used for embeddings. Uses {@code embedModel} if explicitly set;
         * otherwise uses {@code model}, automatically mapping Gemini chat models (like
         * {@code gemini-2.5-flash}) to {@code gemini-embedding-001} on Gemini native REST.
         */
        public String resolvedEmbedModel() {
            if (!embedModel.isBlank()) {
                return stripModelsPrefix(embedModel);
            }
            String cleanModel = stripModelsPrefix(model);
            String lower = cleanModel.toLowerCase(java.util.Locale.ROOT);
            if (usesGeminiNativeApi() && lower.startsWith("gemini-") && !lower.contains("embed")) {
                return DEFAULT_GEMINI_EMBED_MODEL;
            }
            return cleanModel;
        }

        public String resolvedChatModel() {
            return stripModelsPrefix(model);
        }

        private static String stripModelsPrefix(String raw) {
            return raw.startsWith("models/") ? raw.substring("models/".length()) : raw;
        }

        @Override
        public String toString() {
            return "ApiSettings[baseUrl=" + baseUrl
                    + ", apiKey=" + (hasApiKey() ? "[REDACTED]" : "[EMPTY]")
                    + ", model=" + model
                    + ", embedModel=" + embedModel + "]";
        }
    }

    private static String stripTrailingSlashes(String url) {
        int end = url.length();
        while (end > 0 && url.charAt(end - 1) == '/') {
            end--;
        }
        return url.substring(0, end);
    }
}
