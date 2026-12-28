package com.sanathupadhya.mindpalace.ai;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sanathupadhya.mindpalace.ai.AiProperties.OllamaSettings;
import com.sanathupadhya.mindpalace.domain.Neuron;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.springframework.http.MediaType;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/**
 * Proposes weighted cross-domain synapses via Ollama's {@code POST /api/chat} JSON mode.
 */
public class OllamaThreaderProvider implements ThreaderProvider {

    private final OllamaSettings settings;
    private final RestClient restClient;
    private final ObjectMapper objectMapper;

    public OllamaThreaderProvider(OllamaSettings settings, RestClient restClient, ObjectMapper objectMapper) {
        this.settings = Objects.requireNonNull(settings, "settings");
        this.restClient = Objects.requireNonNull(restClient, "restClient");
        this.objectMapper = Objects.requireNonNull(objectMapper, "objectMapper");
    }

    @Override
    public AiMode mode() {
        return AiMode.OLLAMA;
    }

    @Override
    public List<ProposedSynapse> suggestSynapses(Neuron source, List<Neuron> candidates) {
        Objects.requireNonNull(source, "source");
        if (candidates == null || candidates.isEmpty()) {
            return List.of();
        }

        Map<String, Object> payload = Map.of(
                "model", settings.chatModel(),
                "stream", false,
                "format", "json",
                "options", Map.of("temperature", 0.2),
                "messages", List.of(
                        Map.of("role", "system", "content", ThreaderPromptSupport.SYSTEM_PROMPT),
                        Map.of("role", "user", "content", ThreaderPromptSupport.buildUserPrompt(source, candidates))
                )
        );

        String rawResponse;
        try {
            rawResponse = restClient.post()
                    .uri(settings.baseUrl() + "/api/chat")
                    .contentType(MediaType.APPLICATION_JSON)
                    .accept(MediaType.APPLICATION_JSON)
                    .body(payload)
                    .retrieve()
                    .body(String.class);
        } catch (RestClientException ex) {
            throw new AiProviderException(
                    "Ollama threader chat request failed against " + settings.baseUrl() + ": " + ex.getMessage(),
                    ex
            );
        }

        if (rawResponse == null || rawResponse.isBlank()) {
            throw new AiProviderException("Ollama /api/chat response body was empty");
        }

        JsonNode root;
        try {
            root = objectMapper.readTree(rawResponse);
        } catch (JsonProcessingException ex) {
            throw new AiProviderException("Ollama /api/chat response was not valid JSON", ex);
        }

        JsonNode contentNode = root.path("message").path("content");
        if (contentNode.isMissingNode() || contentNode.isNull()) {
            contentNode = root.path("response");
        }
        if (contentNode.isMissingNode() || contentNode.isNull()) {
            throw new AiProviderException("Ollama /api/chat response missing 'message.content'");
        }
        return ThreaderPromptSupport.parseProposals(objectMapper, contentNode.asText(), "Ollama");
    }
}
