package com.sanathupadhya.mindpalace.observability;

import com.sanathupadhya.mindpalace.ai.AiProperties;
import com.sanathupadhya.mindpalace.auth.AuthProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationFailedEvent;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.ContextClosedEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * Records start, stop, and failed-start so restart loops and bad deploys are visible in the logs.
 */
@Component
public class ApplicationLifecycleLogger {

    private static final Logger log = LoggerFactory.getLogger(ApplicationLifecycleLogger.class);

    private final AuthProperties authProperties;
    private final AiProperties aiProperties;

    public ApplicationLifecycleLogger(AuthProperties authProperties, AiProperties aiProperties) {
        this.authProperties = authProperties;
        this.aiProperties = aiProperties;
    }

    @EventListener
    public void onReady(ApplicationReadyEvent event) {
        log.atInfo()
                .addKeyValue(LogEvents.EVENT, LogEvents.APP_STARTED)
                .addKeyValue("durationMs", event.getTimeTaken() == null ? -1 : event.getTimeTaken().toMillis())
                .addKeyValue("authEnabled", authProperties.enabled())
                .addKeyValue("embeddingProvider", aiProperties.resolvedEmbeddingMode())
                .addKeyValue("threaderProvider", aiProperties.resolvedThreaderMode())
                .log("Mind Palace backend is ready");
    }

    @EventListener
    public void onStopping(ContextClosedEvent event) {
        log.atInfo()
                .addKeyValue(LogEvents.EVENT, LogEvents.APP_STOPPING)
                .log("Mind Palace backend is stopping");
    }

    /** Registered from {@code main} because no beans exist yet when startup fails. */
    public static void onStartFailed(ApplicationFailedEvent event) {
        log.atError()
                .addKeyValue(LogEvents.EVENT, LogEvents.APP_START_FAILED)
                .addKeyValue("errorType", event.getException().getClass().getSimpleName())
                .setCause(event.getException())
                .log("Mind Palace backend failed to start");
    }
}
