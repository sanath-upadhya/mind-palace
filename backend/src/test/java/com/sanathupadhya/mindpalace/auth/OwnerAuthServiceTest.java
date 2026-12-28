package com.sanathupadhya.mindpalace.auth;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.mock.web.MockHttpServletRequest;

class OwnerAuthServiceTest {

    @Test
    void authPropertiesRedactsTokenInToString() {
        AuthProperties configured = new AuthProperties(true, "super-secret-token");
        assertThat(configured.toString())
                .contains("enabled=true")
                .contains("[REDACTED]")
                .doesNotContain("super-secret-token");

        AuthProperties empty = new AuthProperties(false, "   ");
        assertThat(empty.hasOwnerToken()).isFalse();
        assertThat(empty.toString()).contains("[EMPTY]");
    }

    @Test
    void disabledAuthGrantsLocalDevOwnerContextWithoutToken() {
        OwnerAuthService service = new OwnerAuthService(new AuthProperties(false, ""));
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/neurons");

        OwnerAuthContext context = service.resolve(request);
        assertThat(context.authEnabled()).isFalse();
        assertThat(context.ownerAuthenticated()).isTrue();
        assertThat(context.isReadOnlyVisitor()).isFalse();
        assertThat(context.effectivePublishedOnly(false)).isFalse();
        assertThat(context.effectivePublishedOnly(true)).isTrue();
    }

    @Test
    void enabledAuthVerifiesBearerTokenInConstantTimeAndFailsClosedWhenUnconfigured() {
        OwnerAuthService service = new OwnerAuthService(new AuthProperties(true, "owner-secret-xyz"));

        MockHttpServletRequest unauthenticated = new MockHttpServletRequest("GET", "/api/brain");
        OwnerAuthContext anonCtx = service.resolve(unauthenticated);
        assertThat(anonCtx.authEnabled()).isTrue();
        assertThat(anonCtx.ownerAuthenticated()).isFalse();
        assertThat(anonCtx.isReadOnlyVisitor()).isTrue();
        assertThat(anonCtx.effectivePublishedOnly(false)).isTrue();

        MockHttpServletRequest wrongScheme = new MockHttpServletRequest("POST", "/api/neurons");
        wrongScheme.addHeader(HttpHeaders.AUTHORIZATION, "Basic owner-secret-xyz");
        assertThat(service.resolve(wrongScheme).ownerAuthenticated()).isFalse();

        MockHttpServletRequest wrongToken = new MockHttpServletRequest("POST", "/api/neurons");
        wrongToken.addHeader(HttpHeaders.AUTHORIZATION, "Bearer owner-secret-xy");
        assertThat(service.resolve(wrongToken).ownerAuthenticated()).isFalse();

        MockHttpServletRequest validLowerScheme = new MockHttpServletRequest("POST", "/api/neurons");
        validLowerScheme.addHeader(HttpHeaders.AUTHORIZATION, "bearer   owner-secret-xyz  ");
        OwnerAuthContext ownerCtx = service.resolve(validLowerScheme);
        assertThat(ownerCtx.authEnabled()).isTrue();
        assertThat(ownerCtx.ownerAuthenticated()).isTrue();
        assertThat(ownerCtx.isReadOnlyVisitor()).isFalse();
        assertThat(ownerCtx.effectivePublishedOnly(false)).isFalse();

        // Fail-closed when auth is enabled without a configured token
        OwnerAuthService unconfigured = new OwnerAuthService(new AuthProperties(true, ""));
        MockHttpServletRequest blankAttempt = new MockHttpServletRequest("POST", "/api/neurons");
        blankAttempt.addHeader(HttpHeaders.AUTHORIZATION, "Bearer ");
        assertThat(unconfigured.resolve(blankAttempt).ownerAuthenticated()).isFalse();
        assertThat(unconfigured.isValidOwnerToken("")).isFalse();
        assertThat(unconfigured.isValidOwnerToken("anything")).isFalse();
    }
}
