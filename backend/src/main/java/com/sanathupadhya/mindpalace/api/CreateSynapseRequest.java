package com.sanathupadhya.mindpalace.api;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * Request body for manually wiring an undirected weighted synapse between two neurons.
 */
public record CreateSynapseRequest(
        @NotBlank @Size(max = 128) String sourceId,
        @NotBlank @Size(max = 128) String targetId,
        @NotNull @DecimalMin(value = "0.0", inclusive = false) @DecimalMax("1.0") Double weight,
        @NotBlank @Size(max = 32) String kind,
        @NotBlank @Size(max = 500) String explanation
) {
}
