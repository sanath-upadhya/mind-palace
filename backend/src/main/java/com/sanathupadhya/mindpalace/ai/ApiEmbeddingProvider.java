package com.sanathupadhya.mindpalace.ai;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sanathupadhya.mindpalace.ai.AiProperties.ApiSettings;
import com.sanathupadhya.mindpalace.repository.NeuronRepository;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/**
 * Generates vector embeddings via an external HTTP LLM API ({@code EMBEDDING_PROVIDER=api}).
 *
 * <p>Supports both Google Gemini native REST ({@code :embedContent} with {@code x-goog-api-key})
 * and OpenAI-compatible REST ({@code /v1/embeddings} with {@code Authorization: Bearer}).
 * Never places {@code AI_API_KEY} in URLs, logs, or error messages.
 */
public class ApiEmbeddingProvider implements EmbeddingProvider {

    static final String MISSING_KEY_MESSAGE =
            "AI_API_KEY is missing. Configure AI_API_KEY to use AI provider mode 'api', "
                    + "or switch AI_PROVIDER to 'precomputed' or 'ollama'.";

    private final ApiSettings settings;
    private final RestClient restClient;
    private final ObjectMapper objectMapper;

    public ApiEmbeddingProvider(ApiSettings settings, RestClient restClient, ObjectMapper objectMapper) {
        this.settings = Objects.requireNonNull(settings, "settings");
        this.restClient = Objects.requireNonNull(restClient, "restClient");
        this.objectMapper = Objects.requireNonNull(objectMapper, "objectMapper");
    }

    @Override
    public AiMode mode() {
        return AiMode.API;
    }

    @Override
    public List<Double> embed(String text) {
        if (!settings.hasApiKey()) {
            throw new AiConfigurationException(MISSING_KEY_MESSAGE);
        }
        if (text == null || text.isBlank()) {
            throw new IllegalArgumentException("Text to embed must not be blank");
        }

        if (settings.usesGeminiNativeApi()) {
            return embedViaGemini(text);
        }
        return embedViaOpenAiCompatible(text);
    }

    private List<Double> embedViaGemini(String text) {
        String embedModel = settings.resolvedEmbedModel();
        String uri = settings.baseUrl() + "/v1beta/models/" + embedModel + ":embedContent";
        Map<String, Object> payload = Map.of(
                "model", "models/" + embedModel,
                "content", Map.of("parts", List.of(Map.of("text", text))),
                "outputDimensionality", NeuronRepository.EMBEDDING_DIMENSIONS
        );

        String rawResponse;
        try {
            rawResponse = restClient.post()
                    .uri(uri)
                    .header("x-goog-api-key", settings.apiKey())
                    .contentType(MediaType.APPLICATION_JSON)
                    .accept(MediaType.APPLICATION_JSON)
                    .body(payload)
                    .retrieve()
                    .body(String.class);
        } catch (RestClientException ex) {
            String safeDetail = AiProviderException.redactSecret(ex.getMessage(), settings.apiKey());
            throw AiProviderException.withoutCause(
                    "External API embedding request failed against " + settings.baseUrl() + ": " + safeDetail,
                    ex
            );
        }
        return parseGeminiEmbeddingResponse(rawResponse);
    }

    private List<Double> embedViaOpenAiCompatible(String text) {
        String embedModel = settings.resolvedEmbedModel();
        String uri = resolveOpenAiEndpoint(settings.baseUrl(), "/embeddings");
        Map<String, Object> payload = Map.of(
                "model", embedModel,
                "input", text,
                "dimensions", NeuronRepository.EMBEDDING_DIMENSIONS
        );

        String rawResponse;
        try {
            rawResponse = restClient.post()
                    .uri(uri)
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + settings.apiKey())
                    .contentType(MediaType.APPLICATION_JSON)
                    .accept(MediaType.APPLICATION_JSON)
                    .body(payload)
                    .retrieve()
                    .body(String.class);
        } catch (RestClientException ex) {
            String safeDetail = AiProviderException.redactSecret(ex.getMessage(), settings.apiKey());
            throw AiProviderException.withoutCause(
                    "External API embedding request failed against " + settings.baseUrl() + ": " + safeDetail,
                    ex
            );
        }
        return parseOpenAiEmbeddingResponse(rawResponse);
    }

    private List<Double> parseGeminiEmbeddingResponse(String rawBody) {
        JsonNode root = parseJsonTree(rawBody);
        JsonNode values = root.path("embedding").path("values");
        if (values.isArray()) {
            return ThreaderPromptSupport.parseVectorNode(values, "API");
        }
        JsonNode embeddings = root.path("embeddings");
        if (embeddings.isArray() && !embeddings.isEmpty()) {
            return ThreaderPromptSupport.parseVectorNode(embeddings.get(0).path("values"), "API");
        }
        throw new AiProviderException("API embedding response missing 'embedding.values' vector array");
    }

    private List<Double> parseOpenAiEmbeddingResponse(String rawBody) {
        JsonNode root = parseJsonTree(rawBody);
        JsonNode data = root.path("data");
        if (data.isArray() && !data.isEmpty()) {
            return ThreaderPromptSupport.parseVectorNode(data.get(0).path("embedding"), "API");
        }
        throw new AiProviderException("API embedding response missing 'data[0].embedding' vector array");
    }

    private JsonNode parseJsonTree(String rawBody) {
        if (rawBody == null || rawBody.isBlank()) {
            throw new AiProviderException("API embedding response body was empty");
        }
        try {
            return objectMapper.readTree(rawBody);
        } catch (JsonProcessingException ex) {
            throw new AiProviderException("API embedding response was not valid JSON");
        }
    }

    static String resolveOpenAiEndpoint(String baseUrl, String leafPath) {
        String lower = baseUrl.toLowerCase(Locale.ROOT);
        if (lower.endsWith("/v1") || lower.endsWith("/openai")) {
            return baseUrl + leafPath;
        }
        return baseUrl + "/v1" + leafPath;
    }
}
