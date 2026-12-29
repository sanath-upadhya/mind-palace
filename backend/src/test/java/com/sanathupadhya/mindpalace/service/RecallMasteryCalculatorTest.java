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

    @Test
    void promptHeatIsBrightWhenFreshAndMasteredAndDecaysOverTime() {
        RecallPrompt unreviewed = new RecallPrompt("r-0", "Clue?", "raft", "Hint", 0, null);
        assertThat(RecallMasteryCalculator.computePromptHeat(unreviewed, T0)).isZero();

        RecallPrompt freshMastered = new RecallPrompt(
                "r-1", "Clue?", "raft", "Hint",
                4, 4, 4, 4, 1.0,
                T0, T0.plus(Duration.ofHours(72))
        );
        double heatFresh = RecallMasteryCalculator.computePromptHeat(freshMastered, T0);
        double heatMidInterval = RecallMasteryCalculator.computePromptHeat(freshMastered, T0.plus(Duration.ofHours(36)));
        double heatAlmostDue = RecallMasteryCalculator.computePromptHeat(freshMastered, T0.plus(Duration.ofHours(71)));
        double heatJustDue = RecallMasteryCalculator.computePromptHeat(freshMastered, T0.plus(Duration.ofHours(72)));
        double heatLongOverdue = RecallMasteryCalculator.computePromptHeat(freshMastered, T0.plus(Duration.ofHours(168)));

        assertThat(heatFresh).isEqualTo(1.0);
        assertThat(heatMidInterval).isBetween(0.70, 0.90);
        assertThat(heatAlmostDue).isLessThan(heatMidInterval);
        assertThat(heatJustDue).isLessThan(heatAlmostDue);
        assertThat(heatLongOverdue).isLessThan(heatJustDue);
        assertThat(heatLongOverdue).isGreaterThanOrEqualTo(0.0);
    }

    @Test
    void neuronHeatClassifiesStrongFadingDueAndUntracked() {
        com.sanathupadhya.mindpalace.domain.Neuron untracked = neuron("n-untracked", com.sanathupadhya.mindpalace.domain.BrainLobe.FRONTAL);
        com.sanathupadhya.mindpalace.domain.Neuron strong = neuron("n-strong", com.sanathupadhya.mindpalace.domain.BrainLobe.PARIETAL);
        com.sanathupadhya.mindpalace.domain.Neuron fading = neuron("n-fading", com.sanathupadhya.mindpalace.domain.BrainLobe.PARIETAL);
        com.sanathupadhya.mindpalace.domain.Neuron due = neuron("n-due", com.sanathupadhya.mindpalace.domain.BrainLobe.TEMPORAL);
        com.sanathupadhya.mindpalace.domain.Neuron hiddenPromptTarget = neuron("n-private", com.sanathupadhya.mindpalace.domain.BrainLobe.OCCIPITAL);

        RecallPrompt strongPrompt = new RecallPrompt(
                "r-strong", "Strong?", strong.id(), "Hint",
                3, 4, 5, 4, 0.90,
                T0, T0.plus(Duration.ofHours(24))
        );
        RecallPrompt fadingPrompt = new RecallPrompt(
                "r-fading", "Fading?", fading.id(), "Hint",
                2, 2, 2, 2, 0.55,
                T0, T0.plus(Duration.ofHours(6))
        );
        RecallPrompt duePrompt = new RecallPrompt(
                "r-due", "Due?", due.id(), "Hint",
                2, 5, 6, 4, 0.60,
                T0.minus(Duration.ofHours(10)), T0.minus(Duration.ofHours(2))
        );
        RecallPrompt leakedPrompt = new RecallPrompt(
                "r-hidden", "Hidden?", hiddenPromptTarget.id(), "Hint",
                1, 1, 1, 1, 0.50,
                T0, T0.plus(Duration.ofHours(1))
        );

        var heatmap = RecallMasteryCalculator.computeHeatmap(
                java.util.List.of(untracked, strong, fading, due),
                java.util.List.of(strongPrompt, fadingPrompt, duePrompt, leakedPrompt),
                T0
        );

        // Private/filtered neuron IDs absent from the neuron list must never appear.
        assertThat(heatmap.neurons())
                .extracting(com.sanathupadhya.mindpalace.domain.RecallHeatmap.NeuronHeat::neuronId)
                .containsExactly("n-due", "n-fading", "n-strong", "n-untracked")
                .doesNotContain("n-private");

        var byId = heatmap.neurons().stream()
                .collect(java.util.stream.Collectors.toMap(
                        com.sanathupadhya.mindpalace.domain.RecallHeatmap.NeuronHeat::neuronId,
                        h -> h
                ));

        assertThat(byId.get("n-untracked").status()).isEqualTo(com.sanathupadhya.mindpalace.domain.MemoryHeatStatus.UNTRACKED);
        assertThat(byId.get("n-untracked").heat()).isZero();
        assertThat(byId.get("n-untracked").promptCount()).isZero();

        assertThat(byId.get("n-strong").status()).isEqualTo(com.sanathupadhya.mindpalace.domain.MemoryHeatStatus.STRONG);
        assertThat(byId.get("n-strong").bestStreak()).isEqualTo(4);
        assertThat(byId.get("n-strong").dueCount()).isZero();
        assertThat(byId.get("n-strong").heat()).isGreaterThanOrEqualTo(RecallMasteryCalculator.STRONG_HEAT_THRESHOLD);

        assertThat(byId.get("n-fading").status()).isEqualTo(com.sanathupadhya.mindpalace.domain.MemoryHeatStatus.FADING);
        assertThat(byId.get("n-fading").dueCount()).isZero();
        assertThat(byId.get("n-fading").heat()).isLessThan(RecallMasteryCalculator.STRONG_HEAT_THRESHOLD);

        assertThat(byId.get("n-due").status()).isEqualTo(com.sanathupadhya.mindpalace.domain.MemoryHeatStatus.DUE);
        assertThat(byId.get("n-due").dueCount()).isEqualTo(1);
        assertThat(byId.get("n-due").bestStreak()).isEqualTo(5);

        var parietal = heatmap.lobes().stream()
                .filter(l -> l.lobe() == com.sanathupadhya.mindpalace.domain.BrainLobe.PARIETAL)
                .findFirst()
                .orElseThrow();
        assertThat(parietal.trackedCount()).isEqualTo(2);
        assertThat(parietal.untrackedCount()).isZero();
        assertThat(parietal.dueCount()).isZero();
        assertThat(parietal.averageHeat()).isGreaterThan(0.5);

        var frontal = heatmap.lobes().stream()
                .filter(l -> l.lobe() == com.sanathupadhya.mindpalace.domain.BrainLobe.FRONTAL)
                .findFirst()
                .orElseThrow();
        assertThat(frontal.trackedCount()).isZero();
        assertThat(frontal.untrackedCount()).isEqualTo(1);
        assertThat(frontal.averageHeat()).isZero();
    }

    private static com.sanathupadhya.mindpalace.domain.Neuron neuron(
            String id,
            com.sanathupadhya.mindpalace.domain.BrainLobe lobe
    ) {
        return new com.sanathupadhya.mindpalace.domain.Neuron(
                id, id, id, "Summary", lobe, 100, 100,
                java.util.List.of(), "concept", null, true,
                com.sanathupadhya.mindpalace.domain.EnrichmentStatus.READY
        );
    }
}
