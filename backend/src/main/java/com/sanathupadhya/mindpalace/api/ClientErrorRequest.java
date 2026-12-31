package com.sanathupadhya.mindpalace.api;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * Browser error report. Every field is untrusted visitor input and is only ever written to the log.
 */
public record ClientErrorRequest(
        @NotNull Kind kind,
        @Size(max = 300) String message,
        @Size(max = 2000) String stack,
        @Size(max = 64) String requestId
) {
    public enum Kind {
        UNCAUGHT_ERROR,
        UNHANDLED_REJECTION,
        RENDER_CRASH,
        WEBGL_INIT_FAILED,
        INVALID_API_RESPONSE
    }
}
