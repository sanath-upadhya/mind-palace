package com.sanathupadhya.mindpalace.service;

import com.sanathupadhya.mindpalace.ai.AiMode;
import com.sanathupadhya.mindpalace.ai.EmbeddingProvider;
import com.sanathupadhya.mindpalace.ai.ThreaderProvider;
import com.sanathupadhya.mindpalace.data.SeedBrainData;
import com.sanathupadhya.mindpalace.domain.BrainLobe;
import com.sanathupadhya.mindpalace.domain.EnrichmentStatus;
import com.sanathupadhya.mindpalace.domain.FireCascade;
import com.sanathupadhya.mindpalace.domain.Neuron;
import com.sanathupadhya.mindpalace.domain.RecallPrompt;
import com.sanathupadhya.mindpalace.domain.Synapse;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import org.springframework.stereotype.Service;

/**
 * In-memory graph store for PR 1. Will be backed by PostgreSQL + pgvector in PR 2.
 */
@Service
public class BrainStore {

    private final List<Neuron> neurons = new CopyOnWriteArrayList<>(SeedBrainData.neurons());
    private final List<Synapse> synapses = new CopyOnWriteArrayList<>(SeedBrainData.synapses());
    private final List<RecallPrompt> recallPrompts = new CopyOnWriteArrayList<>(SeedBrainData.recallPrompts());
    private final EmbeddingProvider embeddingProvider;
    private final ThreaderProvider threaderProvider;

    public BrainStore(EmbeddingProvider embeddingProvider, ThreaderProvider threaderProvider) {
        this.embeddingProvider = embeddingProvider;
        this.threaderProvider = threaderProvider;
    }

    public List<Neuron> neurons(boolean publishedOnly) {
        if (!publishedOnly) {
            return List.copyOf(neurons);
        }
        return neurons.stream().filter(Neuron::published).toList();
    }

    public List<Synapse> synapses(boolean publishedOnly) {
        if (!publishedOnly) {
            return List.copyOf(synapses);
        }
        List<String> visibleIds = neurons(true).stream().map(Neuron::id).toList();
        return synapses.stream()
                .filter(s -> visibleIds.contains(s.sourceId()) && visibleIds.contains(s.targetId()))
                .toList();
    }

    public List<RecallPrompt> recallPrompts() {
        return List.copyOf(recallPrompts);
    }

    public Optional<FireCascade> fireTopic(String query, boolean publishedOnly) {
        List<Neuron> pool = neurons(publishedOnly);
        return CascadeEngine.resolveTopic(query, pool)
                .map(origin -> CascadeEngine.fire(origin, pool, synapses(publishedOnly)));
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
        String id = generateId(label);
        long sameLobeCount = neurons.stream().filter(n -> n.lobe() == lobe).count();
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
                tags == null ? List.of() : tags,
                (sourceType == null || sourceType.isBlank()) ? "concept" : sourceType.trim().toLowerCase(Locale.ROOT),
                sourceUrl,
                published,
                status
        );
        neurons.add(created);
        return created;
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
        boolean exists = neurons.stream().anyMatch(n -> n.id().equals(slug));
        if (!exists) {
            return slug;
        }
        return slug + "-" + UUID.randomUUID().toString().substring(0, 6);
    }
}
