package com.sanathupadhya.mindpalace.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.sanathupadhya.mindpalace.AbstractPostgresIntegrationTest;
import com.sanathupadhya.mindpalace.domain.BrainLobe;
import com.sanathupadhya.mindpalace.domain.EnrichmentStatus;
import com.sanathupadhya.mindpalace.repository.NeuronRepository;
import com.sanathupadhya.mindpalace.repository.NeuronRepository.NeighborMatch;
import com.sanathupadhya.mindpalace.repository.SynapseRepository;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.concurrent.atomic.AtomicReference;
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
class OllamaEnrichmentIntegrationTest extends AbstractPostgresIntegrationTest {

    private static final HttpServer MOCK_OLLAMA;
    private static final AtomicReference<String> LAST_CHAT_REQUEST_BODY = new AtomicReference<>("");
    private static final AtomicReference<String> NEXT_CHAT_CONTENT_JSON = new AtomicReference<>(
            "{\"synapses\":[]}"
    );

    static {
        try {
            MOCK_OLLAMA = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            MOCK_OLLAMA.createContext("/api/embeddings", OllamaEnrichmentIntegrationTest::handleEmbeddings);
            MOCK_OLLAMA.createContext("/api/chat", OllamaEnrichmentIntegrationTest::handleChat);
            MOCK_OLLAMA.start();
        } catch (IOException ex) {
            throw new ExceptionInInitializerError(ex);
        }
    }

    @AfterAll
    static void stopMockServer() {
        MOCK_OLLAMA.stop(0);
    }

    @DynamicPropertySource
    static void registerOllamaProperties(DynamicPropertyRegistry registry) {
        String baseUrl = "http://127.0.0.1:" + MOCK_OLLAMA.getAddress().getPort();
        registry.add("mindpalace.ai.provider", () -> "ollama");
        registry.add("mindpalace.ai.ollama.base-url", () -> baseUrl);
        registry.add("mindpalace.ai.ollama.embed-model", () -> "nomic-embed-text");
        registry.add("mindpalace.ai.ollama.chat-model", () -> "qwen2.5:7b");
    }

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private NeuronRepository neuronRepository;

    @Autowired
    private SynapseRepository synapseRepository;

    @Test
    void crossDomainNearestNeighborSearchPrioritizesOtherBrainLobes() {
        // Query belongs to FRONTAL lobe. Seed a nearly identical FRONTAL neighbor (gametheory)
        // and two cross-lobe neighbors (raft in PARIETAL, threebody in TEMPORAL).
        List<Double> queryVec = basisVector(0, 1.0, 1, 0.0);
        List<Double> sameLobeVeryClose = basisVector(0, 0.99, 1, 0.14);
        List<Double> crossLobeHigh = basisVector(0, 0.85, 1, 0.52);
        List<Double> crossLobeMedium = basisVector(0, 0.60, 1, 0.80);

        neuronRepository.updateEmbedding("gametheory", sameLobeVeryClose);
        neuronRepository.updateEmbedding("raft", crossLobeHigh);
        neuronRepository.updateEmbedding("threebody", crossLobeMedium);

        List<NeighborMatch> matches = neuronRepository.findCrossDomainNearestByEmbedding(
                queryVec,
                BrainLobe.FRONTAL,
                3,
                Set.of("poker")
        );

        assertThat(matches).hasSize(3);
        // Cross-domain lobes come ahead of FRONTAL even though gametheory had higher raw cosine similarity
        assertThat(matches.get(0).neuron().id()).isEqualTo("raft");
        assertThat(matches.get(1).neuron().id()).isEqualTo("threebody");
        assertThat(matches.get(2).neuron().id()).isEqualTo("gametheory");
    }

    @Test
    void batchAndSingleEnrichmentEmbedsPendingNeuronsIgnoresSelfLoopsAndDuplicatesAndTransitionsToReady()
            throws Exception {
        // Seed embeddings on cross-lobe neurons so pgvector cosine search returns them
        neuronRepository.updateEmbedding("raft", basisVector(0, 0.92, 1, 0.39));
        neuronRepository.updateEmbedding("memento", basisVector(0, 0.81, 1, 0.58));

        // Capture a new neuron in ollama mode -> queued as PENDING
        mockMvc.perform(post("/api/neurons")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "label": "Auction Theory",
                                  "title": "Vickrey & Second-Price Auctions",
                                  "summary": "Truthful bidding becomes dominant when price equals highest competing bid.",
                                  "lobe": "FRONTAL",
                                  "tags": ["auctions", "incentives"],
                                  "published": true
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value("auction-theory"))
                .andExpect(jsonPath("$.enrichmentStatus").value("PENDING"));

        // Pre-wire an existing synapse (memento -> auction-theory) to verify reverse undirected duplicate is ignored
        mockMvc.perform(post("/api/synapses")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "sourceId": "memento",
                                  "targetId": "auction-theory",
                                  "weight": 0.72,
                                  "kind": "Theme",
                                  "explanation": "Pre-existing manual link."
                                }
                                """))
                .andExpect(status().isCreated());

        // Configure Ollama chat response including:
        // 1. valid cross-domain synapse (raft)
        // 2. self-loop (auction-theory -> auction-theory) -> must be ignored
        // 3. existing undirected duplicate (auction-theory -> memento) -> must be ignored
        // 4. unknown target ID (ghost-neuron) -> must be ignored
        NEXT_CHAT_CONTENT_JSON.set("""
                {
                  "synapses": [
                    {
                      "targetNeuronId": "raft",
                      "weight": 0.86,
                      "kind": "Analogy",
                      "explanation": "Sealed bids and randomized election terms both prevent strategic sniping."
                    },
                    {
                      "targetNeuronId": "auction-theory",
                      "weight": 0.99,
                      "kind": "Self",
                      "explanation": "Should be ignored as self-loop."
                    },
                    {
                      "targetNeuronId": "memento",
                      "weight": 0.88,
                      "kind": "Duplicate",
                      "explanation": "Should be ignored because memento<->auction-theory already exists."
                    },
                    {
                      "targetNeuronId": "ghost-neuron",
                      "weight": 0.75,
                      "kind": "Ghost",
                      "explanation": "Should be ignored because target neuron does not exist."
                    }
                  ]
                }
                """);

        mockMvc.perform(post("/api/enrichment/run"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.embeddingProvider").value("ollama"))
                .andExpect(jsonPath("$.threaderProvider").value("ollama"))
                .andExpect(jsonPath("$.totalPending").value(1))
                .andExpect(jsonPath("$.enrichedCount").value(1))
                .andExpect(jsonPath("$.failedCount").value(0))
                .andExpect(jsonPath("$.synapsesCreated").value(1))
                .andExpect(jsonPath("$.results[0].neuron.id").value("auction-theory"))
                .andExpect(jsonPath("$.results[0].neuron.enrichmentStatus").value("READY"))
                .andExpect(jsonPath("$.results[0].embeddingUpdated").value(true))
                .andExpect(jsonPath("$.results[0].createdSynapses[0].targetId").value("raft"));

        assertThat(LAST_CHAT_REQUEST_BODY.get()).contains("[CROSS-LOBE]");
        assertThat(neuronRepository.findById("auction-theory"))
                .isPresent()
                .get()
                .extracting(n -> n.enrichmentStatus())
                .isEqualTo(EnrichmentStatus.READY);
        assertThat(neuronRepository.findEmbedding("auction-theory"))
                .isPresent()
                .get()
                .satisfies(vec -> assertThat(vec).hasSize(NeuronRepository.EMBEDDING_DIMENSIONS));
        assertThat(synapseRepository.existsBetween("auction-theory", "raft")).isTrue();

        // Re-enriching a single neuron via POST /api/enrichment/{neuronId} is idempotent (0 duplicate synapses)
        mockMvc.perform(post("/api/enrichment/auction-theory"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.neuron.id").value("auction-theory"))
                .andExpect(jsonPath("$.neuron.enrichmentStatus").value("READY"))
                .andExpect(jsonPath("$.embeddingUpdated").value(true))
                .andExpect(jsonPath("$.createdSynapses").isEmpty());

        // Unknown neuron returns 404 Not Found
        mockMvc.perform(post("/api/enrichment/does-not-exist"))
                .andExpect(status().isNotFound());
    }

    private static void handleEmbeddings(HttpExchange exchange) throws IOException {
        exchange.getRequestBody().readAllBytes();
        String vectorJson = basisVector(0, 0.88, 1, 0.47).stream()
                .map(Object::toString)
                .collect(Collectors.joining(",", "[", "]"));
        byte[] body = ("{\"embedding\":" + vectorJson + "}").getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json");
        exchange.sendResponseHeaders(200, body.length);
        try (OutputStream os = exchange.getResponseBody()) {
            os.write(body);
        }
    }

    private static void handleChat(HttpExchange exchange) throws IOException {
        String requestBody = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
        LAST_CHAT_REQUEST_BODY.set(requestBody);
        String escaped = NEXT_CHAT_CONTENT_JSON.get()
                .replace("\\", "\\\\")
                .replace("\"", "\\\"")
                .replace("\n", "\\n");
        String responseJson = "{\"model\":\"qwen2.5:7b\",\"done\":true,\"message\":{\"role\":\"assistant\",\"content\":\""
                + escaped + "\"}}";
        byte[] body = responseJson.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json");
        exchange.sendResponseHeaders(200, body.length);
        try (OutputStream os = exchange.getResponseBody()) {
            os.write(body);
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
