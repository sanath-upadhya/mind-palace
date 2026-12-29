package com.sanathupadhya.mindpalace.service;

import com.sanathupadhya.mindpalace.domain.BrainLobe;
import com.sanathupadhya.mindpalace.domain.MemoryHeatStatus;
import com.sanathupadhya.mindpalace.domain.Neuron;
import com.sanathupadhya.mindpalace.domain.RecallHeatmap;
import com.sanathupadhya.mindpalace.domain.RecallHeatmap.LobeHeatSummary;
import com.sanathupadhya.mindpalace.domain.RecallHeatmap.NeuronHeat;
import com.sanathupadhya.mindpalace.domain.RecallPrompt;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Pure Java spaced-repetition, mastery progression, and memory heat/decay calculator
 * for Active Recall.
 */
public final class RecallMasteryCalculator {

    public static final double MASTERY_THRESHOLD = 0.80;
    public static final double STRONG_HEAT_THRESHOLD = 0.70;
    private static final double OVERDUE_DECAY_TAU_HOURS = 48.0;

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

    public static boolean isDue(RecallPrompt prompt, Instant now) {
        return prompt.nextReviewAt() == null || !prompt.nextReviewAt().isAfter(now);
    }

    /**
     * Computes a normalized heat score (0.0 to 1.0) for a single recall prompt,
     * combining mastery score, current streak, and time-based decay relative to
     * {@code lastReviewedAt} and {@code nextReviewAt}.
     */
    public static double computePromptHeat(RecallPrompt prompt, Instant now) {
        if (prompt.lastReviewedAt() == null) {
            return 0.0;
        }

        double masteryComponent = clamp01(prompt.masteryScore());
        double streakComponent = Math.min(1.0, Math.max(0, prompt.streak()) / 4.0);
        double baseStrength = clamp01(0.85 * masteryComponent + 0.15 * streakComponent);

        double decayFactor;
        if (prompt.nextReviewAt() != null && prompt.nextReviewAt().isAfter(now)) {
            double totalSeconds = Math.max(
                    1.0,
                    Duration.between(prompt.lastReviewedAt(), prompt.nextReviewAt()).toSeconds()
            );
            double elapsedSeconds = Math.max(
                    0.0,
                    Duration.between(prompt.lastReviewedAt(), now).toSeconds()
            );
            double fractionElapsed = Math.min(1.0, elapsedSeconds / totalSeconds);
            // Smoothly cool from 1.0 (freshly reviewed) down to 0.65 (right before due).
            decayFactor = 1.0 - 0.35 * fractionElapsed;
        } else {
            Instant reference = prompt.nextReviewAt() != null
                    ? prompt.nextReviewAt()
                    : prompt.lastReviewedAt();
            double overdueHours = Math.max(0.0, Duration.between(reference, now).toMinutes() / 60.0);
            decayFactor = 0.45 * Math.exp(-overdueHours / OVERDUE_DECAY_TAU_HOURS);
        }

        return roundScore(clamp01(baseStrength * decayFactor));
    }

    /**
     * Aggregates all recall prompts targeting a single neuron into its heat/decay entry.
     */
    public static NeuronHeat computeNeuronHeat(
            String neuronId,
            BrainLobe lobe,
            List<RecallPrompt> prompts,
            Instant now
    ) {
        if (prompts == null || prompts.isEmpty()) {
            return new NeuronHeat(
                    neuronId,
                    lobe,
                    0.0,
                    MemoryHeatStatus.UNTRACKED,
                    0,
                    0,
                    0,
                    null,
                    null
            );
        }

        double heatSum = 0.0;
        int dueCount = 0;
        int bestStreak = 0;
        Instant latestReviewedAt = null;
        Instant earliestNextReviewAt = null;

        for (RecallPrompt prompt : prompts) {
            heatSum += computePromptHeat(prompt, now);
            if (isDue(prompt, now)) {
                dueCount++;
            }
            if (prompt.bestStreak() > bestStreak) {
                bestStreak = prompt.bestStreak();
            }
            if (prompt.lastReviewedAt() != null
                    && (latestReviewedAt == null || prompt.lastReviewedAt().isAfter(latestReviewedAt))) {
                latestReviewedAt = prompt.lastReviewedAt();
            }
            if (prompt.nextReviewAt() != null
                    && (earliestNextReviewAt == null || prompt.nextReviewAt().isBefore(earliestNextReviewAt))) {
                earliestNextReviewAt = prompt.nextReviewAt();
            }
        }

        double aggregatedHeat = roundScore(clamp01(heatSum / prompts.size()));
        MemoryHeatStatus status;
        if (dueCount > 0) {
            status = MemoryHeatStatus.DUE;
        } else if (aggregatedHeat >= STRONG_HEAT_THRESHOLD) {
            status = MemoryHeatStatus.STRONG;
        } else {
            status = MemoryHeatStatus.FADING;
        }

        return new NeuronHeat(
                neuronId,
                lobe,
                aggregatedHeat,
                status,
                prompts.size(),
                dueCount,
                bestStreak,
                latestReviewedAt,
                earliestNextReviewAt
        );
    }

    /**
     * Builds the full memory heatmap for the provided (already visibility-filtered) neurons
     * and recall prompts. Prompts referencing neuron IDs absent from {@code neurons} are ignored
     * so unpublished IDs can never leak.
     */
    public static RecallHeatmap computeHeatmap(
            List<Neuron> neurons,
            List<RecallPrompt> prompts,
            Instant now
    ) {
        Map<String, List<RecallPrompt>> promptsByNeuron = new HashMap<>();
        if (prompts != null) {
            for (RecallPrompt prompt : prompts) {
                promptsByNeuron
                        .computeIfAbsent(prompt.answerNeuronId(), k -> new ArrayList<>())
                        .add(prompt);
            }
        }

        List<Neuron> sortedNeurons = new ArrayList<>(neurons == null ? List.of() : neurons);
        sortedNeurons.sort(Comparator.comparing(Neuron::id));

        List<NeuronHeat> neuronHeats = new ArrayList<>(sortedNeurons.size());
        Map<BrainLobe, List<NeuronHeat>> byLobe = new EnumMap<>(BrainLobe.class);
        for (BrainLobe lobe : BrainLobe.values()) {
            byLobe.put(lobe, new ArrayList<>());
        }

        for (Neuron neuron : sortedNeurons) {
            List<RecallPrompt> neuronPrompts = promptsByNeuron.getOrDefault(neuron.id(), List.of());
            NeuronHeat heat = computeNeuronHeat(neuron.id(), neuron.lobe(), neuronPrompts, now);
            neuronHeats.add(heat);
            byLobe.get(neuron.lobe()).add(heat);
        }

        List<LobeHeatSummary> lobeSummaries = new ArrayList<>(BrainLobe.values().length);
        for (BrainLobe lobe : BrainLobe.values()) {
            List<NeuronHeat> entries = byLobe.get(lobe);
            int trackedCount = 0;
            int untrackedCount = 0;
            int dueCount = 0;
            double trackedHeatSum = 0.0;

            for (NeuronHeat entry : entries) {
                dueCount += entry.dueCount();
                if (entry.status() == MemoryHeatStatus.UNTRACKED) {
                    untrackedCount++;
                } else {
                    trackedCount++;
                    trackedHeatSum += entry.heat();
                }
            }

            double avgHeat = trackedCount > 0 ? roundScore(trackedHeatSum / trackedCount) : 0.0;
            lobeSummaries.add(new LobeHeatSummary(
                    lobe,
                    avgHeat,
                    trackedCount,
                    dueCount,
                    untrackedCount
            ));
        }

        return new RecallHeatmap(now, neuronHeats, lobeSummaries);
    }

    private static double clamp01(double value) {
        return Math.max(0.0, Math.min(1.0, value));
    }

    private static double roundScore(double score) {
        return Math.round(score * 100.0) / 100.0;
    }
}
