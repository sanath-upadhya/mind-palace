package com.sanathupadhya.mindpalace.service;

import com.sanathupadhya.mindpalace.ai.AiMode;
import com.sanathupadhya.mindpalace.ai.EmbeddingProvider;
import com.sanathupadhya.mindpalace.ai.ThreaderProvider;
import com.sanathupadhya.mindpalace.domain.BrainLobe;
import com.sanathupadhya.mindpalace.domain.EnrichmentStatus;
import com.sanathupadhya.mindpalace.domain.FireCascade;
import com.sanathupadhya.mindpalace.domain.Neuron;
import com.sanathupadhya.mindpalace.domain.ShortestPath;
import com.sanathupadhya.mindpalace.domain.Synapse;
import com.sanathupadhya.mindpalace.repository.NeuronRepository;
import com.sanathupadhya.mindpalace.repository.SynapseRepository;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * PostgreSQL-backed service managing neurons, weighted synapses, and firing cascades.
 */
@Service
public class BrainService {

    private final NeuronRepository neuronRepository;
    private final SynapseRepository synapseRepository;
    private final EmbeddingProvider embeddingProvider;
    private final ThreaderProvider threaderProvider;
    private final EnrichmentService enrichmentService;
    private final TransactionTemplate transactionTemplate;

    public BrainService(
            NeuronRepository neuronRepository,
            SynapseRepository synapseRepository,
            EmbeddingProvider embeddingProvider,
            ThreaderProvider threaderProvider,
            EnrichmentService enrichmentService,
            TransactionTemplate transactionTemplate
    ) {
        this.neuronRepository = neuronRepository;
        this.synapseRepository = synapseRepository;
        this.embeddingProvider = embeddingProvider;
        this.threaderProvider = threaderProvider;
        this.enrichmentService = enrichmentService;
        this.transactionTemplate = transactionTemplate;
    }

    public List<Neuron> neurons(boolean publishedOnly) {
        return neuronRepository.findAll(publishedOnly);
    }

    public List<Neuron> neurons(boolean publishedOnly, BrainLobe lobe) {
        return neuronRepository.findAll(publishedOnly, lobe);
    }

    public Neuron getNeuron(String id) {
        return getNeuron(id, false);
    }

    public Neuron getNeuron(String id, boolean publishedOnly) {
        return neuronRepository.findById(id)
                .filter(neuron -> !publishedOnly || neuron.published())
                .orElseThrow(() -> new ResourceNotFoundException("Neuron not found: " + id));
    }

    public List<Synapse> synapses(boolean publishedOnly) {
        return synapseRepository.findAll(publishedOnly);
    }

    public List<Synapse> synapsesForNeuron(String neuronId, boolean publishedOnly) {
        Neuron target = neuronRepository.findById(neuronId).orElse(null);
        if (target == null || (publishedOnly && !target.published())) {
            throw new ResourceNotFoundException("Neuron not found: " + neuronId);
        }
        return synapseRepository.findByNeuronId(neuronId, publishedOnly);
    }

    public Optional<FireCascade> fireTopic(String query, boolean publishedOnly) {
        List<Neuron> pool = neuronRepository.findAll(publishedOnly);
        return CascadeEngine.resolveTopic(query, pool)
                .map(origin -> CascadeEngine.fire(origin, pool, synapseRepository.findAll(publishedOnly)));
    }

    public Optional<ShortestPath> findShortestPath(String fromQuery, String toQuery, boolean publishedOnly) {
        List<Neuron> pool = neuronRepository.findAll(publishedOnly);
        Optional<Neuron> fromOpt = CascadeEngine.resolveTopic(fromQuery, pool);
        Optional<Neuron> toOpt = CascadeEngine.resolveTopic(toQuery, pool);
        if (fromOpt.isEmpty() || toOpt.isEmpty()) {
            return Optional.empty();
        }
        return Optional.of(CascadeEngine.shortestPath(
                fromOpt.get(),
                toOpt.get(),
                pool,
                synapseRepository.findAll(publishedOnly)
        ));
    }

    public Neuron addNeuron(
            String label,
            String title,
            String summary,
            BrainLobe lobe,
            List<String> tags,
            String sourceType,
            String sourceUrl,
            boolean published
    ) {
        Neuron inserted = transactionTemplate.execute(txStatus -> {
            String id = generateId(label);
            long sameLobeCount = neuronRepository.countByLobe(lobe);
            // Deterministic spiral-like placement near the lobe anchor until auto-layout lands in UI
            double angle = sameLobeCount * 1.15;
            double radius = 18.0 + (sameLobeCount % 4) * 14.0;
            double x = Math.round((lobe.anchorX() + Math.cos(angle) * radius) * 10.0) / 10.0;
            double y = Math.round((lobe.anchorY() + Math.sin(angle) * radius) * 10.0) / 10.0;

            EnrichmentStatus status = switch (effectiveEnrichmentMode()) {
                case PRECOMPUTED -> EnrichmentStatus.MANUAL;
                case OLLAMA, API -> EnrichmentStatus.PENDING;
            };

            Neuron created = new Neuron(
                    id,
                    label.trim(),
                    (title == null || title.isBlank()) ? label.trim() : title.trim(),
                    summary.trim(),
                    lobe,
                    x,
                    y,
                    normalizeTags(tags),
                    normalizeSourceType(sourceType),
                    normalizeOptionalUrl(sourceUrl),
                    published,
                    status
            );
            return neuronRepository.insert(created);
        });

        Objects.requireNonNull(inserted, "Inserted neuron must not be null");
        if (enrichmentService.isAutoEnrichOnCaptureEnabled()) {
            return enrichmentService.tryEnrichOnCapture(inserted);
        }
        return inserted;
    }

    @Transactional
    public Neuron updateNeuron(String id, UpdateNeuronCommand cmd) {
        Neuron existing = getNeuron(id);

        String label = existing.label();
        if (cmd.label() != null) {
            if (cmd.label().isBlank()) {
                throw new IllegalArgumentException("label must not be blank");
            }
            label = cmd.label().trim();
        }

        String title = existing.title();
        if (cmd.title() != null) {
            if (cmd.title().isBlank()) {
                throw new IllegalArgumentException("title must not be blank");
            }
            title = cmd.title().trim();
        }

        String summary = existing.summary();
        if (cmd.summary() != null) {
            if (cmd.summary().isBlank()) {
                throw new IllegalArgumentException("summary must not be blank");
            }
            summary = cmd.summary().trim();
        }

        BrainLobe lobe = cmd.lobe() != null ? cmd.lobe() : existing.lobe();
        double x = cmd.x() != null ? cmd.x() : existing.x();
        double y = cmd.y() != null ? cmd.y() : existing.y();
        List<String> tags = cmd.tags() != null ? normalizeTags(cmd.tags()) : existing.tags();
        String sourceType = cmd.sourceType() != null ? normalizeSourceType(cmd.sourceType()) : existing.sourceType();
        String sourceUrl = cmd.sourceUrl() != null ? normalizeOptionalUrl(cmd.sourceUrl()) : existing.sourceUrl();
        boolean published = cmd.published() != null ? cmd.published() : existing.published();

        boolean semanticContentChanged = !Objects.equals(label, existing.label())
                || !Objects.equals(title, existing.title())
                || !Objects.equals(summary, existing.summary())
                || !Objects.equals(tags, existing.tags());

        EnrichmentStatus enrichmentStatus;
        if (cmd.enrichmentStatus() != null) {
            enrichmentStatus = cmd.enrichmentStatus();
        } else if (semanticContentChanged && effectiveEnrichmentMode() != AiMode.PRECOMPUTED) {
            enrichmentStatus = EnrichmentStatus.PENDING;
        } else {
            enrichmentStatus = existing.enrichmentStatus();
        }

        Neuron updated = new Neuron(
                existing.id(),
                label,
                title,
                summary,
                lobe,
                x,
                y,
                tags,
                sourceType,
                sourceUrl,
                published,
                enrichmentStatus
        );
        return neuronRepository.update(updated);
    }

    @Transactional
    public void deleteNeuron(String id) {
        if (!neuronRepository.deleteById(id)) {
            throw new ResourceNotFoundException("Neuron not found: " + id);
        }
    }

    @Transactional
    public Synapse createSynapse(
            String sourceId,
            String targetId,
            double weight,
            String kind,
            String explanation
    ) {
        String cleanSource = sourceId == null ? null : sourceId.trim();
        String cleanTarget = targetId == null ? null : targetId.trim();
        String cleanKind = kind == null ? "" : kind.trim();
        String cleanExplanation = explanation == null ? "" : explanation.trim();

        if (cleanKind.isBlank()) {
            throw new IllegalArgumentException("Synapse kind must not be blank");
        }
        if (cleanExplanation.isBlank()) {
            throw new IllegalArgumentException("Synapse explanation must not be blank");
        }

        Synapse synapse = new Synapse(cleanSource, cleanTarget, weight, cleanKind, cleanExplanation);

        if (!neuronRepository.existsById(synapse.sourceId())) {
            throw new ResourceNotFoundException("Source neuron not found: " + synapse.sourceId());
        }
        if (!neuronRepository.existsById(synapse.targetId())) {
            throw new ResourceNotFoundException("Target neuron not found: " + synapse.targetId());
        }
        if (synapseRepository.existsBetween(synapse.sourceId(), synapse.targetId())) {
            throw new ConflictException(
                    "Synapse already exists between " + synapse.sourceId() + " and " + synapse.targetId()
            );
        }
        return synapseRepository.insert(synapse);
    }

    @Transactional
    public void deleteSynapse(String sourceId, String targetId) {
        if (sourceId == null || sourceId.isBlank() || targetId == null || targetId.isBlank()) {
            throw new IllegalArgumentException("sourceId and targetId must be non-blank");
        }
        if (!synapseRepository.deleteBetween(sourceId.trim(), targetId.trim())) {
            throw new ResourceNotFoundException(
                    "Synapse not found between " + sourceId.trim() + " and " + targetId.trim()
            );
        }
    }

    private AiMode effectiveEnrichmentMode() {
        if (embeddingProvider.mode() == AiMode.PRECOMPUTED && threaderProvider.mode() == AiMode.PRECOMPUTED) {
            return AiMode.PRECOMPUTED;
        }
        return threaderProvider.mode() != AiMode.PRECOMPUTED ? threaderProvider.mode() : embeddingProvider.mode();
    }

    private String generateId(String label) {
        String rawSlug = label.trim().toLowerCase(Locale.ROOT)
                .replaceAll("[^a-z0-9]+", "-")
                .replaceAll("^-|-$", "");
        String slug = rawSlug.isEmpty() ? "neuron" : rawSlug;
        if (!neuronRepository.existsById(slug)) {
            return slug;
        }
        return slug + "-" + UUID.randomUUID().toString().substring(0, 6);
    }

    private static List<String> normalizeTags(List<String> tags) {
        if (tags == null) {
            return List.of();
        }
        return tags.stream()
                .filter(Objects::nonNull)
                .map(String::trim)
                .filter(s -> !s.isBlank())
                .distinct()
                .toList();
    }

    private static String normalizeSourceType(String sourceType) {
        if (sourceType == null || sourceType.isBlank()) {
            return "concept";
        }
        return sourceType.trim().toLowerCase(Locale.ROOT);
    }

    private static String normalizeOptionalUrl(String sourceUrl) {
        if (sourceUrl == null || sourceUrl.isBlank()) {
            return null;
        }
        return sourceUrl.trim();
    }

    public record UpdateNeuronCommand(
            String label,
            String title,
            String summary,
            BrainLobe lobe,
            Double x,
            Double y,
            List<String> tags,
            String sourceType,
            String sourceUrl,
            Boolean published,
            EnrichmentStatus enrichmentStatus
    ) {
    }
}
