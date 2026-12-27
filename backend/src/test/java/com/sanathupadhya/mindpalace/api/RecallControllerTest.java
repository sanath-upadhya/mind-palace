package com.sanathupadhya.mindpalace.api;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sanathupadhya.mindpalace.AbstractPostgresIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class RecallControllerTest extends AbstractPostgresIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void nextChallengeReturnsDuePromptWithoutAnswerAndSupportsExclude() throws Exception {
        mockMvc.perform(get("/api/recall/next"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.promptId").value("recall-1"))
                .andExpect(jsonPath("$.prompt").isNotEmpty())
                .andExpect(jsonPath("$.hint").isNotEmpty())
                .andExpect(jsonPath("$.answerNeuronId").doesNotExist())
                .andExpect(jsonPath("$.streak").value(0))
                .andExpect(jsonPath("$.masteryScore").value(0.0))
                .andExpect(jsonPath("$.stats.totalPrompts").value(4))
                .andExpect(jsonPath("$.stats.duePrompts").value(4))
                .andExpect(jsonPath("$.stats.currentGlobalStreak").value(0));

        mockMvc.perform(get("/api/recall/next").param("excludePromptId", "recall-1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.promptId", not("recall-1")));
    }

    @Test
    void answerProgressionTracksStreakMasteryCascadeAndResetsOnMiss() throws Exception {
        // 1. Correct answer on recall-1 (answer is raft)
        mockMvc.perform(post("/api/recall/answer")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "promptId": "recall-1",
                                  "neuronId": "raft"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.promptId").value("recall-1"))
                .andExpect(jsonPath("$.correct").value(true))
                .andExpect(jsonPath("$.expectedNeuronId").value("raft"))
                .andExpect(jsonPath("$.streak").value(1))
                .andExpect(jsonPath("$.bestStreak").value(1))
                .andExpect(jsonPath("$.attempts").value(1))
                .andExpect(jsonPath("$.correctCount").value(1))
                .andExpect(jsonPath("$.masteryScore").value(0.25))
                .andExpect(jsonPath("$.lastReviewedAt").isNotEmpty())
                .andExpect(jsonPath("$.nextReviewAt").isNotEmpty())
                .andExpect(jsonPath("$.cascade.origin.id").value("raft"))
                .andExpect(jsonPath("$.cascade.hop1").isArray())
                .andExpect(jsonPath("$.stats.currentGlobalStreak").value(1))
                .andExpect(jsonPath("$.stats.duePrompts").value(3));

        // 2. Next prompt should now prioritize an unreviewed due prompt (not recall-1)
        mockMvc.perform(get("/api/recall/next"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.promptId").value("recall-2"));

        // 3. Wrong guess on recall-1 resets streak, halves mastery, hides expectedNeuronId, returns hint
        mockMvc.perform(post("/api/recall/answer")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "promptId": "recall-1",
                                  "neuronId": "poker"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.correct").value(false))
                .andExpect(jsonPath("$.expectedNeuronId", nullValue()))
                .andExpect(jsonPath("$.cascade", nullValue()))
                .andExpect(jsonPath("$.feedback", containsString("Parietal")))
                .andExpect(jsonPath("$.streak").value(0))
                .andExpect(jsonPath("$.bestStreak").value(1))
                .andExpect(jsonPath("$.attempts").value(2))
                .andExpect(jsonPath("$.correctCount").value(1))
                .andExpect(jsonPath("$.masteryScore").value(0.13))
                .andExpect(jsonPath("$.stats.currentGlobalStreak").value(0))
                .andExpect(jsonPath("$.stats.duePrompts").value(4));
    }

    @Test
    void threeConsecutiveCorrectAnswersReachMasteredStatus() throws Exception {
        String body = """
                {
                  "promptId": "recall-2",
                  "neuronId": "ptp"
                }
                """;
        for (int i = 0; i < 2; i++) {
            mockMvc.perform(post("/api/recall/answer")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(body))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.correct").value(true));
        }

        mockMvc.perform(post("/api/recall/answer")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.streak").value(3))
                .andExpect(jsonPath("$.bestStreak").value(3))
                .andExpect(jsonPath("$.masteryScore").value(0.9))
                .andExpect(jsonPath("$.stats.masteredPrompts").value(1))
                .andExpect(jsonPath("$.stats.currentGlobalStreak").value(3))
                .andExpect(jsonPath("$.stats.totalAttempts").value(3))
                .andExpect(jsonPath("$.stats.totalCorrect").value(3));

        mockMvc.perform(get("/api/recall/stats"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.masteredPrompts").value(1))
                .andExpect(jsonPath("$.currentGlobalStreak").value(3));
    }

    @Test
    void submitAnswerReturns404ForMissingPromptOrMissingNeuron() throws Exception {
        mockMvc.perform(post("/api/recall/answer")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "promptId": "recall-missing",
                                  "neuronId": "raft"
                                }
                                """))
                .andExpect(status().isNotFound());

        mockMvc.perform(post("/api/recall/answer")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "promptId": "recall-1",
                                  "neuronId": "nonexistent-neuron"
                                }
                                """))
                .andExpect(status().isNotFound());
    }

    @Test
    void createListAndDeleteCustomRecallPrompt() throws Exception {
        MvcResult createResult = mockMvc.perform(post("/api/recall/prompts")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "prompt": "Which Cerebellum protocol rotates keys for forward secrecy?",
                                  "answerNeuronId": "ratchet",
                                  "hint": "Signal messaging cryptography."
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.answerNeuronId").value("ratchet"))
                .andReturn();

        JsonNode created = objectMapper.readTree(createResult.getResponse().getContentAsString());
        String promptId = created.get("id").asText();

        mockMvc.perform(get("/api/recall/prompts"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(5));

        mockMvc.perform(delete("/api/recall/prompts/" + promptId))
                .andExpect(status().isNoContent());

        mockMvc.perform(delete("/api/recall/prompts/" + promptId))
                .andExpect(status().isNotFound());
    }
}
