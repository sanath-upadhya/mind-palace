package com.sanathupadhya.mindpalace.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sanathupadhya.mindpalace.AbstractPostgresIntegrationTest;
import com.sanathupadhya.mindpalace.auth.OwnerAuthFilter;
import com.sanathupadhya.mindpalace.observability.LogCapture;
import com.sanathupadhya.mindpalace.observability.LogEvents;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest(properties = {
        "mindpalace.auth.enabled=true",
        "mindpalace.auth.owner-token=test-owner-token-2026"
})
@AutoConfigureMockMvc
@Transactional
class OwnerAuthIntegrationTest extends AbstractPostgresIntegrationTest {

    private static final String OWNER_BEARER = "Bearer test-owner-token-2026";
    private static final String WRONG_BEARER = "Bearer wrong-token";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void publicVisitorsReceivePublishedOnlyFilteringAutomaticallyAcrossReadEndpoints() throws Exception {
        // 1. /api/health reports authEnabled=true, authenticated=false, publishedOnly=true when unauthenticated
        mockMvc.perform(get("/api/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"))
                .andExpect(jsonPath("$.authEnabled").value(true))
                .andExpect(jsonPath("$.authenticated").value(false))
                .andExpect(jsonPath("$.publishedOnly").value(true));

        // Wrong token on /api/health still keeps public health 200 UP in read-only mode
        mockMvc.perform(get("/api/health").header(HttpHeaders.AUTHORIZATION, WRONG_BEARER))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"))
                .andExpect(jsonPath("$.authenticated").value(false))
                .andExpect(jsonPath("$.publishedOnly").value(true));

        // 2. /api/brain forces publishedOnly=true even when ?publishedOnly=false is explicitly requested
        mockMvc.perform(get("/api/brain").param("publishedOnly", "false"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.neurons.length()").value(17))
                .andExpect(jsonPath("$.neurons[*].id", not(hasItem("acid"))))
                .andExpect(jsonPath("$.neurons[*].id", not(hasItem("kafka"))))
                .andExpect(jsonPath("$.neurons[*].id", not(hasItem("threebody"))));

        // 3. /api/brain/fire hides unpublished origin topics (threebody) and filters unpublished cascade echoes
        mockMvc.perform(get("/api/brain/fire")
                        .param("topic", "threebody")
                        .param("publishedOnly", "false"))
                .andExpect(status().isNotFound());

        mockMvc.perform(get("/api/brain/fire")
                        .param("topic", "poker")
                        .param("publishedOnly", "false"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.origin.id").value("poker"))
                .andExpect(jsonPath("$.hop1[*].neuron.id", not(hasItem("threebody"))))
                .andExpect(jsonPath("$.hop2[*].neuron.id", not(hasItem("threebody"))));

        // 4. Direct neuron and synapse lookups hide private neurons with 404
        mockMvc.perform(get("/api/neurons").param("publishedOnly", "false"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(17));

        mockMvc.perform(get("/api/neurons/threebody"))
                .andExpect(status().isNotFound());

        mockMvc.perform(get("/api/synapses")
                        .param("neuronId", "threebody")
                        .param("publishedOnly", "false"))
                .andExpect(status().isNotFound());

        // 5. Public Recall Challenge works interactively without mutating persistent owner mastery/streaks
        mockMvc.perform(post("/api/recall/answer")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "promptId": "recall-1",
                                  "neuronId": "raft"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.correct").value(true))
                .andExpect(jsonPath("$.cascade.origin.id").value("raft"));

        mockMvc.perform(get("/api/recall/stats"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalAttempts").value(0))
                .andExpect(jsonPath("$.currentGlobalStreak").value(0));
    }

    @Test
    void allMutatingAndPrivateEndpointsReturn401WhenUnauthenticatedOrInvalidToken() throws Exception {
        mockMvc.perform(get("/api/auth/verify"))
                .andExpect(status().isUnauthorized())
                .andExpect(header().string(HttpHeaders.WWW_AUTHENTICATE, containsString("Bearer")));

        mockMvc.perform(get("/api/auth/verify").header(HttpHeaders.AUTHORIZATION, WRONG_BEARER))
                .andExpect(status().isUnauthorized());

        String neuronJson = """
                {
                  "label": "Zero Knowledge",
                  "summary": "Prove knowledge of a witness without revealing it.",
                  "lobe": "CEREBELLUM",
                  "published": false
                }
                """;

        // POST / PATCH / DELETE /api/neurons
        mockMvc.perform(post("/api/neurons")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(neuronJson))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.status").value(401));

        mockMvc.perform(post("/api/neurons")
                        .header(HttpHeaders.AUTHORIZATION, WRONG_BEARER)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(neuronJson))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(patch("/api/neurons/poker")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"published\": false}"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(delete("/api/neurons/poker"))
                .andExpect(status().isUnauthorized());

        // POST / DELETE /api/synapses
        mockMvc.perform(post("/api/synapses")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "sourceId": "poker",
                                  "targetId": "caddy",
                                  "weight": 0.7,
                                  "kind": "Infra",
                                  "explanation": "Reverse proxy link."
                                }
                                """))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(delete("/api/synapses")
                        .param("sourceId", "poker")
                        .param("targetId", "ev"))
                .andExpect(status().isUnauthorized());

        // POST /api/enrichment/**
        mockMvc.perform(post("/api/enrichment/run"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/api/enrichment/poker")
                        .header(HttpHeaders.AUTHORIZATION, WRONG_BEARER))
                .andExpect(status().isUnauthorized());

        // POST / DELETE /api/recall/prompts
        mockMvc.perform(post("/api/recall/prompts")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "prompt": "Clue",
                                  "answerNeuronId": "poker",
                                  "hint": "Hint"
                                }
                                """))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(delete("/api/recall/prompts/recall-1"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void validOwnerBearerTokenUnlocksPrivateReadsAndAllMutatingEndpoints() throws Exception {
        mockMvc.perform(get("/api/auth/verify")
                        .header(HttpHeaders.AUTHORIZATION, OWNER_BEARER))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.authEnabled").value(true))
                .andExpect(jsonPath("$.authenticated").value(true));

        mockMvc.perform(get("/api/health")
                        .header(HttpHeaders.AUTHORIZATION, OWNER_BEARER))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"))
                .andExpect(jsonPath("$.authEnabled").value(true))
                .andExpect(jsonPath("$.authenticated").value(true))
                .andExpect(jsonPath("$.publishedOnly").value(false));

        // Full graph including unpublished neurons (20 neurons, 28 synapses)
        mockMvc.perform(get("/api/brain")
                        .header(HttpHeaders.AUTHORIZATION, OWNER_BEARER))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.neurons.length()").value(20))
                .andExpect(jsonPath("$.synapses.length()").value(28))
                .andExpect(jsonPath("$.neurons[*].id", hasItem("threebody")));

        mockMvc.perform(get("/api/brain/fire")
                        .param("topic", "threebody")
                        .header(HttpHeaders.AUTHORIZATION, OWNER_BEARER))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.origin.id").value("threebody"));

        // Create neuron (201) -> Patch neuron (200) -> Create synapse (201) -> Delete synapse (204)
        mockMvc.perform(post("/api/neurons")
                        .header(HttpHeaders.AUTHORIZATION, OWNER_BEARER)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "label": "Zero Knowledge",
                                  "title": "Zero-Knowledge Proofs",
                                  "summary": "Prove statement validity without leaking secret witness.",
                                  "lobe": "CEREBELLUM",
                                  "tags": ["crypto", "zkp"],
                                  "sourceType": "concept",
                                  "published": false
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value("zero-knowledge"))
                .andExpect(jsonPath("$.published").value(false));

        mockMvc.perform(patch("/api/neurons/zero-knowledge")
                        .header(HttpHeaders.AUTHORIZATION, OWNER_BEARER)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"published\": true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.published").value(true));

        mockMvc.perform(post("/api/synapses")
                        .header(HttpHeaders.AUTHORIZATION, OWNER_BEARER)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "sourceId": "zero-knowledge",
                                  "targetId": "ratchet",
                                  "weight": 0.87,
                                  "kind": "Security",
                                  "explanation": "Cryptographic privacy guarantees across untrusted channels."
                                }
                                """))
                .andExpect(status().isCreated());

        mockMvc.perform(delete("/api/synapses")
                        .header(HttpHeaders.AUTHORIZATION, OWNER_BEARER)
                        .param("sourceId", "zero-knowledge")
                        .param("targetId", "ratchet"))
                .andExpect(status().isNoContent());

        // Enrichment endpoints (in default precomputed test mode, /run returns 200 with 0 pending)
        mockMvc.perform(post("/api/enrichment/run")
                        .header(HttpHeaders.AUTHORIZATION, OWNER_BEARER))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalPending").value(0));

        // Create and delete recall prompt (201 / 204)
        MvcResult promptRes = mockMvc.perform(post("/api/recall/prompts")
                        .header(HttpHeaders.AUTHORIZATION, OWNER_BEARER)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "prompt": "Which cryptographic neuron proves knowledge without revealing the secret?",
                                  "answerNeuronId": "zero-knowledge",
                                  "hint": "Check the Cerebellum."
                                }
                                """))
                .andExpect(status().isCreated())
                .andReturn();

        JsonNode createdPrompt = objectMapper.readTree(promptRes.getResponse().getContentAsString());
        String promptId = createdPrompt.get("id").asText();

        mockMvc.perform(delete("/api/recall/prompts/" + promptId)
                        .header(HttpHeaders.AUTHORIZATION, OWNER_BEARER))
                .andExpect(status().isNoContent());

        mockMvc.perform(delete("/api/neurons/zero-knowledge")
                        .header(HttpHeaders.AUTHORIZATION, OWNER_BEARER))
                .andExpect(status().isNoContent());
    }

    @Test
    void logsBadAndMissingTokensWithoutEverLoggingTheTokenItself() throws Exception {
        try (LogCapture logs = new LogCapture(OwnerAuthFilter.class)) {
            mockMvc.perform(get("/api/health").header(HttpHeaders.AUTHORIZATION, WRONG_BEARER))
                    .andExpect(status().isOk());
            assertThat(LogCapture.fields(logs.single(LogEvents.AUTH_TOKEN_INVALID)))
                    .containsEntry("blocked", "false");

            mockMvc.perform(delete("/api/neurons/poker")).andExpect(status().isUnauthorized());
            assertThat(logs.withEvent(LogEvents.AUTH_TOKEN_MISSING)).hasSize(1);

            mockMvc.perform(get("/api/brain")).andExpect(status().isOk());
            mockMvc.perform(get("/api/brain").header(HttpHeaders.AUTHORIZATION, OWNER_BEARER))
                    .andExpect(status().isOk());
            assertThat(logs.withEvent(LogEvents.AUTH_TOKEN_INVALID)).hasSize(1);
            assertThat(logs.allText()).doesNotContain("wrong-token");
        }
    }

    @Test
    void acceptsBrowserErrorReportsFromVisitorsButRejectsOversizedOnes() throws Exception {
        try (LogCapture logs = new LogCapture(ClientErrorController.class)) {
            mockMvc.perform(post("/api/client-errors")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"kind\":\"RENDER_CRASH\",\"message\":\"boom\"}"))
                    .andExpect(status().isNoContent());
            mockMvc.perform(post("/api/client-errors")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"kind\":\"RENDER_CRASH\",\"message\":\"" + "x".repeat(301) + "\"}"))
                    .andExpect(status().isBadRequest());

            assertThat(LogCapture.fields(logs.single(LogEvents.CLIENT_ERROR)))
                    .containsEntry("kind", "RENDER_CRASH")
                    .containsEntry("clientMessage", "boom");
        }
    }
}
