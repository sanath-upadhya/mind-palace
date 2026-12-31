package com.sanathupadhya.mindpalace.observability;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.slf4j.event.Level;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.HandlerMapping;

/**
 * Assigns each request a correlation ID and writes one completion line per request.
 *
 * <p>Query strings are never logged because they carry the topics visitors type.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class RequestLoggingFilter extends OncePerRequestFilter {

    public static final String REQUEST_ID_HEADER = "X-Request-Id";

    private static final Logger log = LoggerFactory.getLogger(RequestLoggingFilter.class);
    private static final Pattern SAFE_REQUEST_ID = Pattern.compile("[A-Za-z0-9-]{8,64}");
    private static final String HEALTH_PATH = "/api/health";
    /** Enrichment waits on an LLM for up to a minute per call, so duration is not a fault signal there. */
    private static final String ENRICHMENT_PREFIX = "/api/enrichment/";
    private static final int MAX_PATH_LENGTH = 200;

    private final long slowRequestMs;

    public RequestLoggingFilter(@Value("${mindpalace.logging.slow-request-ms:3000}") long slowRequestMs) {
        this.slowRequestMs = slowRequestMs;
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain
    ) throws ServletException, IOException {
        String requestId = resolveRequestId(request.getHeader(REQUEST_ID_HEADER));
        MDC.put(LogEvents.REQUEST_ID, requestId);
        response.setHeader(REQUEST_ID_HEADER, requestId);
        long startNanos = System.nanoTime();
        boolean failed = false;
        try {
            filterChain.doFilter(request, response);
        } catch (ServletException | IOException | RuntimeException | Error ex) {
            failed = true;
            logFailure(request, ex);
            throw ex;
        } finally {
            // The container only turns an escaped exception into a 500 after this filter returns.
            int status = failed ? HttpServletResponse.SC_INTERNAL_SERVER_ERROR : response.getStatus();
            logCompletion(request, status, TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startNanos));
            MDC.remove(LogEvents.REQUEST_ID);
        }
    }

    private static void logFailure(HttpServletRequest request, Throwable error) {
        Throwable cause = error instanceof ServletException && error.getCause() != null
                ? error.getCause()
                : error;
        boolean databaseDown = DatabaseFailures.isUnavailable(cause);
        log.atError()
                .addKeyValue(LogEvents.EVENT,
                        databaseDown ? LogEvents.DB_UNAVAILABLE : LogEvents.HTTP_REQUEST_FAILED)
                .addKeyValue("method", request.getMethod())
                .addKeyValue("route", route(request))
                .addKeyValue("errorType", cause.getClass().getSimpleName())
                .setCause(cause)
                .log(databaseDown
                        ? "Request failed because the database is unavailable"
                        : "Request failed with an unhandled exception");
    }

    private void logCompletion(HttpServletRequest request, int status, long durationMs) {
        String path = request.getRequestURI();
        boolean serverError = status >= 500;
        boolean slow = durationMs >= slowRequestMs && !path.startsWith(ENRICHMENT_PREFIX);

        Level level = Level.INFO;
        if (serverError || slow) {
            level = Level.WARN;
        } else if (HEALTH_PATH.equals(path)) {
            level = Level.DEBUG; // Container health checks hit this every 10 seconds.
        }
        log.atLevel(level)
                .addKeyValue(LogEvents.EVENT,
                        slow ? LogEvents.HTTP_REQUEST_SLOW : LogEvents.HTTP_REQUEST_COMPLETED)
                .addKeyValue("method", request.getMethod())
                .addKeyValue("route", route(request))
                .addKeyValue("path", truncate(path))
                .addKeyValue("status", status)
                .addKeyValue("durationMs", durationMs)
                .log(slow ? "Slow HTTP request" : "HTTP request completed");
    }

    /** Route template such as {@code /api/neurons/{id}}, which groups cleanly in alert queries. */
    private static String route(HttpServletRequest request) {
        Object pattern = request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE);
        return pattern == null ? "unmatched" : pattern.toString();
    }

    private static String resolveRequestId(String inbound) {
        return inbound != null && SAFE_REQUEST_ID.matcher(inbound).matches()
                ? inbound
                : UUID.randomUUID().toString();
    }

    private static String truncate(String path) {
        return path.length() <= MAX_PATH_LENGTH ? path : path.substring(0, MAX_PATH_LENGTH);
    }
}
