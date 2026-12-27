package com.sanathupadhya.mindpalace.domain;

import java.time.Instant;

/**
 * An active-recall challenge asking the user to fire the right neuron for a clue.
 */
public record RecallPrompt(
        String id,
        String prompt,
        String answerNeuronId,
        String hint,
        int streak,
        Instant lastReviewedAt
) {
}
