package com.sanathupadhya.mindpalace.api;

import com.sanathupadhya.mindpalace.observability.LogEvents;
import jakarta.validation.Valid;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Copies browser crashes into the backend log, the only place alerting can see them.
 *
 * <p>Visitors are anonymous, so this endpoint is public. A shared cap per minute stops it from being
 * used to flood the log; reports over the cap are dropped.
 */
@RestController
public class ClientErrorController {

    public static final String PATH = "/api/client-errors";
    static final int MAX_REPORTS_PER_WINDOW = 30;

    private static final Logger log = LoggerFactory.getLogger(ClientErrorController.class);
    private static final Duration WINDOW = Duration.ofMinutes(1);

    private final Clock clock;
    private Instant windowStart = Instant.EPOCH;
    private int reportsInWindow;

    public ClientErrorController(Clock clock) {
        this.clock = clock;
    }

    @PostMapping(PATH)
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void report(@Valid @RequestBody ClientErrorRequest req) {
        int position = nextPositionInWindow();
        if (position > MAX_REPORTS_PER_WINDOW) {
            if (position == MAX_REPORTS_PER_WINDOW + 1) {
                log.atWarn()
                        .addKeyValue(LogEvents.EVENT, LogEvents.CLIENT_ERROR_THROTTLED)
                        .addKeyValue("maxPerMinute", MAX_REPORTS_PER_WINDOW)
                        .log("Too many browser error reports; dropping the rest of this minute");
            }
            return;
        }
        log.atWarn()
                .addKeyValue(LogEvents.EVENT, LogEvents.CLIENT_ERROR)
                .addKeyValue("kind", req.kind())
                .addKeyValue("clientMessage", req.message())
                .addKeyValue("clientStack", req.stack())
                .addKeyValue("failedRequestId", req.requestId())
                .log("Browser reported an error");
    }

    private synchronized int nextPositionInWindow() {
        Instant now = clock.instant();
        if (Duration.between(windowStart, now).compareTo(WINDOW) >= 0) {
            windowStart = now;
            reportsInWindow = 0;
        }
        return ++reportsInWindow;
    }
}
