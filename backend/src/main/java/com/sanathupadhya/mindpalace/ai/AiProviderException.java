package com.sanathupadhya.mindpalace.ai;

/**
 * Raised when an AI embedding or threader provider fails (network error, non-2xx response,
 * malformed payload, or missing provider configuration).
 */
public class AiProviderException extends RuntimeException {

    public AiProviderException(String message) {
        super(message);
    }

    public AiProviderException(String message, Throwable cause) {
        super(message, cause);
    }

    /**
     * Replaces any occurrence of a secret key in an error string so API keys are never logged or returned.
     */
    public static String redactSecret(String text, String secret) {
        if (text == null || text.isEmpty()) {
            return "";
        }
        if (secret == null || secret.isBlank()) {
            return text;
        }
        return text.replace(secret, "[REDACTED]");
    }
}
