package com.sanathupadhya.mindpalace.api;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Request body for creating a custom Active Recall prompt.
 */
public record CreateRecallPromptRequest(
        @NotBlank @Size(max = 1000) String prompt,
        @NotBlank @Size(max = 128) String answerNeuronId,
        @NotBlank @Size(max = 500) String hint
) {
}
