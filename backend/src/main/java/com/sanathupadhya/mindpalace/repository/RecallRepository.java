package com.sanathupadhya.mindpalace.repository;

import com.sanathupadhya.mindpalace.domain.RecallPrompt;
import com.sanathupadhya.mindpalace.domain.RecallStats;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * PostgreSQL repository for Active Recall prompts, review scheduling, and attempt history.
 */
@Repository
public class RecallRepository {

    private static final String BASE_SELECT = """
            SELECT rp.id, rp.prompt, rp.answer_neuron_id, rp.hint,
                   rp.streak, rp.best_streak, rp.attempts, rp.correct_count,
                   rp.mastery_score, rp.last_reviewed_at, rp.next_review_at
            FROM recall_prompts rp
            """;

    private final JdbcClient jdbcClient;

    public RecallRepository(JdbcClient jdbcClient) {
        this.jdbcClient = jdbcClient;
    }

    public List<RecallPrompt> findAll(boolean publishedOnly) {
        if (!publishedOnly) {
            return jdbcClient.sql(BASE_SELECT + " ORDER BY rp.created_at ASC, rp.id ASC")
                    .query(RecallRepository::mapRow)
                    .list();
        }
        return jdbcClient.sql(BASE_SELECT + """
                JOIN neurons n ON n.id = rp.answer_neuron_id
                WHERE n.published = TRUE
                ORDER BY rp.created_at ASC, rp.id ASC
                """)
                .query(RecallRepository::mapRow)
                .list();
    }

    public Optional<RecallPrompt> findById(String id) {
        return jdbcClient.sql(BASE_SELECT + " WHERE rp.id = :id")
                .param("id", id)
                .query(RecallRepository::mapRow)
                .optional();
    }

    public boolean existsById(String id) {
        Boolean exists = jdbcClient.sql("SELECT EXISTS(SELECT 1 FROM recall_prompts WHERE id = :id)")
                .param("id", id)
                .query(Boolean.class)
                .single();
        return Boolean.TRUE.equals(exists);
    }

    public long count() {
        Long total = jdbcClient.sql("SELECT COUNT(*) FROM recall_prompts")
                .query(Long.class)
                .single();
        return total == null ? 0L : total;
    }

    /**
     * Picks the highest-priority recall prompt:
     * 1) Avoids repeating {@code excludePromptId} when another prompt is available.
     * 2) Prefers prompts due for review ({@code next_review_at IS NULL OR next_review_at <= now}).
     * 3) Orders by lowest mastery score, earliest due time, oldest review, then ID.
     */
    public Optional<RecallPrompt> findNextPrompt(boolean publishedOnly, String excludePromptId, Instant now) {
        String exclude = (excludePromptId == null || excludePromptId.isBlank()) ? "" : excludePromptId;
        String joinClause = publishedOnly
                ? "JOIN neurons n ON n.id = rp.answer_neuron_id WHERE n.published = TRUE "
                : "";
        String sql = BASE_SELECT + joinClause + """
                ORDER BY
                    CASE WHEN rp.id = :excludeId THEN 1 ELSE 0 END ASC,
                    CASE WHEN rp.next_review_at IS NULL OR rp.next_review_at <= :now THEN 0 ELSE 1 END ASC,
                    rp.mastery_score ASC,
                    rp.next_review_at ASC NULLS FIRST,
                    rp.last_reviewed_at ASC NULLS FIRST,
                    rp.id ASC
                LIMIT 1
                """;
        return jdbcClient.sql(sql)
                .param("excludeId", exclude)
                .param("now", Timestamp.from(now))
                .query(RecallRepository::mapRow)
                .optional();
    }

    public RecallPrompt insert(RecallPrompt prompt) {
        jdbcClient.sql("""
                INSERT INTO recall_prompts (
                    id, prompt, answer_neuron_id, hint,
                    streak, best_streak, attempts, correct_count,
                    mastery_score, last_reviewed_at, next_review_at
                ) VALUES (
                    :id, :prompt, :answerNeuronId, :hint,
                    :streak, :bestStreak, :attempts, :correctCount,
                    :masteryScore, :lastReviewedAt, :nextReviewAt
                )
                """)
                .param("id", prompt.id())
                .param("prompt", prompt.prompt())
                .param("answerNeuronId", prompt.answerNeuronId())
                .param("hint", prompt.hint())
                .param("streak", prompt.streak())
                .param("bestStreak", prompt.bestStreak())
                .param("attempts", prompt.attempts())
                .param("correctCount", prompt.correctCount())
                .param("masteryScore", prompt.masteryScore())
                .param("lastReviewedAt", toTimestamp(prompt.lastReviewedAt()))
                .param("nextReviewAt", toTimestamp(prompt.nextReviewAt()))
                .update();
        return prompt;
    }

    public RecallPrompt updateReviewState(RecallPrompt prompt) {
        int updated = jdbcClient.sql("""
                UPDATE recall_prompts
                SET streak = :streak,
                    best_streak = :bestStreak,
                    attempts = :attempts,
                    correct_count = :correctCount,
                    mastery_score = :masteryScore,
                    last_reviewed_at = :lastReviewedAt,
                    next_review_at = :nextReviewAt,
                    updated_at = NOW()
                WHERE id = :id
                """)
                .param("id", prompt.id())
                .param("streak", prompt.streak())
                .param("bestStreak", prompt.bestStreak())
                .param("attempts", prompt.attempts())
                .param("correctCount", prompt.correctCount())
                .param("masteryScore", prompt.masteryScore())
                .param("lastReviewedAt", toTimestamp(prompt.lastReviewedAt()))
                .param("nextReviewAt", toTimestamp(prompt.nextReviewAt()))
                .update();
        if (updated == 0) {
            throw new IllegalStateException("Recall prompt not found for update: " + prompt.id());
        }
        return prompt;
    }

    public boolean deleteById(String id) {
        int deleted = jdbcClient.sql("DELETE FROM recall_prompts WHERE id = :id")
                .param("id", id)
                .update();
        return deleted > 0;
    }

    public void recordAttempt(
            String promptId,
            String guessedNeuronId,
            boolean correct,
            int streakAfter,
            double masteryAfter,
            Instant answeredAt
    ) {
        jdbcClient.sql("""
                INSERT INTO recall_attempts (
                    prompt_id, guessed_neuron_id, correct, streak_after, mastery_after, answered_at
                ) VALUES (
                    :promptId, :guessedNeuronId, :correct, :streakAfter, :masteryAfter, :answeredAt
                )
                """)
                .param("promptId", promptId)
                .param("guessedNeuronId", guessedNeuronId)
                .param("correct", correct)
                .param("streakAfter", streakAfter)
                .param("masteryAfter", masteryAfter)
                .param("answeredAt", Timestamp.from(answeredAt))
                .update();
    }

    public RecallStats getStats(boolean publishedOnly, Instant now, double masteryThreshold) {
        String joinClause = publishedOnly
                ? "JOIN neurons n ON n.id = rp.answer_neuron_id WHERE n.published = TRUE"
                : "";
        AggregateRow agg = jdbcClient.sql("""
                SELECT COUNT(*) AS total_prompts,
                       COUNT(*) FILTER (WHERE rp.mastery_score >= :threshold) AS mastered_prompts,
                       COUNT(*) FILTER (WHERE rp.next_review_at IS NULL OR rp.next_review_at <= :now) AS due_prompts,
                       COALESCE(AVG(rp.mastery_score), 0.0) AS average_mastery,
                       COALESCE(SUM(rp.attempts), 0) AS total_attempts,
                       COALESCE(SUM(rp.correct_count), 0) AS total_correct
                FROM recall_prompts rp
                """ + " " + joinClause)
                .param("threshold", masteryThreshold)
                .param("now", Timestamp.from(now))
                .query((rs, rowNum) -> new AggregateRow(
                        rs.getInt("total_prompts"),
                        rs.getInt("mastered_prompts"),
                        rs.getInt("due_prompts"),
                        rs.getDouble("average_mastery"),
                        rs.getInt("total_attempts"),
                        rs.getInt("total_correct")
                ))
                .single();

        int globalStreak = computeCurrentGlobalStreak(publishedOnly);
        double roundedAvg = Math.round(agg.averageMastery() * 1000.0) / 1000.0;
        return new RecallStats(
                agg.totalPrompts(),
                agg.masteredPrompts(),
                agg.duePrompts(),
                roundedAvg,
                globalStreak,
                agg.totalAttempts(),
                agg.totalCorrect()
        );
    }

    private int computeCurrentGlobalStreak(boolean publishedOnly) {
        String sql = publishedOnly
                ? """
                  SELECT ra.correct
                  FROM recall_attempts ra
                  JOIN recall_prompts rp ON rp.id = ra.prompt_id
                  JOIN neurons n ON n.id = rp.answer_neuron_id
                  WHERE n.published = TRUE
                  ORDER BY ra.answered_at DESC, ra.id DESC
                  LIMIT 500
                  """
                : """
                  SELECT ra.correct
                  FROM recall_attempts ra
                  ORDER BY ra.answered_at DESC, ra.id DESC
                  LIMIT 500
                  """;
        List<Boolean> recent = jdbcClient.sql(sql)
                .query(Boolean.class)
                .list();
        int streak = 0;
        for (Boolean correct : recent) {
            if (Boolean.TRUE.equals(correct)) {
                streak++;
            } else {
                break;
            }
        }
        return streak;
    }

    private record AggregateRow(
            int totalPrompts,
            int masteredPrompts,
            int duePrompts,
            double averageMastery,
            int totalAttempts,
            int totalCorrect
    ) {
    }

    private static RecallPrompt mapRow(ResultSet rs, int rowNum) throws SQLException {
        return new RecallPrompt(
                rs.getString("id"),
                rs.getString("prompt"),
                rs.getString("answer_neuron_id"),
                rs.getString("hint"),
                rs.getInt("streak"),
                rs.getInt("best_streak"),
                rs.getInt("attempts"),
                rs.getInt("correct_count"),
                rs.getDouble("mastery_score"),
                toInstant(rs.getTimestamp("last_reviewed_at")),
                toInstant(rs.getTimestamp("next_review_at"))
        );
    }

    private static Timestamp toTimestamp(Instant instant) {
        return instant == null ? null : Timestamp.from(instant);
    }

    private static Instant toInstant(Timestamp timestamp) {
        return timestamp == null ? null : timestamp.toInstant();
    }
}
