package com.sanathupadhya.mindpalace.domain;

/**
 * Aggregate Active Recall progress across the Mind Palace.
 */
public record RecallStats(
        int totalPrompts,
        int masteredPrompts,
        int duePrompts,
        double averageMastery,
        int currentGlobalStreak,
        int totalAttempts,
        int totalCorrect
) {
}
