package com.sanathupadhya.mindpalace.ai;

import java.net.http.HttpTimeoutException;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

/**
 * Raised when an AI embedding or threader provider fails (network error, non-2xx response,
 * malformed payload, or missing provider configuration).
 */
public class AiProviderException extends RuntimeException {

    /** Why a provider call failed, as a low-cardinality value for logs and alerts. */
    public enum Reason {
        TIMEOUT,
        UNREACHABLE,
        HTTP_ERROR,
        /** The provider answered, but not with anything usable. */
        BAD_RESPONSE
    }

    private final Reason reason;
    private final Integer httpStatus;

    public AiProviderException(String message) {
        this(message, (Throwable) null);
    }

    public AiProviderException(String message, Throwable cause) {
        super(message, cause);
        this.reason = reasonOf(cause);
        this.httpStatus = httpStatusOf(cause);
    }

    private AiProviderException(String message, Reason reason, Integer httpStatus) {
        super(message);
        this.reason = reason;
        this.httpStatus = httpStatus;
    }

    /** Keeps the failure reason but drops the cause, whose message may contain the API key. */
    static AiProviderException withoutCause(String safeMessage, RestClientException error) {
        return new AiProviderException(safeMessage, reasonOf(error), httpStatusOf(error));
    }

    public Reason reason() {
        return reason;
    }

    /** HTTP status returned by the provider, or {@code null} when it did not answer with an error. */
    public Integer httpStatus() {
        return httpStatus;
    }

    private static Reason reasonOf(Throwable error) {
        if (error instanceof RestClientResponseException) {
            return Reason.HTTP_ERROR;
        }
        if (error instanceof ResourceAccessException) {
            return error.getCause() instanceof HttpTimeoutException ? Reason.TIMEOUT : Reason.UNREACHABLE;
        }
        return Reason.BAD_RESPONSE;
    }

    private static Integer httpStatusOf(Throwable error) {
        return error instanceof RestClientResponseException response ? response.getStatusCode().value() : null;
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
