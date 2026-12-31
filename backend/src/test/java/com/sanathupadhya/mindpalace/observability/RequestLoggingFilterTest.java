package com.sanathupadhya.mindpalace.observability;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.spi.ILoggingEvent;
import jakarta.servlet.ServletException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.MDC;
import org.springframework.jdbc.CannotGetJdbcConnectionException;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.web.servlet.HandlerMapping;

class RequestLoggingFilterTest {

    private final RequestLoggingFilter filter = new RequestLoggingFilter(3000);
    private final MockHttpServletResponse response = new MockHttpServletResponse();
    private LogCapture logs;

    @BeforeEach
    void startCapture() {
        logs = new LogCapture(RequestLoggingFilter.class);
    }

    @AfterEach
    void stopCapture() {
        logs.close();
    }

    @Test
    void logsCompletionWithRouteAndRequestIdButNeverTheQueryString() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/neurons/poker");
        request.setQueryString("topic=private-thought");
        request.addHeader("X-Request-Id", "abcd1234-from-nginx");
        request.setAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE, "/api/neurons/{id}");

        filter.doFilter(request, response, (req, res) ->
                assertThat(MDC.get(LogEvents.REQUEST_ID)).isEqualTo("abcd1234-from-nginx"));

        ILoggingEvent line = logs.single(LogEvents.HTTP_REQUEST_COMPLETED);
        assertThat(line.getLevel()).isEqualTo(Level.INFO);
        assertThat(line.getMDCPropertyMap()).containsEntry("requestId", "abcd1234-from-nginx");
        assertThat(LogCapture.fields(line))
                .containsEntry("route", "/api/neurons/{id}")
                .containsEntry("status", "200");
        assertThat(logs.allText()).doesNotContain("private-thought");
        assertThat(response.getHeader("X-Request-Id")).isEqualTo("abcd1234-from-nginx");
        assertThat(MDC.get(LogEvents.REQUEST_ID)).isNull();
    }

    @Test
    void replacesUnsafeInboundRequestIds() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/brain");
        request.addHeader("X-Request-Id", "bad id\n{\"level\":\"ERROR\"}");

        filter.doFilter(request, response, (req, res) -> { });

        assertThat(response.getHeader("X-Request-Id")).matches("[0-9a-f-]{36}");
    }

    @Test
    void reportsEscapedExceptionsAsFailedWithStatus500AndRethrows() {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/brain");
        ServletException wrapped = new ServletException(new IllegalStateException("boom"));

        assertThatThrownBy(() -> filter.doFilter(request, response, (req, res) -> {
            throw wrapped;
        })).isSameAs(wrapped);

        ILoggingEvent failure = logs.single(LogEvents.HTTP_REQUEST_FAILED);
        assertThat(failure.getLevel()).isEqualTo(Level.ERROR);
        assertThat(LogCapture.fields(failure)).containsEntry("errorType", "IllegalStateException");
        assertThat(failure.getThrowableProxy().getMessage()).isEqualTo("boom");
        ILoggingEvent completion = logs.single(LogEvents.HTTP_REQUEST_COMPLETED);
        assertThat(completion.getLevel()).isEqualTo(Level.WARN);
        assertThat(LogCapture.fields(completion)).containsEntry("status", "500");
    }

    @Test
    void namesDatabaseOutagesSeparatelyFromBugs() {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/brain");

        assertThatThrownBy(() -> filter.doFilter(request, response, (req, res) -> {
            throw new ServletException(new CannotGetJdbcConnectionException("refused"));
        })).isInstanceOf(ServletException.class);

        assertThat(logs.withEvent(LogEvents.DB_UNAVAILABLE)).hasSize(1);
        assertThat(logs.withEvent(LogEvents.HTTP_REQUEST_FAILED)).isEmpty();
    }

    @Test
    void flagsSlowRequestsExceptEnrichmentAndKeepsHealthChecksQuiet() throws Exception {
        RequestLoggingFilter everythingIsSlow = new RequestLoggingFilter(0);
        everythingIsSlow.doFilter(new MockHttpServletRequest("GET", "/api/brain"), response, (req, res) -> { });
        everythingIsSlow.doFilter(
                new MockHttpServletRequest("POST", "/api/enrichment/run"), response, (req, res) -> { });
        filter.doFilter(new MockHttpServletRequest("GET", "/api/health"), response, (req, res) -> { });

        assertThat(logs.single(LogEvents.HTTP_REQUEST_SLOW).getLevel()).isEqualTo(Level.WARN);
        assertThat(logs.withEvent(LogEvents.HTTP_REQUEST_COMPLETED))
                .extracting(ILoggingEvent::getLevel)
                .containsExactly(Level.INFO, Level.DEBUG);
    }
}
