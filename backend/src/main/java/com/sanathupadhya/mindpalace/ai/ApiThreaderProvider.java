package com.sanathupadhya.mindpalace.ai;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sanathupadhya.mindpalace.ai.AiProperties.ApiSettings;
import com.sanathupadhya.mindpalace.domain.Neuron;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/**
 * Proposes weighted cross-domain synapses via an external HTTP LLM API ({@code THREADER_PROVIDER=api}).
 *
 * <p>Supports both Google Gemini native REST ({@code :generateContent} with {@code x-goog-api-key})
 * and OpenAI-compatible REST ({@code /v1/chat/completions} with {@code Authorization: Bearer}).
 * Never places {@code AI_API_KEY} in URLs, logs, or error messages.
 */
public class ApiThreaderProvider implements ThreaderProvider {

    private final ApiSettings settings;
    private final RestClient restClient;
    private final ObjectMapper objectMapper;

    public ApiThreaderProvider(ApiSettings settings, RestClient restClient, ObjectMapper objectMapper) {
        this.settings = Objects.requireNonNull(settings, "settings");
        this.restClient = Objects.requireNonNull(restClient, "restClient");
        this.objectMapper = Objects.requireNonNull(objectMapper, "objectMapper");
    }

    @Override
    public AiMode mode() {
        return AiMode.API;
    }

    @Override
    public List<ProposedSynapse> suggestSynapses(Neuron source, List<Neuron> candidates) {
        Objects.requireNonNull(source, "source");
        if (!settings.hasApiKey()) {
            throw new AiConfigurationException(ApiEmbeddingProvider.MISSING_KEY_MESSAGE);
        }
        if (candidates == null || candidates.isEmpty()) {
            return List.of();
        }

        if (settings.usesGeminiNativeApi()) {
            return suggestViaGemini(source, candidates);
        }
        return suggestViaOpenAiCompatible(source, candidates);
    }

    private List<ProposedSynapse> suggestViaGemini(Neuron source, List<Neuron> candidates) {
        String chatModel = settings.resolvedChatModel();
        String uri = settings.baseUrl() + "/v1beta/models/" + chatModel + ":generateContent";
        Map<String, Object> payload = Map.of(
                "systemInstruction", Map.of(
                        "parts", List.of(Map.of("text", ThreaderPromptSupport.SYSTEM_PROMPT))
                ),
                "contents", List.of(
                        Map.of(
                                "role", "user",
                                "parts", List.of(Map.of(
                                        "text", ThreaderPromptSupport.buildUserPrompt(source, candidates)
                                ))
                        )
                ),
                "generationConfig", Map.of(
                        "responseMimeType", "application/json",
                        "temperature", 0.2
                )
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
                    "External API threader request failed against " + settings.baseUrl() + ": " + safeDetail,
                    ex
            );
        }

        JsonNode root = parseJsonTree(rawResponse);
        JsonNode candidatesNode = root.path("candidates");
        if (!candidatesNode.isArray() || candidatesNode.isEmpty()) {
            throw new AiProviderException("API threader response contained no generation candidates");
        }
        JsonNode partsNode = candidatesNode.get(0).path("content").path("parts");
        if (!partsNode.isArray() || partsNode.isEmpty()) {
            throw new AiProviderException("API threader response missing 'candidates[0].content.parts'");
        }
        String text = partsNode.get(0).path("text").asText(null);
        String safeText = AiProviderException.redactSecret(text, settings.apiKey());
        return ThreaderPromptSupport.parseProposals(objectMapper, safeText, "API");
    }

    private List<ProposedSynapse> suggestViaOpenAiCompatible(Neuron source, List<Neuron> candidates) {
        String chatModel = settings.resolvedChatModel();
        String uri = ApiEmbeddingProvider.resolveOpenAiEndpoint(settings.baseUrl(), "/chat/completions");
        Map<String, Object> payload = Map.of(
                "model", chatModel,
                "temperature", 0.2,
                "response_format", Map.of("type", "json_object"),
                "messages", List.of(
                        Map.of("role", "system", "content", ThreaderPromptSupport.SYSTEM_PROMPT),
                        Map.of("role", "user", "content", ThreaderPromptSupport.buildUserPrompt(source, candidates))
                )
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
                    "External API threader request failed against " + settings.baseUrl() + ": " + safeDetail,
                    ex
            );
        }

        JsonNode root = parseJsonTree(rawResponse);
        JsonNode choices = root.path("choices");
        if (!choices.isArray() || choices.isEmpty()) {
            throw new AiProviderException("API threader response missing 'choices'");
        }
        String content = choices.get(0).path("message").path("content").asText(null);
        String safeContent = AiProviderException.redactSecret(content, settings.apiKey());
        return ThreaderPromptSupport.parseProposals(objectMapper, safeContent, "API");
    }

    private JsonNode parseJsonTree(String rawBody) {
        if (rawBody == null || rawBody.isBlank()) {
            throw new AiProviderException("API threader response body was empty");
        }
        try {
            return objectMapper.readTree(rawBody);
        } catch (JsonProcessingException ex) {
            throw new AiProviderException("API threader response was not valid JSON");
        }
    }
}
