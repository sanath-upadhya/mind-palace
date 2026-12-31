package com.sanathupadhya.mindpalace.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.sanathupadhya.mindpalace.AbstractPostgresIntegrationTest;
import com.sanathupadhya.mindpalace.domain.EnrichmentStatus;
import com.sanathupadhya.mindpalace.observability.LogCapture;
import com.sanathupadhya.mindpalace.observability.LogEvents;
import com.sanathupadhya.mindpalace.repository.NeuronRepository;
import com.sanathupadhya.mindpalace.repository.SynapseRepository;
import com.sanathupadhya.mindpalace.service.EnrichmentService;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.stream.Collectors;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class ApiModeCaptureAndResilienceIntegrationTest extends AbstractPostgresIntegrationTest {

    private static final String TEST_SECRET = "AIza-TEST-ONLY-DO-NOT-EXPOSE-777";
    private static final HttpServer MOCK_API;
    private static final AtomicBoolean API_AVAILABLE = new AtomicBoolean(true);

    static {
        try {
            MOCK_API = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            MOCK_API.createContext("/v1beta/models/", ApiModeCaptureAndResilienceIntegrationTest::handleGeminiRequest);
            MOCK_API.start();
        } catch (IOException ex) {
            throw new ExceptionInInitializerError(ex);
        }
    }

    @AfterAll
    static void stopMockServer() {
        MOCK_API.stop(0);
    }

    @DynamicPropertySource
    static void registerApiProperties(DynamicPropertyRegistry registry) {
        String baseUrl = "http://127.0.0.1:" + MOCK_API.getAddress().getPort();
        registry.add("mindpalace.ai.provider", () -> "api");
        registry.add("mindpalace.ai.api.base-url", () -> baseUrl);
        registry.add("mindpalace.ai.api.api-key", () -> TEST_SECRET);
        registry.add("mindpalace.ai.api.model", () -> "gemini-2.5-flash");
    }

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private NeuronRepository neuronRepository;

    @Autowired
    private SynapseRepository synapseRepository;

    @Test
    void enrichesCapturedNeuronImmediatelyWhenApiIsHealthyAndNeverExposesSecret() throws Exception {
        API_AVAILABLE.set(true);

        String configResponse = mockMvc.perform(get("/api/brain/ai-config"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.embeddingProvider").value("api"))
                .andExpect(jsonPath("$.threaderProvider").value("api"))
                .andReturn()
                .getResponse()
                .getContentAsString();
        assertThat(configResponse).doesNotContain(TEST_SECRET);

        mockMvc.perform(post("/api/neurons")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "label": "Kalman Filter",
                                  "title": "Kalman State Estimation",
                                  "summary": "Fusing noisy sensor observations with a predictive state-transition model.",
                                  "lobe": "OCCIPITAL",
                                  "tags": ["estimation", "bayes", "control"],
                                  "published": true
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value("kalman-filter"))
                .andExpect(jsonPath("$.enrichmentStatus").value("READY"));

        assertThat(neuronRepository.findEmbedding("kalman-filter")).isPresent();
        assertThat(synapseRepository.existsBetween("kalman-filter", "ptp")).isTrue();
    }

    @Test
    void preservesCapturedNeuronAsPendingWhenApiProviderIsTemporarilyUnreachableThenRecoversOnBatchRun()
            throws Exception {
        API_AVAILABLE.set(false);

        // Capture MUST NOT fail even when the external API returns 503
        mockMvc.perform(post("/api/neurons")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "label": "Erasure Coding",
                                  "title": "Reed-Solomon Erasure Coding",
                                  "summary": "Recovering lost shards across storage nodes with lower overhead than 3x replication.",
                                  "lobe": "PARIETAL",
                                  "tags": ["storage", "fault-tolerance"],
                                  "published": false
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value("erasure-coding"))
                .andExpect(jsonPath("$.enrichmentStatus").value("PENDING"));

        assertThat(neuronRepository.findById("erasure-coding"))
                .isPresent()
                .get()
                .extracting(n -> n.enrichmentStatus())
                .isEqualTo(EnrichmentStatus.PENDING);

        // Direct batch run while API is still down returns 502 Bad Gateway without leaking API key
        String errorBody = mockMvc.perform(post("/api/enrichment/run"))
                .andExpect(status().isBadGateway())
                .andReturn()
                .getResponse()
                .getContentAsString();
        assertThat(errorBody).doesNotContain(TEST_SECRET);

        // Once the API recovers, POST /api/enrichment/run promotes the PENDING neuron to READY
        API_AVAILABLE.set(true);
        mockMvc.perform(post("/api/enrichment/run"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.enrichedCount").value(1))
                .andExpect(jsonPath("$.results[0].neuron.id").value("erasure-coding"))
                .andExpect(jsonPath("$.results[0].neuron.enrichmentStatus").value("READY"));
    }

    @Test
    void logsProviderOutagesWithReasonAndStatusButNeverTheApiKey() throws Exception {
        API_AVAILABLE.set(false);
        try (LogCapture logs = new LogCapture(EnrichmentService.class)) {
            mockMvc.perform(post("/api/neurons")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {
                                      "label": "Bloom Filter",
                                      "summary": "Probabilistic set membership.",
                                      "lobe": "PARIETAL",
                                      "published": false
                                    }
                                    """))
                    .andExpect(status().isCreated());
            assertThat(LogCapture.fields(logs.single(LogEvents.AI_CALL_FAILED)))
                    .containsEntry("operation", "embedding")
                    .containsEntry("reason", "HTTP_ERROR")
                    .containsEntry("providerStatus", "503");
            assertThat(LogCapture.fields(logs.single(LogEvents.ENRICHMENT_NEURON_FAILED)))
                    .containsEntry("trigger", "capture");

            mockMvc.perform(post("/api/enrichment/run")).andExpect(status().isBadGateway());
            assertThat(logs.withEvent(LogEvents.ENRICHMENT_BATCH_FAILED)).hasSize(1);
            assertThat(logs.allText()).doesNotContain(TEST_SECRET);
        } finally {
            API_AVAILABLE.set(true);
        }
    }

    private static void handleGeminiRequest(HttpExchange exchange) throws IOException {
        exchange.getRequestBody().readAllBytes();
        String apiKeyHeader = exchange.getRequestHeaders().getFirst("x-goog-api-key");
        if (!TEST_SECRET.equals(apiKeyHeader)) {
            writeJson(exchange, 401, "{\"error\":\"Missing x-goog-api-key header\"}");
            return;
        }
        if (!API_AVAILABLE.get()) {
            writeJson(exchange, 503, "{\"error\":\"Upstream temporarily unavailable for " + TEST_SECRET + "\"}");
            return;
        }

        String path = exchange.getRequestURI().getPath();
        if (path.endsWith(":embedContent")) {
            String valuesJson = basisVector(0, 0.77, 1, 0.63).stream()
                    .map(Object::toString)
                    .collect(Collectors.joining(",", "[", "]"));
            writeJson(exchange, 200, "{\"embedding\":{\"values\":" + valuesJson + "}}");
            return;
        }
        if (path.endsWith(":generateContent")) {
            String body = """
                    {
                      "candidates": [
                        {
                          "content": {
                            "parts": [
                              {
                                "text": "{\\"synapses\\":[{\\"targetNeuronId\\":\\"ptp\\",\\"weight\\":0.84,\\"kind\\":\\"Math\\",\\"explanation\\":\\"PTP servo loops and Kalman filters both filter noisy clock/sensor drift over time.\\"}]}"
                              }
                            ]
                          }
                        }
                      ]
                    }
                    """;
            writeJson(exchange, 200, body);
            return;
        }
        writeJson(exchange, 404, "{\"error\":\"Unknown endpoint\"}");
    }

    private static void writeJson(HttpExchange exchange, int status, String json) throws IOException {
        byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json");
        exchange.sendResponseHeaders(status, bytes.length);
        try (OutputStream os = exchange.getResponseBody()) {
            os.write(bytes);
        }
    }

    private static List<Double> basisVector(int idxA, double valA, int idxB, double valB) {
        List<Double> vec = new ArrayList<>(NeuronRepository.EMBEDDING_DIMENSIONS);
        for (int i = 0; i < NeuronRepository.EMBEDDING_DIMENSIONS; i++) {
            vec.add(0.0);
        }
        vec.set(idxA, valA);
        vec.set(idxB, valB);
        return vec;
    }
}
