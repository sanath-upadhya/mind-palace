package com.sanathupadhya.mindpalace.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.jsonPath;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sanathupadhya.mindpalace.ai.AiProperties.ApiSettings;
import com.sanathupadhya.mindpalace.ai.ThreaderProvider.ProposedSynapse;
import com.sanathupadhya.mindpalace.domain.BrainLobe;
import com.sanathupadhya.mindpalace.domain.EnrichmentStatus;
import com.sanathupadhya.mindpalace.domain.Neuron;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class ApiProvidersTest {

    private final ObjectMapper objectMapper = new ObjectMapper();

    private static final Neuron SOURCE = new Neuron(
            "b-trees", "B-Trees", "B-Trees & LSM Trees",
            "Write amplification vs read amplification in storage engines.",
            BrainLobe.PARIETAL, 440, 180, List.of("storage", "btree"),
            "concept", null, true, EnrichmentStatus.PENDING
    );

    private static final Neuron CANDIDATE = new Neuron(
            "memento", "Memento", "Memento (Film)",
            "Append-only Polaroid notes act as an immutable external log.",
            BrainLobe.TEMPORAL, 395, 345, List.of("film", "memory"),
            "film", null, true, EnrichmentStatus.READY
    );

    @Test
    void failsCleanlyWhenApiKeyIsMissingWithoutCallingNetwork() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();

        ApiSettings missingKeySettings = new ApiSettings(
                "https://generativelanguage.googleapis.com",
                "   ",
                "gemini-2.5-flash"
        );
        RestClient client = builder.build();
        ApiEmbeddingProvider embedder = new ApiEmbeddingProvider(missingKeySettings, client, objectMapper);
        ApiThreaderProvider threader = new ApiThreaderProvider(missingKeySettings, client, objectMapper);

        assertThatThrownBy(() -> embedder.embed("storage engines"))
                .isInstanceOf(AiConfigurationException.class)
                .hasMessageContaining("AI_API_KEY is missing");

        assertThatThrownBy(() -> threader.suggestSynapses(SOURCE, List.of(CANDIDATE)))
                .isInstanceOf(AiConfigurationException.class)
                .hasMessageContaining("AI_API_KEY is missing");

        server.verify();
    }

    @Test
    void callsGeminiNativeEndpointsWithHeaderAuthAndNeverPutsKeyInUrl() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();

        String secretKey = "AIza-FAKE-TEST-SECRET-999";
        ApiSettings geminiSettings = new ApiSettings(
                "https://generativelanguage.googleapis.com",
                secretKey,
                "gemini-2.5-flash"
        );
        RestClient client = builder.build();
        ApiEmbeddingProvider embedder = new ApiEmbeddingProvider(geminiSettings, client, objectMapper);
        ApiThreaderProvider threader = new ApiThreaderProvider(geminiSettings, client, objectMapper);

        server.expect(requestTo("https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("x-goog-api-key", secretKey))
                .andExpect(jsonPath("$.outputDimensionality").value(768))
                .andExpect(jsonPath("$.content.parts[0].text").value("B-Trees & LSM Trees"))
                .andRespond(withSuccess(
                        "{\"embedding\":{\"values\":[0.42,-0.18,0.91]}}",
                        MediaType.APPLICATION_JSON
                ));

        String geminiChatBody = """
                {
                  "candidates": [
                    {
                      "content": {
                        "parts": [
                          {
                            "text": "{\\"synapses\\":[{\\"targetNeuronId\\":\\"memento\\",\\"weight\\":0.79,\\"kind\\":\\"Analogy\\",\\"explanation\\":\\"LSM immutable SSTables mirror Memento's append-only Polaroid ledger.\\"}]}"
                          }
                        ]
                      }
                    }
                  ]
                }
                """;

        server.expect(requestTo("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("x-goog-api-key", secretKey))
                .andExpect(jsonPath("$.generationConfig.responseMimeType").value("application/json"))
                .andRespond(withSuccess(geminiChatBody, MediaType.APPLICATION_JSON));

        assertThat(embedder.embed("B-Trees & LSM Trees")).containsExactly(0.42, -0.18, 0.91);
        assertThat(threader.suggestSynapses(SOURCE, List.of(CANDIDATE))).containsExactly(
                new ProposedSynapse(
                        "memento",
                        0.79,
                        "Analogy",
                        "LSM immutable SSTables mirror Memento's append-only Polaroid ledger."
                )
        );
        server.verify();
    }

    @Test
    void supportsOpenAiCompatibleEndpointsAndRedactsSecretFromUpstreamErrors() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();

        String secretKey = "sk-test-sensitive-token-xyz";
        ApiSettings openAiSettings = new ApiSettings(
                "https://api.example.com/v1",
                secretKey,
                "gpt-4o-mini",
                "text-embedding-3-small"
        );
        RestClient client = builder.build();
        ApiEmbeddingProvider embedder = new ApiEmbeddingProvider(openAiSettings, client, objectMapper);
        ApiThreaderProvider threader = new ApiThreaderProvider(openAiSettings, client, objectMapper);

        server.expect(requestTo("https://api.example.com/v1/embeddings"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer " + secretKey))
                .andExpect(jsonPath("$.model").value("text-embedding-3-small"))
                .andExpect(jsonPath("$.dimensions").value(768))
                .andRespond(withSuccess(
                        "{\"data\":[{\"embedding\":[0.5,0.6]}]}",
                        MediaType.APPLICATION_JSON
                ));

        // Simulate upstream echoing the raw secret back in a 401 error body
        server.expect(requestTo("https://api.example.com/v1/chat/completions"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer " + secretKey))
                .andRespond(withStatus(HttpStatus.UNAUTHORIZED)
                        .contentType(MediaType.APPLICATION_JSON)
                        .body("{\"error\":\"Invalid key " + secretKey + "\"}"));

        assertThat(embedder.embed("LSM compaction")).containsExactly(0.5, 0.6);

        assertThatThrownBy(() -> threader.suggestSynapses(SOURCE, List.of(CANDIDATE)))
                .isInstanceOf(AiProviderException.class)
                .satisfies(ex -> {
                    assertThat(ex.getMessage()).doesNotContain(secretKey);
                    assertThat(ex.getMessage()).contains("[REDACTED]");
                });
        server.verify();
    }
}
