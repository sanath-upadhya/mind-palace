package com.sanathupadhya.mindpalace.service;

import com.sanathupadhya.mindpalace.ai.AiConfigurationException;
import com.sanathupadhya.mindpalace.ai.AiMode;
import com.sanathupadhya.mindpalace.ai.AiProperties;
import com.sanathupadhya.mindpalace.ai.AiProviderException;
import com.sanathupadhya.mindpalace.ai.EmbeddingProvider;
import com.sanathupadhya.mindpalace.ai.ThreaderProvider;
import com.sanathupadhya.mindpalace.ai.ThreaderProvider.ProposedSynapse;
import com.sanathupadhya.mindpalace.domain.EnrichmentStatus;
import com.sanathupadhya.mindpalace.domain.Neuron;
import com.sanathupadhya.mindpalace.domain.Synapse;
import com.sanathupadhya.mindpalace.observability.LogEvents;
import com.sanathupadhya.mindpalace.repository.NeuronRepository;
import com.sanathupadhya.mindpalace.repository.NeuronRepository.NeighborMatch;
import com.sanathupadhya.mindpalace.repository.SynapseRepository;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.event.Level;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;

/**
 * Orchestrates neuron embedding generation, cross-domain {@code pgvector} nearest-neighbor search,
 * AI synapse threading, and {@code PENDING -> READY} status transitions.
 */
@Service
public class EnrichmentService {

    private static final Logger log = LoggerFactory.getLogger(EnrichmentService.class);

    public static final int DEFAULT_CANDIDATE_LIMIT = 8;
    private static final int MAX_KIND_LENGTH = 32;
    private static final int MAX_EXPLANATION_LENGTH = 500;

    private final NeuronRepository neuronRepository;
    private final SynapseRepository synapseRepository;
    private final EmbeddingProvider embeddingProvider;
    private final ThreaderProvider threaderProvider;
    private final AiProperties aiProperties;

    public EnrichmentService(
            NeuronRepository neuronRepository,
            SynapseRepository synapseRepository,
            EmbeddingProvider embeddingProvider,
            ThreaderProvider threaderProvider,
            AiProperties aiProperties
    ) {
        this.neuronRepository = neuronRepository;
        this.synapseRepository = synapseRepository;
        this.embeddingProvider = embeddingProvider;
        this.threaderProvider = threaderProvider;
        this.aiProperties = aiProperties;
    }

    public boolean isPrecomputedOnly() {
        return embeddingProvider.mode() == AiMode.PRECOMPUTED
                && threaderProvider.mode() == AiMode.PRECOMPUTED;
    }

    /**
     * Instant capture-time enrichment runs when at least one provider uses {@code api} mode
     * and neither provider requires an offline batch {@code ollama} worker.
     */
    public boolean isAutoEnrichOnCaptureEnabled() {
        AiMode embedMode = embeddingProvider.mode();
        AiMode threadMode = threaderProvider.mode();
        return (embedMode == AiMode.API || threadMode == AiMode.API)
                && embedMode != AiMode.OLLAMA
                && threadMode != AiMode.OLLAMA;
    }

    /**
     * Attempts instant enrichment on newly captured neurons in {@code api} mode, catching any
     * provider or network errors so capture succeeds with the neuron preserved as {@code PENDING}.
     */
    public Neuron tryEnrichOnCapture(Neuron capturedNeuron) {
        if (!isAutoEnrichOnCaptureEnabled()) {
            return capturedNeuron;
        }
        try {
            return enrichNeuron(capturedNeuron.id()).neuron();
        } catch (RuntimeException ex) {
            logNeuronFailure(capturedNeuron.id(), "capture", ex);
            return neuronRepository.findById(capturedNeuron.id()).orElse(capturedNeuron);
        }
    }

    /**
     * Embeds a single neuron, finds cross-domain nearest neighbors, proposes &amp; persists new
     * undirected synapses (ignoring self-loops and duplicates), and marks the neuron {@code READY}.
     */
    public NeuronEnrichmentResult enrichNeuron(String neuronId) {
        Neuron source = neuronRepository.findById(neuronId)
                .orElseThrow(() -> new ResourceNotFoundException("Neuron not found: " + neuronId));

        validateActiveProviderConfiguration();

        if (isPrecomputedOnly()) {
            return new NeuronEnrichmentResult(source, false, 0, List.of());
        }

        boolean embeddingUpdated = false;
        Optional<List<Double>> queryEmbedding;
        if (embeddingProvider.mode() != AiMode.PRECOMPUTED) {
            List<Double> rawVector = timedAiCall(
                    "embedding",
                    embeddingProvider.mode(),
                    source.id(),
                    () -> embeddingProvider.embed(buildEmbeddingText(source))
            );
            List<Double> adaptedVector = adaptVectorDimensions(rawVector);
            neuronRepository.updateEmbedding(source.id(), adaptedVector);
            embeddingUpdated = true;
            queryEmbedding = Optional.of(adaptedVector);
        } else {
            queryEmbedding = neuronRepository.findEmbedding(source.id());
        }

        int candidatesEvaluated = 0;
        int proposalsReceived = 0;
        List<Synapse> createdSynapses = List.of();
        if (threaderProvider.mode() != AiMode.PRECOMPUTED) {
            List<Neuron> candidates = selectCrossDomainCandidates(
                    source,
                    queryEmbedding,
                    DEFAULT_CANDIDATE_LIMIT
            );
            candidatesEvaluated = candidates.size();
            if (!candidates.isEmpty()) {
                List<ProposedSynapse> proposals = timedAiCall(
                        "threading",
                        threaderProvider.mode(),
                        source.id(),
                        () -> threaderProvider.suggestSynapses(source, candidates)
                );
                proposalsReceived = proposals == null ? 0 : proposals.size();
                createdSynapses = persistValidSynapses(source, proposals);
            }
        }

        neuronRepository.updateEnrichmentStatus(source.id(), EnrichmentStatus.READY);
        Neuron readyNeuron = neuronRepository.findById(source.id()).orElseThrow();
        log.atInfo()
                .addKeyValue(LogEvents.EVENT, LogEvents.ENRICHMENT_NEURON_COMPLETED)
                .addKeyValue("neuronId", source.id())
                .addKeyValue("candidates", candidatesEvaluated)
                .addKeyValue("proposalsReceived", proposalsReceived)
                .addKeyValue("synapsesCreated", createdSynapses.size())
                .log("Neuron enriched");
        return new NeuronEnrichmentResult(
                readyNeuron,
                embeddingUpdated,
                candidatesEvaluated,
                createdSynapses
        );
    }

    /**
     * Batch-enriches all {@code PENDING} neurons (up to {@code limit} if provided).
     */
    public BatchEnrichmentResult enrichPendingNeurons(Integer limit) {
        if (limit != null && limit <= 0) {
            throw new IllegalArgumentException("limit must be greater than 0");
        }

        validateActiveProviderConfiguration();

        String embedModeName = embeddingProvider.mode().name().toLowerCase(Locale.ROOT);
        String threadModeName = threaderProvider.mode().name().toLowerCase(Locale.ROOT);

        List<Neuron> allPending = neuronRepository.findByEnrichmentStatus(EnrichmentStatus.PENDING);
        if (isPrecomputedOnly()) {
            return new BatchEnrichmentResult(
                    embedModeName,
                    threadModeName,
                    allPending.size(),
                    0,
                    0,
                    0,
                    List.of(),
                    List.of()
            );
        }

        List<Neuron> batch = (limit != null && allPending.size() > limit)
                ? allPending.subList(0, limit)
                : allPending;

        List<NeuronEnrichmentResult> results = new ArrayList<>();
        List<EnrichmentFailure> failures = new ArrayList<>();
        int totalSynapsesCreated = 0;

        for (Neuron neuron : batch) {
            try {
                NeuronEnrichmentResult result = enrichNeuron(neuron.id());
                results.add(result);
                totalSynapsesCreated += result.createdSynapses().size();
            } catch (AiConfigurationException ex) {
                throw ex;
            } catch (RuntimeException ex) {
                String safeError = AiProviderException.redactSecret(
                        ex.getMessage(),
                        aiProperties.api().apiKey()
                );
                logNeuronFailure(neuron.id(), "batch", ex);
                failures.add(new EnrichmentFailure(neuron.id(), safeError));
            }
        }

        if (!batch.isEmpty() && results.isEmpty() && !failures.isEmpty()) {
            log.atError()
                    .addKeyValue(LogEvents.EVENT, LogEvents.ENRICHMENT_BATCH_FAILED)
                    .addKeyValue("attempted", batch.size())
                    .addKeyValue("failed", failures.size())
                    .log("Batch enrichment failed for every neuron");
            throw new AiProviderException(
                    "Batch enrichment failed for all " + failures.size()
                            + " pending neuron(s): " + failures.get(0).error()
            );
        }

        log.atLevel(failures.isEmpty() ? Level.INFO : Level.WARN)
                .addKeyValue(LogEvents.EVENT, LogEvents.ENRICHMENT_BATCH_COMPLETED)
                .addKeyValue("attempted", batch.size())
                .addKeyValue("enriched", results.size())
                .addKeyValue("failed", failures.size())
                .addKeyValue("stillPending", allPending.size() - results.size())
                .addKeyValue("synapsesCreated", totalSynapsesCreated)
                .log("Batch enrichment finished");

        return new BatchEnrichmentResult(
                embedModeName,
                threadModeName,
                batch.size(),
                results.size(),
                failures.size(),
                totalSynapsesCreated,
                List.copyOf(results),
                List.copyOf(failures)
        );
    }

    private static <T> T timedAiCall(String operation, AiMode provider, String neuronId, Supplier<T> call) {
        long startNanos = System.nanoTime();
        try {
            T result = call.get();
            log.atInfo()
                    .addKeyValue(LogEvents.EVENT, LogEvents.AI_CALL_COMPLETED)
                    .addKeyValue("operation", operation)
                    .addKeyValue("provider", provider)
                    .addKeyValue("neuronId", neuronId)
                    .addKeyValue("durationMs", elapsedMs(startNanos))
                    .log("AI provider call completed");
            return result;
        } catch (AiProviderException ex) {
            // The message is left out: it can quote model output derived from private notes.
            log.atWarn()
                    .addKeyValue(LogEvents.EVENT, LogEvents.AI_CALL_FAILED)
                    .addKeyValue("operation", operation)
                    .addKeyValue("provider", provider)
                    .addKeyValue("neuronId", neuronId)
                    .addKeyValue("durationMs", elapsedMs(startNanos))
                    .addKeyValue("reason", ex.reason())
                    .addKeyValue("providerStatus", ex.httpStatus())
                    .log("AI provider call failed");
            throw ex;
        }
    }

    private static long elapsedMs(long startNanos) {
        return TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startNanos);
    }

    /** Provider failures are detailed by {@code ai.call.failed}; anything else is a bug, so keep its stack. */
    private static void logNeuronFailure(String neuronId, String trigger, RuntimeException ex) {
        boolean providerFailure = ex instanceof AiProviderException;
        log.atLevel(providerFailure ? Level.WARN : Level.ERROR)
                .addKeyValue(LogEvents.EVENT, LogEvents.ENRICHMENT_NEURON_FAILED)
                .addKeyValue("neuronId", neuronId)
                .addKeyValue("trigger", trigger)
                .addKeyValue("errorType", ex.getClass().getSimpleName())
                .setCause(providerFailure ? null : ex)
                .log("Neuron enrichment failed; it stays PENDING");
    }

    private void validateActiveProviderConfiguration() {
        boolean usesApi = embeddingProvider.mode() == AiMode.API
                || threaderProvider.mode() == AiMode.API;
        if (usesApi && !aiProperties.api().hasApiKey()) {
            log.atError()
                    .addKeyValue(LogEvents.EVENT, LogEvents.AI_CONFIG_INVALID)
                    .log("AI provider mode is 'api' but AI_API_KEY is missing; enrichment cannot run");
            throw new AiConfigurationException(
                    "AI_API_KEY is missing. Configure AI_API_KEY to use AI provider mode 'api', "
                            + "or switch AI_PROVIDER to 'precomputed' or 'ollama'."
            );
        }
    }

    List<Neuron> selectCrossDomainCandidates(
            Neuron source,
            Optional<List<Double>> queryEmbedding,
            int limit
    ) {
        if (limit <= 0) {
            return List.of();
        }
        List<Neuron> selected = new ArrayList<>(limit);
        Set<String> seenIds = new LinkedHashSet<>();
        seenIds.add(source.id());

        if (queryEmbedding.isPresent()) {
            List<NeighborMatch> vectorMatches = neuronRepository.findCrossDomainNearestByEmbedding(
                    queryEmbedding.get(),
                    source.lobe(),
                    limit,
                    Set.of(source.id())
            );
            for (NeighborMatch match : vectorMatches) {
                if (seenIds.add(match.neuron().id())) {
                    selected.add(match.neuron());
                }
            }
        }

        if (selected.size() < limit) {
            int remaining = limit - selected.size();
            Set<String> sourceTokens = tokenizeNeuron(source);
            List<Neuron> unembeddedPool = neuronRepository.findAll(false).stream()
                    .filter(n -> !seenIds.contains(n.id()))
                    .sorted(Comparator
                            .<Neuron, Integer>comparing(n -> n.lobe() != source.lobe() ? 0 : 1)
                            .thenComparing(
                                    n -> -lexicalOverlap(sourceTokens, tokenizeNeuron(n))
                            )
                            .thenComparing(Neuron::id))
                    .limit(remaining)
                    .toList();
            selected.addAll(unembeddedPool);
        }

        return List.copyOf(selected);
    }

    private List<Synapse> persistValidSynapses(Neuron source, List<ProposedSynapse> proposals) {
        if (proposals == null || proposals.isEmpty()) {
            return List.of();
        }
        List<Synapse> created = new ArrayList<>();
        Set<String> seenTargets = new HashSet<>();

        for (ProposedSynapse proposal : proposals) {
            if (proposal == null || proposal.targetNeuronId() == null) {
                continue;
            }
            String targetId = proposal.targetNeuronId().trim();
            if (targetId.isEmpty() || targetId.equals(source.id())) {
                continue;
            }
            if (!seenTargets.add(targetId)) {
                continue;
            }
            if (!Double.isFinite(proposal.weight()) || proposal.weight() <= 0.0) {
                continue;
            }
            double clampedWeight = Math.min(1.0, Math.round(proposal.weight() * 100.0) / 100.0);
            if (clampedWeight <= 0.0) {
                continue;
            }

            String cleanExplanation = normalizeExplanation(proposal.explanation());
            if (cleanExplanation.isEmpty()) {
                continue;
            }
            String cleanKind = normalizeKind(proposal.kind());

            if (!neuronRepository.existsById(targetId)) {
                continue;
            }
            if (synapseRepository.existsBetween(source.id(), targetId)) {
                continue;
            }

            Synapse synapse = new Synapse(
                    source.id(),
                    targetId,
                    clampedWeight,
                    cleanKind,
                    cleanExplanation
            );
            try {
                created.add(synapseRepository.insert(synapse));
            } catch (DataIntegrityViolationException ex) {
                log.atDebug()
                        .addKeyValue(LogEvents.EVENT, LogEvents.ENRICHMENT_SYNAPSE_DUPLICATE)
                        .addKeyValue("sourceId", source.id())
                        .addKeyValue("targetId", targetId)
                        .log("Ignoring concurrent duplicate synapse");
            }
        }
        return List.copyOf(created);
    }

    static String buildEmbeddingText(Neuron neuron) {
        StringBuilder sb = new StringBuilder();
        sb.append(neuron.title());
        if (!neuron.label().equalsIgnoreCase(neuron.title())) {
            sb.append(" (").append(neuron.label()).append(")");
        }
        sb.append("\nLobe: ").append(neuron.lobe().name());
        sb.append("\nSummary: ").append(neuron.summary());
        if (!neuron.tags().isEmpty()) {
            sb.append("\nTags: ").append(String.join(", ", neuron.tags()));
        }
        return sb.toString();
    }

    static List<Double> adaptVectorDimensions(List<Double> vector) {
        if (vector == null || vector.isEmpty()) {
            throw new AiProviderException("Embedding provider returned an empty vector");
        }
        int expected = NeuronRepository.EMBEDDING_DIMENSIONS;
        if (vector.size() < expected) {
            throw new AiProviderException(
                    "Embedding provider returned " + vector.size()
                            + " dimensions, but Mind Palace pgvector requires " + expected
                            + " (use e.g. nomic-embed-text or gemini-embedding-001)"
            );
        }
        if (vector.size() == expected) {
            return vector;
        }
        // Matryoshka truncation to 768 dimensions followed by L2 renormalization
        List<Double> slice = vector.subList(0, expected);
        double sumSq = 0.0;
        for (Double val : slice) {
            if (val == null || !Double.isFinite(val)) {
                throw new AiProviderException("Embedding contains non-finite value");
            }
            sumSq += val * val;
        }
        double norm = Math.sqrt(sumSq);
        if (norm == 0.0) {
            return List.copyOf(slice);
        }
        List<Double> normalized = new ArrayList<>(expected);
        for (Double val : slice) {
            normalized.add(val / norm);
        }
        return List.copyOf(normalized);
    }

    private static String normalizeKind(String rawKind) {
        String cleaned = (rawKind == null || rawKind.isBlank())
                ? "Analogy"
                : rawKind.trim().replaceAll("\\s+", " ");
        return cleaned.length() <= MAX_KIND_LENGTH
                ? cleaned
                : cleaned.substring(0, MAX_KIND_LENGTH).trim();
    }

    private static String normalizeExplanation(String rawExplanation) {
        if (rawExplanation == null) {
            return "";
        }
        String singleLine = rawExplanation.trim().replaceAll("\\s+", " ");
        if (singleLine.length() <= MAX_EXPLANATION_LENGTH) {
            return singleLine;
        }
        return singleLine.substring(0, MAX_EXPLANATION_LENGTH - 3) + "...";
    }

    private static Set<String> tokenizeNeuron(Neuron n) {
        Set<String> tokens = new HashSet<>();
        addTokens(tokens, n.label());
        addTokens(tokens, n.title());
        addTokens(tokens, n.summary());
        for (String tag : n.tags()) {
            addTokens(tokens, tag);
        }
        return tokens;
    }

    private static void addTokens(Set<String> out, String text) {
        if (text == null || text.isBlank()) {
            return;
        }
        for (String part : text.toLowerCase(Locale.ROOT).split("[^a-z0-9]+")) {
            if (part.length() >= 3) {
                out.add(part);
            }
        }
    }

    private static int lexicalOverlap(Set<String> a, Set<String> b) {
        int count = 0;
        for (String token : a) {
            if (b.contains(token)) {
                count++;
            }
        }
        return count;
    }

    public record NeuronEnrichmentResult(
            Neuron neuron,
            boolean embeddingUpdated,
            int candidatesEvaluated,
            List<Synapse> createdSynapses
    ) {
    }

    public record EnrichmentFailure(
            String neuronId,
            String error
    ) {
    }

    public record BatchEnrichmentResult(
            String embeddingProvider,
            String threaderProvider,
            int totalPending,
            int enrichedCount,
            int failedCount,
            int synapsesCreated,
            List<NeuronEnrichmentResult> results,
            List<EnrichmentFailure> failures
    ) {
    }
}
