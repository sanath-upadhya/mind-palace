package com.sanathupadhya.mindpalace.auth;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Environment-driven owner authentication configuration.
 *
 * <p>Controlled via {@code MINDPALACE_AUTH_ENABLED} (defaults to {@code false} for local dev)
 * and {@code MINDPALACE_OWNER_TOKEN}.
 */
@ConfigurationProperties(prefix = "mindpalace.auth")
public record AuthProperties(
        boolean enabled,
        String ownerToken
) {
    public AuthProperties {
        ownerToken = ownerToken == null ? "" : ownerToken.trim();
    }

    public boolean hasOwnerToken() {
        return !ownerToken.isBlank();
    }

    @Override
    public String toString() {
        return "AuthProperties[enabled=" + enabled
                + ", ownerToken=" + (hasOwnerToken() ? "[REDACTED]" : "[EMPTY]") + "]";
    }
}
