package com.sanathupadhya.mindpalace.api;

import com.sanathupadhya.mindpalace.domain.BrainLobe;
import com.sanathupadhya.mindpalace.domain.EnrichmentStatus;
import jakarta.validation.constraints.Size;
import java.util.List;

/**
 * Partial update (PATCH) payload for an existing neuron. Omitted/null fields are preserved.
 */
public record UpdateNeuronRequest(
        @Size(max = 64) String label,
        @Size(max = 120) String title,
        @Size(max = 1000) String summary,
        BrainLobe lobe,
        Double x,
        Double y,
        List<String> tags,
        @Size(max = 32) String sourceType,
        @Size(max = 512) String sourceUrl,
        Boolean published,
        EnrichmentStatus enrichmentStatus
) {
}
