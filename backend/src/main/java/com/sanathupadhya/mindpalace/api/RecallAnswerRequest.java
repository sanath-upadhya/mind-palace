package com.sanathupadhya.mindpalace.api;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Request body for submitting a neuron guess to an Active Recall prompt.
 */
public record RecallAnswerRequest(
        @NotBlank @Size(max = 128) String promptId,
        @NotBlank @Size(max = 128) String neuronId
) {
}
