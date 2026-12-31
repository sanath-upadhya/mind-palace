package com.sanathupadhya.mindpalace.observability;

/**
 * Stable {@code event} names attached to structured log lines.
 *
 * <p>Alert rules match on these names, so treat them as a public contract: when you add, rename, or
 * remove one, update {@code docs/logging.md} in the same change.
 */
public final class LogEvents {

    /** Structured field holding one of the names below. */
    public static final String EVENT = "event";
    /** MDC key (and structured field) correlating every line written while serving one request. */
    public static final String REQUEST_ID = "requestId";

    public static final String APP_STARTED = "app.started";
    public static final String APP_START_FAILED = "app.start_failed";
    public static final String APP_STOPPING = "app.stopping";
    public static final String SEED_COMPLETED = "seed.completed";

    public static final String DB_UNAVAILABLE = "db.unavailable";
    public static final String DB_RECOVERED = "db.recovered";

    public static final String HTTP_REQUEST_COMPLETED = "http.request.completed";
    public static final String HTTP_REQUEST_SLOW = "http.request.slow";
    public static final String HTTP_REQUEST_REJECTED = "http.request.rejected";
    public static final String HTTP_REQUEST_FAILED = "http.request.failed";

    public static final String AUTH_CONFIG_INVALID = "auth.config.invalid";
    public static final String AUTH_TOKEN_INVALID = "auth.token.invalid";
    public static final String AUTH_TOKEN_MISSING = "auth.token.missing";

    public static final String AI_CONFIG_INVALID = "ai.config.invalid";
    public static final String AI_CALL_COMPLETED = "ai.call.completed";
    public static final String AI_CALL_FAILED = "ai.call.failed";

    public static final String ENRICHMENT_NEURON_COMPLETED = "enrichment.neuron.completed";
    public static final String ENRICHMENT_NEURON_FAILED = "enrichment.neuron.failed";
    public static final String ENRICHMENT_BATCH_COMPLETED = "enrichment.batch.completed";
    public static final String ENRICHMENT_BATCH_FAILED = "enrichment.batch.failed";
    public static final String ENRICHMENT_SYNAPSE_DUPLICATE = "enrichment.synapse.duplicate";

    public static final String NEURON_CREATED = "neuron.created";
    public static final String NEURON_UPDATED = "neuron.updated";
    public static final String NEURON_DELETED = "neuron.deleted";
    public static final String SYNAPSE_CREATED = "synapse.created";
    public static final String SYNAPSE_DELETED = "synapse.deleted";
    public static final String RECALL_PROMPT_CREATED = "recall.prompt.created";
    public static final String RECALL_PROMPT_DELETED = "recall.prompt.deleted";

    public static final String CLIENT_ERROR = "client.error";
    public static final String CLIENT_ERROR_THROTTLED = "client.error.throttled";

    private LogEvents() {
    }
}
