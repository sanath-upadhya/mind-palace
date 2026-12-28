package com.sanathupadhya.mindpalace.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sanathupadhya.mindpalace.AbstractPostgresIntegrationTest;
import com.sanathupadhya.mindpalace.ai.AiProperties;
import com.sanathupadhya.mindpalace.ai.AiProperties.ApiSettings;
import com.sanathupadhya.mindpalace.ai.AiProperties.OllamaSettings;
import com.sanathupadhya.mindpalace.ai.AiProviderConfig;
import com.sanathupadhya.mindpalace.domain.BrainLobe;
import com.sanathupadhya.mindpalace.domain.EnrichmentStatus;
import com.sanathupadhya.mindpalace.domain.Neuron;
import com.sanathupadhya.mindpalace.repository.NeuronRepository;
import com.sanathupadhya.mindpalace.repository.SynapseRepository;
import com.sanathupadhya.mindpalace.service.EnrichmentService.BatchEnrichmentResult;
import com.sanathupadhya.mindpalace.service.EnrichmentService.NeuronEnrichmentResult;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.RestClient;

@SpringBootTest
@Transactional
class EnrichmentServiceHybridAndPrecomputedTest extends AbstractPostgresIntegrationTest {

    @Autowired
    private NeuronRepository neuronRepository;

    @Autowired
    private SynapseRepository synapseRepository;

    private final AiProviderConfig providerConfig = new AiProviderConfig();
    private final ObjectMapper objectMapper = new ObjectMapper();

    @Test
    void precomputedModePerformsZeroHttpCallsAndLeavesNeuronsUnchanged() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();

        AiProperties props = new AiProperties("precomputed", "", "", null, null);
        RestClient client = builder.build();
        EnrichmentService service = new EnrichmentService(
                neuronRepository,
                synapseRepository,
                providerConfig.embeddingProvider(props, client, objectMapper),
                providerConfig.threaderProvider(props, client, objectMapper),
                props
        );

        Neuron pending = neuronRepository.insert(new Neuron(
                "manual-topic", "Manual Topic", "Manual Topic Notes",
                "Notes captured while in precomputed mode.",
                BrainLobe.FRONTAL, 200, 200, List.of("notes"),
                "note", null, false, EnrichmentStatus.PENDING
        ));

        NeuronEnrichmentResult single = service.enrichNeuron(pending.id());
        assertThat(single.embeddingUpdated()).isFalse();
        assertThat(single.createdSynapses()).isEmpty();

        BatchEnrichmentResult batch = service.enrichPendingNeurons(null);
        assertThat(batch.embeddingProvider()).isEqualTo("precomputed");
        assertThat(batch.threaderProvider()).isEqualTo("precomputed");
        assertThat(batch.totalPending()).isEqualTo(1);
        assertThat(batch.enrichedCount()).isZero();

        server.verify();
    }

    @Test
    void hybridOllamaEmbeddingPlusApiThreaderEmbedsLocallyAndThreadsViaExternalApi() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();

        String apiSecret = "AIza-HYBRID-SECRET-321";
        AiProperties hybridProps = new AiProperties(
                "precomputed",
                "ollama",
                "api",
                new OllamaSettings("http://mac-studio.local:11434", "nomic-embed-text", "qwen2.5:7b"),
                new ApiSettings("https://generativelanguage.googleapis.com", apiSecret, "gemini-2.5-flash")
        );
        RestClient client = builder.build();
        EnrichmentService service = new EnrichmentService(
                neuronRepository,
                synapseRepository,
                providerConfig.embeddingProvider(hybridProps, client, objectMapper),
                providerConfig.threaderProvider(hybridProps, client, objectMapper),
                hybridProps
        );

        // Hybrid mode involves batch Ollama, so auto-enrich on capture is disabled
        assertThat(service.isAutoEnrichOnCaptureEnabled()).isFalse();

        neuronRepository.insert(new Neuron(
                "bloom-filter", "Bloom Filters", "Probabilistic Set Membership",
                "Bit-array hashes trade tiny false-positive rates for massive memory savings.",
                BrainLobe.PARIETAL, 455, 195, List.of("probabilistic", "hashing"),
                "concept", null, true, EnrichmentStatus.PENDING
        ));

        String vectorJson = basisVector(0, 0.91, 2, 0.41).stream()
                .map(Object::toString)
                .collect(Collectors.joining(",", "[", "]"));

        server.expect(requestTo("http://mac-studio.local:11434/api/embeddings"))
                .andExpect(method(HttpMethod.POST))
                .andRespond(withSuccess("{\"embedding\":" + vectorJson + "}", MediaType.APPLICATION_JSON));

        String geminiJson = """
                {
                  "candidates": [
                    {
                      "content": {
                        "parts": [
                          {
                            "text": "{\\"synapses\\":[{\\"targetNeuronId\\":\\"ev\\",\\"weight\\":0.82,\\"kind\\":\\"Math\\",\\"explanation\\":\\"Tuning hash k and bit width optimizes expected false-positive cost.\\"}]}"
                          }
                        ]
                      }
                    }
                  ]
                }
                """;
        server.expect(requestTo("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("x-goog-api-key", apiSecret))
                .andRespond(withSuccess(geminiJson, MediaType.APPLICATION_JSON));

        BatchEnrichmentResult batch = service.enrichPendingNeurons(10);
        assertThat(batch.embeddingProvider()).isEqualTo("ollama");
        assertThat(batch.threaderProvider()).isEqualTo("api");
        assertThat(batch.enrichedCount()).isEqualTo(1);
        assertThat(batch.synapsesCreated()).isEqualTo(1);
        assertThat(neuronRepository.findById("bloom-filter"))
                .isPresent()
                .get()
                .extracting(Neuron::enrichmentStatus)
                .isEqualTo(EnrichmentStatus.READY);
        assertThat(neuronRepository.findEmbedding("bloom-filter")).isPresent();
        assertThat(synapseRepository.existsBetween("bloom-filter", "ev")).isTrue();

        server.verify();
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
