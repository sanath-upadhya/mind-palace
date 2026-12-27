package com.sanathupadhya.mindpalace.api;

import com.sanathupadhya.mindpalace.domain.BrainLobe;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;

/**
 * Request body for capturing a new neuron into the Mind Palace.
 */
public record CreateNeuronRequest(
        @NotBlank @Size(max = 64) String label,
        @Size(max = 120) String title,
        @NotBlank @Size(max = 1000) String summary,
        @NotNull BrainLobe lobe,
        List<String> tags,
        @Size(max = 32) String sourceType,
        @Size(max = 512) String sourceUrl,
        boolean published
) {
}
