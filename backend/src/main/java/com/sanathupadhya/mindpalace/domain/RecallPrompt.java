package com.sanathupadhya.mindpalace.domain;

import java.time.Instant;

/**
 * An active-recall challenge asking the user to fire the right neuron for a clue,
 * with mastery, streak, and spaced-repetition scheduling metadata.
 */
public record RecallPrompt(
        String id,
        String prompt,
        String answerNeuronId,
        String hint,
        int streak,
        int bestStreak,
        int attempts,
        int correctCount,
        double masteryScore,
        Instant lastReviewedAt,
        Instant nextReviewAt
) {
    public RecallPrompt(
            String id,
            String prompt,
            String answerNeuronId,
            String hint,
            int streak,
            Instant lastReviewedAt
    ) {
        this(id, prompt, answerNeuronId, hint, streak, streak, 0, 0, 0.0, lastReviewedAt, null);
    }
}
