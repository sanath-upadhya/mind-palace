package com.sanathupadhya.mindpalace.api;

import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.sanathupadhya.mindpalace.AbstractPostgresIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class BrainControllerTest extends AbstractPostgresIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    void healthReturnsUp() throws Exception {
        mockMvc.perform(get("/api/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"));
    }

    @Test
    void aiConfigExposesModesWithoutSecrets() throws Exception {
        mockMvc.perform(get("/api/brain/ai-config"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.embeddingProvider").value("precomputed"))
                .andExpect(jsonPath("$.threaderProvider").value("precomputed"));
    }

    @Test
    void brainSnapshotReturnsSeededGraph() throws Exception {
        mockMvc.perform(get("/api/brain"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.neurons.length()").value(20))
                .andExpect(jsonPath("$.synapses.length()").value(28));
    }

    @Test
    void brainSnapshotPublishedOnlyFiltersUnpublishedNeuronsAndEdges() throws Exception {
        // Seed data has 3 unpublished neurons: acid, kafka, threebody -> 17 published neurons
        mockMvc.perform(get("/api/brain").param("publishedOnly", "true"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.neurons.length()").value(17))
                .andExpect(jsonPath("$.neurons[*].id", not(hasItem("acid"))))
                .andExpect(jsonPath("$.neurons[*].id", not(hasItem("kafka"))))
                .andExpect(jsonPath("$.neurons[*].id", not(hasItem("threebody"))));
    }

    @Test
    void fireTopicPokerReturnsCascade() throws Exception {
        mockMvc.perform(get("/api/brain/fire").param("topic", "poker"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.origin.id").value("poker"))
                .andExpect(jsonPath("$.hop1[0].neuron.id").value("ev"))
                .andExpect(jsonPath("$.hop2").isArray());
    }

    @Test
    void fireUnknownTopicReturns404() throws Exception {
        mockMvc.perform(get("/api/brain/fire").param("topic", "nonexistent-xyz"))
                .andExpect(status().isNotFound());
    }

    @Test
    void shortestPathReturnsDirectMultiHopAndTrivialBridges() throws Exception {
        // Direct link: poker -> ev
        mockMvc.perform(get("/api/brain/path").param("from", "poker").param("to", "ev"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.connected").value(true))
                .andExpect(jsonPath("$.totalHops").value(1))
                .andExpect(jsonPath("$.neurons[0].id").value("poker"))
                .andExpect(jsonPath("$.neurons[1].id").value("ev"))
                .andExpect(jsonPath("$.edges.length()").value(1))
                .andExpect(jsonPath("$.cumulativeStrength").value(0.96));

        // Multi-hop bridge: poker -> memento
        mockMvc.perform(get("/api/brain/path").param("from", "poker").param("to", "memento"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.connected").value(true))
                .andExpect(jsonPath("$.neurons[0].id").value("poker"))
                .andExpect(jsonPath("$.neurons[?(@.id=='memento')]").isNotEmpty())
                .andExpect(jsonPath("$.edges").isArray());

        // Same-node trivial path
        mockMvc.perform(get("/api/brain/path").param("from", "poker").param("to", "poker"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.connected").value(true))
                .andExpect(jsonPath("$.totalHops").value(0))
                .andExpect(jsonPath("$.cumulativeStrength").value(1.0))
                .andExpect(jsonPath("$.neurons.length()").value(1))
                .andExpect(jsonPath("$.edges.length()").value(0));

        // Unknown endpoint returns 404
        mockMvc.perform(get("/api/brain/path").param("from", "poker").param("to", "nonexistent-xyz"))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/brain/path").param("from", "nonexistent-xyz").param("to", "poker"))
                .andExpect(status().isNotFound());
    }

    @Test
    void shortestPathReturnsDisconnectedForIsolatedNeuronAndRespectsPublishedOnly() throws Exception {
        String islandBody = """
                {
                  "label": "Island Node",
                  "title": "Isolated Island",
                  "summary": "No synapses connect this node to the rest of the graph.",
                  "lobe": "CEREBELLUM",
                  "tags": ["island"],
                  "sourceType": "note",
                  "published": true
                }
                """;
        mockMvc.perform(post("/api/neurons")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(islandBody))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value("island-node"));

        mockMvc.perform(get("/api/brain/path").param("from", "poker").param("to", "island-node"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.connected").value(false))
                .andExpect(jsonPath("$.totalHops").value(0))
                .andExpect(jsonPath("$.cumulativeStrength").value(0.0))
                .andExpect(jsonPath("$.neurons.length()").value(0))
                .andExpect(jsonPath("$.edges.length()").value(0));

        // Unpublished neuron (acid) is reachable when publishedOnly=false, hidden (404) when publishedOnly=true
        mockMvc.perform(get("/api/brain/path")
                        .param("from", "poker")
                        .param("to", "acid")
                        .param("publishedOnly", "false"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.from.id").value("poker"))
                .andExpect(jsonPath("$.to.id").value("acid"));

        mockMvc.perform(get("/api/brain/path")
                        .param("from", "poker")
                        .param("to", "acid")
                        .param("publishedOnly", "true"))
                .andExpect(status().isNotFound());
    }

    @Test
    void listAndGetNeuronsSupportFilteringAnd404() throws Exception {
        mockMvc.perform(get("/api/neurons").param("lobe", "FRONTAL"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(5));

        mockMvc.perform(get("/api/neurons/poker"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value("poker"))
                .andExpect(jsonPath("$.lobe").value("FRONTAL"));

        mockMvc.perform(get("/api/neurons/does-not-exist"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404));
    }

    @Test
    void createPatchAndDeleteNeuronFullLifecycle() throws Exception {
        String createBody = """
                {
                  "label": "Tail at Scale",
                  "title": "The Tail at Scale (Jeff Dean)",
                  "summary": "Hedged requests and micro-partitioning tame p99 latency spikes.",
                  "lobe": "PARIETAL",
                  "tags": ["latency", "p99", "systems"],
                  "sourceType": "paper",
                  "published": false
                }
                """;

        mockMvc.perform(post("/api/neurons")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createBody))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value("tail-at-scale"))
                .andExpect(jsonPath("$.lobe").value("PARIETAL"))
                .andExpect(jsonPath("$.published").value(false))
                .andExpect(jsonPath("$.enrichmentStatus").value("MANUAL"));

        String patchBody = """
                {
                  "summary": "Hedged requests, tied requests, and canarying tame tail latency.",
                  "published": true,
                  "x": 465.5,
                  "y": 182.0,
                  "tags": ["latency", "p99", "hedging"]
                }
                """;

        mockMvc.perform(patch("/api/neurons/tail-at-scale")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(patchBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value("tail-at-scale"))
                .andExpect(jsonPath("$.label").value("Tail at Scale"))
                .andExpect(jsonPath("$.published").value(true))
                .andExpect(jsonPath("$.x").value(465.5))
                .andExpect(jsonPath("$.y").value(182.0))
                .andExpect(jsonPath("$.tags[2]").value("hedging"));

        // Wire a manual synapse to the new neuron, then verify DELETE cascades cleanly
        String synapseBody = """
                {
                  "sourceId": "tail-at-scale",
                  "targetId": "raft",
                  "weight": 0.88,
                  "kind": "Systems",
                  "explanation": "Both tame distributed tail behavior under partial failures."
                }
                """;

        mockMvc.perform(post("/api/synapses")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(synapseBody))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.sourceId").value("tail-at-scale"))
                .andExpect(jsonPath("$.targetId").value("raft"));

        mockMvc.perform(delete("/api/neurons/tail-at-scale"))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/neurons/tail-at-scale"))
                .andExpect(status().isNotFound());

        mockMvc.perform(delete("/api/neurons/tail-at-scale"))
                .andExpect(status().isNotFound());

        // Cascaded synapse should no longer appear on raft
        mockMvc.perform(get("/api/synapses").param("neuronId", "raft"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].sourceId", not(hasItem("tail-at-scale"))));
    }

    @Test
    void patchNeuronRejectsBlankLabelAndMissingNeuron() throws Exception {
        mockMvc.perform(patch("/api/neurons/poker")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"label\": \"   \"}"))
                .andExpect(status().isBadRequest());

        mockMvc.perform(patch("/api/neurons/unknown-id")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"published\": true}"))
                .andExpect(status().isNotFound());
    }

    @Test
    void manualSynapseWiringValidatesEndpointsDuplicatesAndDeletesUndirected() throws Exception {
        // poker and caddy are not directly wired in SeedBrainData
        String body = """
                {
                  "sourceId": "poker",
                  "targetId": "caddy",
                  "weight": 0.65,
                  "kind": "Hosting",
                  "explanation": "Poker server sits behind Caddy reverse proxy on the VPS."
                }
                """;

        mockMvc.perform(post("/api/synapses")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.sourceId").value("poker"))
                .andExpect(jsonPath("$.targetId").value("caddy"))
                .andExpect(jsonPath("$.weight").value(0.65));

        // Duplicate in reversed direction must be rejected with 409 Conflict
        String reversedBody = """
                {
                  "sourceId": "caddy",
                  "targetId": "poker",
                  "weight": 0.70,
                  "kind": "Hosting",
                  "explanation": "Duplicate undirected link."
                }
                """;

        mockMvc.perform(post("/api/synapses")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(reversedBody))
                .andExpect(status().isConflict());

        // Self-loop rejected with 400 Bad Request
        String selfLoop = """
                {
                  "sourceId": "poker",
                  "targetId": "poker",
                  "weight": 0.5,
                  "kind": "Self",
                  "explanation": "Invalid self loop."
                }
                """;

        mockMvc.perform(post("/api/synapses")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(selfLoop))
                .andExpect(status().isBadRequest());

        // Unknown neuron rejected with 404 Not Found
        String missingTarget = """
                {
                  "sourceId": "poker",
                  "targetId": "ghost-node",
                  "weight": 0.5,
                  "kind": "Ghost",
                  "explanation": "Missing target."
                }
                """;

        mockMvc.perform(post("/api/synapses")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(missingTarget))
                .andExpect(status().isNotFound());

        // Delete using reversed endpoints works (undirected)
        mockMvc.perform(delete("/api/synapses")
                        .param("sourceId", "caddy")
                        .param("targetId", "poker"))
                .andExpect(status().isNoContent());

        mockMvc.perform(delete("/api/synapses")
                        .param("sourceId", "poker")
                        .param("targetId", "caddy"))
                .andExpect(status().isNotFound());
    }
}
