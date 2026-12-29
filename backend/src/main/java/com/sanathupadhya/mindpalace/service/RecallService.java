package com.sanathupadhya.mindpalace.service;

import com.sanathupadhya.mindpalace.domain.FireCascade;
import com.sanathupadhya.mindpalace.domain.Neuron;
import com.sanathupadhya.mindpalace.domain.RecallHeatmap;
import com.sanathupadhya.mindpalace.domain.RecallPrompt;
import com.sanathupadhya.mindpalace.domain.RecallStats;
import com.sanathupadhya.mindpalace.repository.NeuronRepository;
import com.sanathupadhya.mindpalace.repository.RecallRepository;
import com.sanathupadhya.mindpalace.repository.SynapseRepository;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Active Recall service handling prompt scheduling, answer grading, mastery/streak persistence,
 * and firing cascade triggers on correct guesses.
 */
@Service
public class RecallService {

    private final RecallRepository recallRepository;
    private final NeuronRepository neuronRepository;
    private final SynapseRepository synapseRepository;
    private final Clock clock;

    public RecallService(
            RecallRepository recallRepository,
            NeuronRepository neuronRepository,
            SynapseRepository synapseRepository,
            Clock clock
    ) {
        this.recallRepository = recallRepository;
        this.neuronRepository = neuronRepository;
        this.synapseRepository = synapseRepository;
        this.clock = clock;
    }

    public NextRecallChallenge nextChallenge(boolean publishedOnly, String excludePromptId) {
        Instant now = clock.instant();
        RecallPrompt prompt = recallRepository.findNextPrompt(publishedOnly, excludePromptId, now)
                .orElseThrow(() -> new ResourceNotFoundException("No recall prompts available"));
        RecallStats stats = recallRepository.getStats(publishedOnly, now, RecallMasteryCalculator.MASTERY_THRESHOLD);
        return new NextRecallChallenge(
                prompt.id(),
                prompt.prompt(),
                prompt.hint(),
                prompt.streak(),
                prompt.bestStreak(),
                prompt.attempts(),
                prompt.correctCount(),
                prompt.masteryScore(),
                prompt.lastReviewedAt(),
                prompt.nextReviewAt(),
                stats
        );
    }

    @Transactional
    public RecallAnswerResult submitAnswer(String promptId, String guessedNeuronId, boolean publishedOnly) {
        return submitAnswer(promptId, guessedNeuronId, publishedOnly, true);
    }

    @Transactional
    public RecallAnswerResult submitAnswer(
            String promptId,
            String guessedNeuronId,
            boolean publishedOnly,
            boolean persistAttempt
    ) {
        Instant now = clock.instant();
        RecallPrompt existing = recallRepository.findById(promptId)
                .orElseThrow(() -> new ResourceNotFoundException("Recall prompt not found: " + promptId));
        Neuron guessed = neuronRepository.findById(guessedNeuronId)
                .orElseThrow(() -> new ResourceNotFoundException("Neuron not found: " + guessedNeuronId));

        if (!persistAttempt) {
            if (!guessed.published()) {
                throw new ResourceNotFoundException("Neuron not found: " + guessedNeuronId);
            }
            Neuron answerNeuron = neuronRepository.findById(existing.answerNeuronId()).orElse(null);
            if (answerNeuron == null || !answerNeuron.published()) {
                throw new ResourceNotFoundException("Recall prompt not found: " + promptId);
            }
        }

        boolean correct = existing.answerNeuronId().equals(guessed.id());
        RecallPrompt updated = RecallMasteryCalculator.evaluate(existing, correct, now);

        if (persistAttempt) {
            recallRepository.updateReviewState(updated);
            recallRepository.recordAttempt(
                    updated.id(),
                    guessed.id(),
                    correct,
                    updated.streak(),
                    updated.masteryScore(),
                    now
            );
        }

        FireCascade cascade = null;
        String feedback;
        String expectedNeuronId = null;
        if (correct) {
            List<Neuron> neurons = neuronRepository.findAll(publishedOnly);
            if (neurons.stream().noneMatch(n -> n.id().equals(guessed.id()))) {
                neurons = neuronRepository.findAll(false);
                cascade = CascadeEngine.fire(guessed, neurons, synapseRepository.findAll(false));
            } else {
                cascade = CascadeEngine.fire(guessed, neurons, synapseRepository.findAll(publishedOnly));
            }
            expectedNeuronId = updated.answerNeuronId();
            feedback = "Correct! " + guessed.title() + " fired right on cue.";
        } else {
            feedback = "Not " + guessed.label() + ". " + updated.hint();
        }

        RecallStats stats = recallRepository.getStats(publishedOnly, now, RecallMasteryCalculator.MASTERY_THRESHOLD);
        return new RecallAnswerResult(
                updated.id(),
                correct,
                guessed.id(),
                expectedNeuronId,
                updated.hint(),
                feedback,
                updated.streak(),
                updated.bestStreak(),
                updated.attempts(),
                updated.correctCount(),
                updated.masteryScore(),
                updated.lastReviewedAt(),
                updated.nextReviewAt(),
                cascade,
                stats
        );
    }

    public RecallStats stats(boolean publishedOnly) {
        return recallRepository.getStats(publishedOnly, clock.instant(), RecallMasteryCalculator.MASTERY_THRESHOLD);
    }

    public RecallHeatmap heatmap(boolean publishedOnly) {
        Instant now = clock.instant();
        List<Neuron> neurons = neuronRepository.findAll(publishedOnly);
        List<RecallPrompt> prompts = recallRepository.findAll(publishedOnly);
        return RecallMasteryCalculator.computeHeatmap(neurons, prompts, now);
    }

    public List<RecallPrompt> listPrompts(boolean publishedOnly) {
        return recallRepository.findAll(publishedOnly);
    }

    @Transactional
    public RecallPrompt createPrompt(String promptText, String answerNeuronId, String hint) {
        String cleanNeuronId = answerNeuronId.trim();
        if (!neuronRepository.existsById(cleanNeuronId)) {
            throw new ResourceNotFoundException("Answer neuron not found: " + cleanNeuronId);
        }
        String id = "recall-" + UUID.randomUUID().toString().substring(0, 8);
        RecallPrompt created = new RecallPrompt(
                id,
                promptText.trim(),
                cleanNeuronId,
                hint.trim(),
                0,
                null
        );
        return recallRepository.insert(created);
    }

    @Transactional
    public void deletePrompt(String id) {
        if (!recallRepository.deleteById(id)) {
            throw new ResourceNotFoundException("Recall prompt not found: " + id);
        }
    }

    public record NextRecallChallenge(
            String promptId,
            String prompt,
            String hint,
            int streak,
            int bestStreak,
            int attempts,
            int correctCount,
            double masteryScore,
            Instant lastReviewedAt,
            Instant nextReviewAt,
            RecallStats stats
    ) {
    }

    public record RecallAnswerResult(
            String promptId,
            boolean correct,
            String guessedNeuronId,
            String expectedNeuronId,
            String hint,
            String feedback,
            int streak,
            int bestStreak,
            int attempts,
            int correctCount,
            double masteryScore,
            Instant lastReviewedAt,
            Instant nextReviewAt,
            FireCascade cascade,
            RecallStats stats
    ) {
    }
}
