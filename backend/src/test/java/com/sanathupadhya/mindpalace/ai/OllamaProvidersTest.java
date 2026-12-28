package com.sanathupadhya.mindpalace.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.jsonPath;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withResourceNotFound;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withServerError;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sanathupadhya.mindpalace.ai.AiProperties.OllamaSettings;
import com.sanathupadhya.mindpalace.ai.ThreaderProvider.ProposedSynapse;
import com.sanathupadhya.mindpalace.domain.BrainLobe;
import com.sanathupadhya.mindpalace.domain.EnrichmentStatus;
import com.sanathupadhya.mindpalace.domain.Neuron;
import java.util.List;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class OllamaProvidersTest {

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Test
    void ollamaEmbeddingProviderCallsEmbeddingsEndpointWithDefaultNomicModel() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();

        OllamaSettings settings = new OllamaSettings("http://mac-ollama.local:11434/", null, null);
        OllamaEmbeddingProvider provider = new OllamaEmbeddingProvider(settings, builder.build(), objectMapper);

        server.expect(requestTo("http://mac-ollama.local:11434/api/embeddings"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(jsonPath("$.model").value("nomic-embed-text"))
                .andExpect(jsonPath("$.prompt").value("Bayesian updating in poker"))
                .andRespond(withSuccess(
                        "{\"embedding\":[0.25,-0.5,0.75]}",
                        MediaType.APPLICATION_JSON
                ));

        List<Double> vector = provider.embed("Bayesian updating in poker");
        assertThat(provider.mode()).isEqualTo(AiMode.OLLAMA);
        assertThat(vector).containsExactly(0.25, -0.5, 0.75);
        server.verify();
    }

    @Test
    void ollamaEmbeddingProviderFallsBackToModernEmbedEndpointOn404() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();

        OllamaSettings settings = new OllamaSettings("http://localhost:11434", "nomic-embed-text", "qwen2.5:7b");
        OllamaEmbeddingProvider provider = new OllamaEmbeddingProvider(settings, builder.build(), objectMapper);

        server.expect(requestTo("http://localhost:11434/api/embeddings"))
                .andExpect(method(HttpMethod.POST))
                .andRespond(withResourceNotFound());

        server.expect(requestTo("http://localhost:11434/api/embed"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(jsonPath("$.model").value("nomic-embed-text"))
                .andExpect(jsonPath("$.input").value("Precision Time Protocol"))
                .andRespond(withSuccess(
                        "{\"embeddings\":[[0.11,0.22,0.33]]}",
                        MediaType.APPLICATION_JSON
                ));

        List<Double> vector = provider.embed("Precision Time Protocol");
        assertThat(vector).containsExactly(0.11, 0.22, 0.33);
        server.verify();
    }

    @Test
    void ollamaEmbeddingProviderWrapsServerErrorsInAiProviderException() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();

        OllamaSettings settings = new OllamaSettings("http://localhost:11434", "nomic-embed-text", "qwen2.5:7b");
        OllamaEmbeddingProvider provider = new OllamaEmbeddingProvider(settings, builder.build(), objectMapper);

        server.expect(requestTo("http://localhost:11434/api/embeddings"))
                .andRespond(withServerError());

        assertThatThrownBy(() -> provider.embed("Raft consensus"))
                .isInstanceOf(AiProviderException.class)
                .hasMessageContaining("Ollama embedding request failed");
        server.verify();
    }

    @Test
    void ollamaThreaderProviderCallsChatEndpointAndParsesStructuredJsonProposals() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();

        OllamaSettings settings = new OllamaSettings("http://localhost:11434", "nomic-embed-text", "qwen2.5:14b");
        OllamaThreaderProvider provider = new OllamaThreaderProvider(settings, builder.build(), objectMapper);

        Neuron source = new Neuron(
                "poker", "Poker", "Texas Hold'em Poker",
                "Decision-making under hidden information and pot odds.",
                BrainLobe.FRONTAL, 195, 215, List.of("poker", "odds"),
                "game", null, true, EnrichmentStatus.PENDING
        );
        Neuron crossDomainCandidate = new Neuron(
                "raft", "Raft Consensus", "Raft / Quorum Consensus",
                "Randomized election timeouts break split-vote stalls.",
                BrainLobe.PARIETAL, 420, 120, List.of("raft", "consensus"),
                "paper", null, true, EnrichmentStatus.READY
        );

        String ollamaChatResponse = """
                {
                  "model": "qwen2.5:14b",
                  "done": true,
                  "message": {
                    "role": "assistant",
                    "content": "```json\\n{\\"synapses\\":[{\\"targetNeuronId\\":\\"raft\\",\\"weight\\":0.83,\\"kind\\":\\"Analogy\\",\\"explanation\\":\\"Escalating blinds and randomized Raft timeouts both break liveness stalls.\\"}]}\\n```"
                  }
                }
                """;

        server.expect(requestTo("http://localhost:11434/api/chat"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(jsonPath("$.model").value("qwen2.5:14b"))
                .andExpect(jsonPath("$.stream").value(false))
                .andExpect(jsonPath("$.format").value("json"))
                .andExpect(content().string(Matchers.containsString("[CROSS-LOBE]")))
                .andRespond(withSuccess(ollamaChatResponse, MediaType.APPLICATION_JSON));

        List<ProposedSynapse> proposals = provider.suggestSynapses(source, List.of(crossDomainCandidate));
        assertThat(provider.mode()).isEqualTo(AiMode.OLLAMA);
        assertThat(proposals).containsExactly(new ProposedSynapse(
                "raft",
                0.83,
                "Analogy",
                "Escalating blinds and randomized Raft timeouts both break liveness stalls."
        ));

        // Empty candidate list skips HTTP request completely
        assertThat(provider.suggestSynapses(source, List.of())).isEmpty();
        server.verify();
    }
}
