package com.sanathupadhya.mindpalace.auth;

import jakarta.servlet.http.HttpServletRequest;

/**
 * Per-request resolved authentication state attached by {@link OwnerAuthFilter}.
 */
public record OwnerAuthContext(
        boolean authEnabled,
        boolean ownerAuthenticated
) {
    public static final String REQUEST_ATTRIBUTE = OwnerAuthContext.class.getName();
    public static final OwnerAuthContext LOCAL_DEV_OWNER = new OwnerAuthContext(false, true);

    public boolean isReadOnlyVisitor() {
        return authEnabled && !ownerAuthenticated;
    }

    public boolean effectivePublishedOnly(boolean requestedPublishedOnly) {
        return isReadOnlyVisitor() || requestedPublishedOnly;
    }

    public static OwnerAuthContext from(HttpServletRequest request) {
        if (request == null) {
            return LOCAL_DEV_OWNER;
        }
        Object attr = request.getAttribute(REQUEST_ATTRIBUTE);
        if (attr instanceof OwnerAuthContext ctx) {
            return ctx;
        }
        return LOCAL_DEV_OWNER;
    }
}
