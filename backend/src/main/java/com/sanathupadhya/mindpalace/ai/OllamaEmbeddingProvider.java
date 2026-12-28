package com.sanathupadhya.mindpalace.ai;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sanathupadhya.mindpalace.ai.AiProperties.OllamaSettings;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/**
 * Generates vector embeddings via an Ollama server ({@code POST /api/embeddings},
 * with automatic fallback to {@code POST /api/embed} on 404).
 */
public class OllamaEmbeddingProvider implements EmbeddingProvider {

    private final OllamaSettings settings;
    private final RestClient restClient;
    private final ObjectMapper objectMapper;

    public OllamaEmbeddingProvider(OllamaSettings settings, RestClient restClient, ObjectMapper objectMapper) {
        this.settings = Objects.requireNonNull(settings, "settings");
        this.restClient = Objects.requireNonNull(restClient, "restClient");
        this.objectMapper = Objects.requireNonNull(objectMapper, "objectMapper");
    }

    @Override
    public AiMode mode() {
        return AiMode.OLLAMA;
    }

    @Override
    public List<Double> embed(String text) {
        if (text == null || text.isBlank()) {
            throw new IllegalArgumentException("Text to embed must not be blank");
        }
        String rawResponse;
        try {
            rawResponse = postEmbeddingsEndpoint(text);
        } catch (HttpClientErrorException ex) {
            if (ex.getStatusCode() == HttpStatus.NOT_FOUND) {
                rawResponse = postModernEmbedEndpoint(text);
            } else {
                throw new AiProviderException(
                        "Ollama embedding request failed (" + ex.getStatusCode() + ") at " + settings.baseUrl(),
                        ex
                );
            }
        } catch (RestClientException ex) {
            throw new AiProviderException(
                    "Ollama embedding request failed against " + settings.baseUrl() + ": " + ex.getMessage(),
                    ex
            );
        }
        return parseResponse(rawResponse);
    }

    private String postEmbeddingsEndpoint(String text) {
        return restClient.post()
                .uri(settings.baseUrl() + "/api/embeddings")
                .contentType(MediaType.APPLICATION_JSON)
                .accept(MediaType.APPLICATION_JSON)
                .body(Map.of(
                        "model", settings.embedModel(),
                        "prompt", text
                ))
                .retrieve()
                .body(String.class);
    }

    private String postModernEmbedEndpoint(String text) {
        try {
            return restClient.post()
                    .uri(settings.baseUrl() + "/api/embed")
                    .contentType(MediaType.APPLICATION_JSON)
                    .accept(MediaType.APPLICATION_JSON)
                    .body(Map.of(
                            "model", settings.embedModel(),
                            "input", text
                    ))
                    .retrieve()
                    .body(String.class);
        } catch (RestClientException ex) {
            throw new AiProviderException(
                    "Ollama /api/embed request failed against " + settings.baseUrl() + ": " + ex.getMessage(),
                    ex
            );
        }
    }

    private List<Double> parseResponse(String rawBody) {
        if (rawBody == null || rawBody.isBlank()) {
            throw new AiProviderException("Ollama embedding response body was empty");
        }
        JsonNode root;
        try {
            root = objectMapper.readTree(rawBody);
        } catch (JsonProcessingException ex) {
            throw new AiProviderException("Ollama embedding response was not valid JSON", ex);
        }

        if (root.has("embedding") && root.get("embedding").isArray()) {
            return ThreaderPromptSupport.parseVectorNode(root.get("embedding"), "Ollama");
        }
        JsonNode embeddings = root.get("embeddings");
        if (embeddings != null && embeddings.isArray() && !embeddings.isEmpty()) {
            return ThreaderPromptSupport.parseVectorNode(embeddings.get(0), "Ollama");
        }
        throw new AiProviderException(
                "Ollama embedding response missing 'embedding' or 'embeddings' vector array"
        );
    }
}
