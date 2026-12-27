package com.sanathupadhya.mindpalace.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.sanathupadhya.mindpalace.domain.RecallPrompt;
import java.time.Duration;
import java.time.Instant;
import org.junit.jupiter.api.Test;

class RecallMasteryCalculatorTest {

    private static final Instant T0 = Instant.parse("2026-12-27T18:00:00Z");

    @Test
    void consecutiveCorrectAnswersBuildStreakMasteryAndSpacedIntervals() {
        RecallPrompt prompt = new RecallPrompt("r-1", "Clue?", "raft", "Parietal", 0, null);

        RecallPrompt after1 = RecallMasteryCalculator.evaluate(prompt, true, T0);
        assertThat(after1.streak()).isEqualTo(1);
        assertThat(after1.bestStreak()).isEqualTo(1);
        assertThat(after1.attempts()).isEqualTo(1);
        assertThat(after1.correctCount()).isEqualTo(1);
        assertThat(after1.masteryScore()).isEqualTo(0.25);
        assertThat(after1.nextReviewAt()).isEqualTo(T0.plus(Duration.ofHours(1)));

        RecallPrompt after2 = RecallMasteryCalculator.evaluate(after1, true, T0.plusSeconds(60));
        assertThat(after2.streak()).isEqualTo(2);
        assertThat(after2.bestStreak()).isEqualTo(2);
        assertThat(after2.masteryScore()).isEqualTo(0.55);
        assertThat(after2.nextReviewAt()).isEqualTo(T0.plusSeconds(60).plus(Duration.ofHours(6)));

        RecallPrompt after3 = RecallMasteryCalculator.evaluate(after2, true, T0.plusSeconds(120));
        assertThat(after3.streak()).isEqualTo(3);
        assertThat(after3.masteryScore()).isEqualTo(0.90);
        assertThat(after3.masteryScore()).isGreaterThanOrEqualTo(RecallMasteryCalculator.MASTERY_THRESHOLD);
        assertThat(after3.nextReviewAt()).isEqualTo(T0.plusSeconds(120).plus(Duration.ofHours(24)));

        RecallPrompt after4 = RecallMasteryCalculator.evaluate(after3, true, T0.plusSeconds(180));
        assertThat(after4.streak()).isEqualTo(4);
        assertThat(after4.masteryScore()).isEqualTo(1.0);
        assertThat(after4.nextReviewAt()).isEqualTo(T0.plusSeconds(180).plus(Duration.ofHours(72)));

        RecallPrompt after5 = RecallMasteryCalculator.evaluate(after4, true, T0.plusSeconds(240));
        assertThat(after5.streak()).isEqualTo(5);
        assertThat(after5.masteryScore()).isEqualTo(1.0);
        assertThat(after5.nextReviewAt()).isEqualTo(T0.plusSeconds(240).plus(Duration.ofDays(7)));
    }

    @Test
    void wrongAnswerResetsStreakHalvesMasteryPreservesBestStreakAndSchedulesNow() {
        RecallPrompt mastered = new RecallPrompt("r-1", "Clue?", "raft", "Parietal", 3, 3, 3, 3, 0.90, T0, T0.plusSeconds(3600));

        Instant t1 = T0.plusSeconds(500);
        RecallPrompt missed = RecallMasteryCalculator.evaluate(mastered, false, t1);

        assertThat(missed.streak()).isZero();
        assertThat(missed.bestStreak()).isEqualTo(3);
        assertThat(missed.attempts()).isEqualTo(4);
        assertThat(missed.correctCount()).isEqualTo(3);
        assertThat(missed.masteryScore()).isEqualTo(0.45);
        assertThat(missed.lastReviewedAt()).isEqualTo(t1);
        assertThat(missed.nextReviewAt()).isEqualTo(t1);
    }
}
