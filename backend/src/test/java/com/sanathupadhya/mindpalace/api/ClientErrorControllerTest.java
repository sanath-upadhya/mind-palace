package com.sanathupadhya.mindpalace.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.sanathupadhya.mindpalace.api.ClientErrorRequest.Kind;
import com.sanathupadhya.mindpalace.observability.LogCapture;
import com.sanathupadhya.mindpalace.observability.LogEvents;
import java.time.Clock;
import java.time.Instant;
import org.junit.jupiter.api.Test;

class ClientErrorControllerTest {

    @Test
    void capsReportsPerMinuteAndLogsTheThrottleOnce() {
        Instant start = Instant.parse("2026-01-01T00:00:00Z");
        Clock clock = mock(Clock.class);
        when(clock.instant()).thenReturn(start);
        ClientErrorController controller = new ClientErrorController(clock);
        ClientErrorRequest report = new ClientErrorRequest(Kind.RENDER_CRASH, "boom", null, null);

        try (LogCapture logs = new LogCapture(ClientErrorController.class)) {
            for (int i = 0; i < ClientErrorController.MAX_REPORTS_PER_WINDOW + 5; i++) {
                controller.report(report);
            }
            assertThat(logs.withEvent(LogEvents.CLIENT_ERROR))
                    .hasSize(ClientErrorController.MAX_REPORTS_PER_WINDOW);
            assertThat(logs.withEvent(LogEvents.CLIENT_ERROR_THROTTLED)).hasSize(1);

            when(clock.instant()).thenReturn(start.plusSeconds(60));
            controller.report(report);
            assertThat(logs.withEvent(LogEvents.CLIENT_ERROR))
                    .hasSize(ClientErrorController.MAX_REPORTS_PER_WINDOW + 1);
        }
    }
}
