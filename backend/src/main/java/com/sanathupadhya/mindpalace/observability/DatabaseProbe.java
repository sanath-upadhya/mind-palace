package com.sanathupadhya.mindpalace.observability;

import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Checks PostgreSQL every minute, because {@code /api/health} does not touch the database and an
 * outage would otherwise stay silent until the next visitor arrives.
 */
@Component
public class DatabaseProbe {

    private static final Logger log = LoggerFactory.getLogger(DatabaseProbe.class);

    private final JdbcTemplate jdbcTemplate;
    private int consecutiveFailures;

    public DatabaseProbe(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    @Scheduled(
            initialDelayString = "${mindpalace.logging.db-probe-seconds:60}",
            fixedDelayString = "${mindpalace.logging.db-probe-seconds:60}",
            timeUnit = TimeUnit.SECONDS
    )
    public synchronized void probe() {
        try {
            jdbcTemplate.queryForObject("SELECT 1", Integer.class);
        } catch (DataAccessException ex) {
            consecutiveFailures++;
            log.atError()
                    .addKeyValue(LogEvents.EVENT, LogEvents.DB_UNAVAILABLE)
                    .addKeyValue("consecutiveFailures", consecutiveFailures)
                    .addKeyValue("errorType", ex.getClass().getSimpleName())
                    .setCause(ex)
                    .log("Database probe failed");
            return;
        }
        if (consecutiveFailures > 0) {
            log.atInfo()
                    .addKeyValue(LogEvents.EVENT, LogEvents.DB_RECOVERED)
                    .addKeyValue("failedProbes", consecutiveFailures)
                    .log("Database is reachable again");
            consecutiveFailures = 0;
        }
    }
}
