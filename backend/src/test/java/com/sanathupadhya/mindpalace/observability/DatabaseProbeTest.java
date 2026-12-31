package com.sanathupadhya.mindpalace.observability;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import org.junit.jupiter.api.Test;
import org.springframework.jdbc.CannotGetJdbcConnectionException;
import org.springframework.jdbc.core.JdbcTemplate;

class DatabaseProbeTest {

    @Test
    void logsEveryFailedProbeThenOneRecoveryAndStaysSilentWhileHealthy() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        when(jdbc.queryForObject("SELECT 1", Integer.class))
                .thenReturn(1)
                .thenThrow(new CannotGetJdbcConnectionException("refused"))
                .thenThrow(new CannotGetJdbcConnectionException("refused"))
                .thenReturn(1);
        DatabaseProbe probe = new DatabaseProbe(jdbc);

        try (LogCapture logs = new LogCapture(DatabaseProbe.class)) {
            for (int i = 0; i < 5; i++) {
                probe.probe();
            }

            assertThat(logs.withEvent(LogEvents.DB_UNAVAILABLE))
                    .extracting(line -> LogCapture.fields(line).get("consecutiveFailures"))
                    .containsExactly("1", "2");
            assertThat(LogCapture.fields(logs.single(LogEvents.DB_RECOVERED)))
                    .containsEntry("failedProbes", "2");
        }
    }
}
