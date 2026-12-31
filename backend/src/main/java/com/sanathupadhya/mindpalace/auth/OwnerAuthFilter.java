package com.sanathupadhya.mindpalace.auth;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sanathupadhya.mindpalace.api.ApiExceptionHandler.ApiError;
import com.sanathupadhya.mindpalace.api.ClientErrorController;
import com.sanathupadhya.mindpalace.observability.LogEvents;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Enforces owner Bearer-token authentication on mutating/private endpoints when
 * {@code MINDPALACE_AUTH_ENABLED=true} while allowing public read-only access.
 */
@Component
public class OwnerAuthFilter extends OncePerRequestFilter {

    private static final Logger log = LoggerFactory.getLogger(OwnerAuthFilter.class);

    private final OwnerAuthService ownerAuthService;
    private final ObjectMapper objectMapper;

    public OwnerAuthFilter(OwnerAuthService ownerAuthService, ObjectMapper objectMapper) {
        this.ownerAuthService = ownerAuthService;
        this.objectMapper = objectMapper;
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain
    ) throws ServletException, IOException {
        OwnerAuthContext context = ownerAuthService.resolve(request);
        request.setAttribute(OwnerAuthContext.REQUEST_ATTRIBUTE, context);

        boolean blocked = context.isReadOnlyVisitor() && requiresOwnerToken(request);
        if (context.isReadOnlyVisitor()) {
            logUnauthenticated(request, blocked);
        }
        if (blocked) {
            writeUnauthorized(response);
            return;
        }

        filterChain.doFilter(request, response);
    }

    /**
     * A wrong token is logged on every endpoint, not just blocked ones: {@code GET /api/health} also
     * reveals whether a token is valid, so guessing would otherwise go unseen there.
     */
    private static void logUnauthenticated(HttpServletRequest request, boolean blocked) {
        boolean tokenPresented =
                OwnerAuthService.extractBearerToken(request.getHeader(HttpHeaders.AUTHORIZATION)) != null;
        if (tokenPresented) {
            log.atWarn()
                    .addKeyValue(LogEvents.EVENT, LogEvents.AUTH_TOKEN_INVALID)
                    .addKeyValue("method", request.getMethod())
                    .addKeyValue("blocked", blocked)
                    .log("Request presented an invalid owner token");
        } else if (blocked) {
            log.atInfo()
                    .addKeyValue(LogEvents.EVENT, LogEvents.AUTH_TOKEN_MISSING)
                    .addKeyValue("method", request.getMethod())
                    .log("Blocked an owner-only request without a token");
        }
    }

    static boolean requiresOwnerToken(HttpServletRequest request) {
        String method = request.getMethod();
        if ("OPTIONS".equalsIgnoreCase(method)) {
            return false;
        }

        String path = normalizePath(request);
        if ("/api/auth/verify".equals(path)) {
            return true;
        }
        if ("/api/enrichment".equals(path) || path.startsWith("/api/enrichment/")) {
            return true;
        }
        if ("POST".equalsIgnoreCase(method)
                && ("/api/recall/answer".equals(path) || ClientErrorController.PATH.equals(path))) {
            return false;
        }
        if ("/api".equals(path) || path.startsWith("/api/")) {
            return !"GET".equalsIgnoreCase(method) && !"HEAD".equalsIgnoreCase(method);
        }
        return false;
    }

    private static String normalizePath(HttpServletRequest request) {
        String contextPath = request.getContextPath();
        String uri = request.getRequestURI();
        String path = (contextPath != null && !contextPath.isEmpty() && uri.startsWith(contextPath))
                ? uri.substring(contextPath.length())
                : uri;
        if (path.length() > 1 && path.endsWith("/")) {
            path = path.substring(0, path.length() - 1);
        }
        return path;
    }

    private void writeUnauthorized(HttpServletResponse response) throws IOException {
        response.setStatus(HttpStatus.UNAUTHORIZED.value());
        response.setHeader(HttpHeaders.WWW_AUTHENTICATE, "Bearer realm=\"mind-palace\"");
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());

        ApiError error = new ApiError(
                HttpStatus.UNAUTHORIZED.value(),
                HttpStatus.UNAUTHORIZED.getReasonPhrase(),
                "Owner authentication required",
                Instant.now()
        );
        objectMapper.writeValue(response.getWriter(), error);
    }
}
