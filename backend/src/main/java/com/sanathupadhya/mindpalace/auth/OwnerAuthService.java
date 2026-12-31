package com.sanathupadhya.mindpalace.auth;

import com.sanathupadhya.mindpalace.observability.LogEvents;
import jakarta.servlet.http.HttpServletRequest;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Service;

/**
 * Verifies {@code Authorization: Bearer <token>} headers against {@link AuthProperties}
 * using fixed-width SHA-256 digests and constant-time {@link MessageDigest#isEqual}.
 */
@Service
public class OwnerAuthService {

    private static final Logger log = LoggerFactory.getLogger(OwnerAuthService.class);
    private static final String BEARER_PREFIX = "Bearer ";
    private static final byte[] DUMMY_DIGEST = new byte[32];

    private final AuthProperties authProperties;
    private final byte[] expectedTokenDigest;

    public OwnerAuthService(AuthProperties authProperties) {
        this.authProperties = authProperties;
        if (authProperties.hasOwnerToken()) {
            this.expectedTokenDigest = sha256(authProperties.ownerToken());
        } else {
            this.expectedTokenDigest = null;
            if (authProperties.enabled()) {
                log.atError()
                        .addKeyValue(LogEvents.EVENT, LogEvents.AUTH_CONFIG_INVALID)
                        .log("MINDPALACE_AUTH_ENABLED is true but MINDPALACE_OWNER_TOKEN is blank; "
                                + "all mutating/owner endpoints will reject requests with 401 Unauthorized.");
            }
        }
    }

    public boolean isAuthEnabled() {
        return authProperties.enabled();
    }

    public OwnerAuthContext resolve(HttpServletRequest request) {
        if (!authProperties.enabled()) {
            return OwnerAuthContext.LOCAL_DEV_OWNER;
        }
        String bearer = extractBearerToken(request.getHeader(HttpHeaders.AUTHORIZATION));
        return new OwnerAuthContext(true, isValidOwnerToken(bearer));
    }

    public boolean isValidOwnerToken(String candidate) {
        if (expectedTokenDigest == null || candidate == null || candidate.isBlank()) {
            byte[] candidateDigest = candidate == null ? DUMMY_DIGEST : sha256(candidate);
            MessageDigest.isEqual(DUMMY_DIGEST, candidateDigest);
            return false;
        }
        byte[] candidateDigest = sha256(candidate.trim());
        return MessageDigest.isEqual(expectedTokenDigest, candidateDigest);
    }

    static String extractBearerToken(String authorizationHeader) {
        if (authorizationHeader == null) {
            return null;
        }
        String trimmed = authorizationHeader.trim();
        if (trimmed.length() <= BEARER_PREFIX.length()
                || !trimmed.regionMatches(true, 0, BEARER_PREFIX, 0, BEARER_PREFIX.length())) {
            return null;
        }
        String token = trimmed.substring(BEARER_PREFIX.length()).trim();
        return token.isEmpty() ? null : token;
    }

    private static byte[] sha256(String value) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return digest.digest(value.getBytes(StandardCharsets.UTF_8));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 MessageDigest unavailable", ex);
        }
    }
}
