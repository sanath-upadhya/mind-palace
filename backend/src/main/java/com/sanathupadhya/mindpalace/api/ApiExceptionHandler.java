package com.sanathupadhya.mindpalace.api;

import com.sanathupadhya.mindpalace.ai.AiConfigurationException;
import com.sanathupadhya.mindpalace.ai.AiProviderException;
import com.sanathupadhya.mindpalace.observability.LogEvents;
import com.sanathupadhya.mindpalace.service.ConflictException;
import com.sanathupadhya.mindpalace.service.ResourceNotFoundException;
import java.time.Instant;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/**
 * Translates domain and validation exceptions into consistent JSON HTTP error responses.
 */
@RestControllerAdvice
public class ApiExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(ApiExceptionHandler.class);

    @ExceptionHandler(ResourceNotFoundException.class)
    public ResponseEntity<ApiError> handleNotFound(ResourceNotFoundException ex) {
        logRejected(HttpStatus.NOT_FOUND, ex);
        return build(HttpStatus.NOT_FOUND, ex.getMessage());
    }

    @ExceptionHandler(ConflictException.class)
    public ResponseEntity<ApiError> handleConflict(ConflictException ex) {
        logRejected(HttpStatus.CONFLICT, ex);
        return build(HttpStatus.CONFLICT, ex.getMessage());
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<ApiError> handleBadRequest(IllegalArgumentException ex) {
        logRejected(HttpStatus.BAD_REQUEST, ex);
        return build(HttpStatus.BAD_REQUEST, ex.getMessage());
    }

    @ExceptionHandler(AiConfigurationException.class)
    public ResponseEntity<ApiError> handleAiConfiguration(AiConfigurationException ex) {
        return build(HttpStatus.SERVICE_UNAVAILABLE, ex.getMessage());
    }

    @ExceptionHandler(AiProviderException.class)
    public ResponseEntity<ApiError> handleAiProviderFailure(AiProviderException ex) {
        return build(HttpStatus.BAD_GATEWAY, ex.getMessage());
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ApiError> handleValidation(MethodArgumentNotValidException ex) {
        String message = ex.getBindingResult().getFieldErrors().stream()
                .map(err -> err.getField() + ": " + err.getDefaultMessage())
                .collect(Collectors.joining("; "));
        logRejected(HttpStatus.BAD_REQUEST, ex);
        return build(HttpStatus.BAD_REQUEST, message.isBlank() ? "Validation failed" : message);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<ApiError> handleUnreadableBody(HttpMessageNotReadableException ex) {
        logRejected(HttpStatus.BAD_REQUEST, ex);
        return build(HttpStatus.BAD_REQUEST, "Malformed request body");
    }

    /**
     * Client mistakes stay at INFO. {@code origin} is the code that threw, which exposes a server bug
     * hiding behind a 400 (any {@link IllegalArgumentException} maps to one).
     */
    private static void logRejected(HttpStatus status, Exception ex) {
        StackTraceElement[] stack = ex.getStackTrace();
        log.atInfo()
                .addKeyValue(LogEvents.EVENT, LogEvents.HTTP_REQUEST_REJECTED)
                .addKeyValue("status", status.value())
                .addKeyValue("errorType", ex.getClass().getSimpleName())
                .addKeyValue("origin", stack.length == 0 ? "unknown" : stack[0].toString())
                .log("Rejected request");
    }

    private static ResponseEntity<ApiError> build(HttpStatus status, String message) {
        return ResponseEntity.status(status).body(new ApiError(
                status.value(),
                status.getReasonPhrase(),
                message,
                Instant.now()
        ));
    }

    public record ApiError(int status, String error, String message, Instant timestamp) {
    }
}
