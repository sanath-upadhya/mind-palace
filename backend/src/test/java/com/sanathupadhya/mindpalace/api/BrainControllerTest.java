package com.sanathupadhya.mindpalace.api;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
class BrainControllerTest {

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
    @DirtiesContext
    void createNeuronAddsManualNodeInPrecomputedMode() throws Exception {
        String body = """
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
                        .content(body))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value("tail-at-scale"))
                .andExpect(jsonPath("$.lobe").value("PARIETAL"))
                .andExpect(jsonPath("$.enrichmentStatus").value("MANUAL"));
    }
}
