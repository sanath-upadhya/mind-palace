package com.sanathupadhya.mindpalace.service;

import com.sanathupadhya.mindpalace.domain.RecallPrompt;
import java.time.Duration;
import java.time.Instant;

/**
 * Pure Java spaced-repetition and mastery progression calculator for Active Recall.
 */
public final class RecallMasteryCalculator {

    public static final double MASTERY_THRESHOLD = 0.80;

    private RecallMasteryCalculator() {
    }

    public static RecallPrompt evaluate(RecallPrompt current, boolean correct, Instant now) {
        int attempts = current.attempts() + 1;
        int correctCount = current.correctCount() + (correct ? 1 : 0);

        int newStreak;
        int newBestStreak;
        double newMastery;
        Instant nextReviewAt;

        if (correct) {
            newStreak = current.streak() + 1;
            newBestStreak = Math.max(current.bestStreak(), newStreak);
            double boost = 0.25 + 0.05 * Math.min(newStreak - 1, 3);
            newMastery = roundScore(Math.min(1.0, current.masteryScore() + boost));
            nextReviewAt = now.plus(nextIntervalForStreak(newStreak));
        } else {
            newStreak = 0;
            newBestStreak = current.bestStreak();
            newMastery = roundScore(Math.max(0.0, current.masteryScore() * 0.5));
            nextReviewAt = now;
        }

        return new RecallPrompt(
                current.id(),
                current.prompt(),
                current.answerNeuronId(),
                current.hint(),
                newStreak,
                newBestStreak,
                attempts,
                correctCount,
                newMastery,
                now,
                nextReviewAt
        );
    }

    public static Duration nextIntervalForStreak(int streak) {
        if (streak <= 0) {
            return Duration.ZERO;
        }
        return switch (streak) {
            case 1 -> Duration.ofHours(1);
            case 2 -> Duration.ofHours(6);
            case 3 -> Duration.ofHours(24);
            case 4 -> Duration.ofHours(72);
            default -> Duration.ofDays(7);
        };
    }

    private static double roundScore(double score) {
        return Math.round(score * 100.0) / 100.0;
    }
}
