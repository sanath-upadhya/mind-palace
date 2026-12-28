package com.sanathupadhya.mindpalace.api;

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
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@TestPropertySource(properties = {
        "mindpalace.ai.provider=ollama",
        "mindpalace.ai.threader-provider=api"
})
class AiProviderModeIntegrationTest extends AbstractPostgresIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    void hybridAiOverridesWorkWithPostgresPersistence() throws Exception {
        mockMvc.perform(get("/api/brain/ai-config"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.embeddingProvider").value("ollama"))
                .andExpect(jsonPath("$.threaderProvider").value("api"));

        // Creating a neuron in non-precomputed mode queues it as PENDING for enrichment
        mockMvc.perform(post("/api/neurons")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "label": "B-Trees",
                                  "title": "B-Trees & LSM Trees",
                                  "summary": "Storage engine trade-offs between write amplification and read latency.",
                                  "lobe": "PARIETAL",
                                  "tags": ["storage", "databases"],
                                  "published": true
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value("b-trees"))
                .andExpect(jsonPath("$.enrichmentStatus").value("PENDING"));

        // Editing semantic content on a READY neuron marks it PENDING for re-enrichment
        mockMvc.perform(patch("/api/neurons/poker")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "summary": "Updated Hold'em strategy notes including ICM and range advantage."
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.enrichmentStatus").value("PENDING"));

        // Invoking enrichment when threaderProvider=api has no AI_API_KEY fails cleanly with a clear error
        mockMvc.perform(post("/api/enrichment/run"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("AI_API_KEY is missing")));

        mockMvc.perform(post("/api/enrichment/b-trees"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("AI_API_KEY is missing")));
    }
}
