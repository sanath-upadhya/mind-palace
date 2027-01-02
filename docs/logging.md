# Logging

Production logs are one JSON object per line. Alert rules should match on the `event` field, not on message text: event names are a contract, messages can be reworded.

When you add, rename, or remove an event, update this file in the same change. Backend names live in [`LogEvents.java`](../backend/src/main/java/com/sanathupadhya/mindpalace/observability/LogEvents.java).

## Where the logs are

| `service` | Source | Read it with |
|---|---|---|
| `mind-palace-backend` | Spring Boot, including browser crash reports | `docker compose -f docker-compose.prod.yml logs --no-log-prefix backend` |
| `mind-palace-web` | nginx access log | `docker compose -f docker-compose.prod.yml logs --no-log-prefix web` |
| `mind-palace-deploy` | `deploy/auto-deploy.sh` | `journalctl -u mind-palace-deploy -o cat` |
| `mind-palace-backup` | `deploy/backup/` (with `docker-compose.backup.yml`) | `docker compose logs --no-log-prefix backup` |

Some lines are not JSON: PostgreSQL's own log, nginx's error log and startup output, and Docker's output during a deploy. Alert tooling should skip lines that do not parse.

Local runs (`mvn spring-boot:run`) stay human-readable. Set `LOGGING_STRUCTURED_FORMAT_CONSOLE=logstash` to see the production format.

## Common fields

| Field | Meaning |
|---|---|
| `@timestamp`, `level`, `service`, `message` | On every JSON line |
| `event` | On every line this project writes. Framework lines (Spring, Tomcat, Hikari) do not have it |
| `requestId` | Same value in the nginx line, every backend line for that request, and the `X-Request-Id` response header |
| `errorType`, `stack_trace` | Exception class and stack, on backend failures |

**Levels:** `ERROR` means something is broken. `WARN` means one operation failed or looks suspicious, so alert on repetition. `INFO` is normal activity.

Count events rather than `ERROR` lines. One failed request can produce several: the backend event, Tomcat's own line, and the nginx line.

## Events

### Backend: availability
| Event | Level | When | Extra fields |
|---|---|---|---|
| `app.started` | INFO | Ready to serve | `durationMs`, `authEnabled`, `embeddingProvider`, `threaderProvider` |
| `app.start_failed` | ERROR | Startup aborted | `errorType` |
| `app.stopping` | INFO | Clean shutdown. Missing before an `app.started` means the process was killed or crashed | |
| `db.unavailable` | ERROR | PostgreSQL unreachable or connection pool exhausted, found by a request or by the once-a-minute probe | `consecutiveFailures` (probe only) |
| `db.recovered` | INFO | The probe succeeded after failing | `failedProbes` |
| `seed.completed` | INFO | An empty database was seeded. In production this means the data volume was empty | `neurons`, `synapses`, `recallPrompts` |

### Backend: requests
| Event | Level | When | Extra fields |
|---|---|---|---|
| `http.request.completed` | INFO, WARN on 5xx | Every request. Successful health checks are DEBUG, so hidden | `method`, `route`, `path`, `status`, `durationMs` |
| `http.request.slow` | WARN | Replaces the line above when a request takes 3 s or more (`MINDPALACE_SLOW_REQUEST_MS`). Enrichment is exempt | same |
| `http.request.failed` | ERROR | Unhandled exception, i.e. a bug | `method`, `route`, `errorType` |
| `http.request.rejected` | INFO | A 400, 404, or 409 from application code. `origin` is the code that threw | `status`, `errorType`, `origin` |

### Backend: owner sign-in
| Event | Level | When | Extra fields |
|---|---|---|---|
| `auth.token.invalid` | WARN | A wrong owner token was sent to any endpoint | `method`, `blocked` |
| `auth.token.missing` | INFO | An owner-only endpoint was called without a token | `method` |
| `auth.config.invalid` | ERROR | Auth is on but no owner token is set | |

### Backend: AI enrichment
| Event | Level | When | Extra fields |
|---|---|---|---|
| `ai.config.invalid` | ERROR | `api` mode without `AI_API_KEY` | |
| `ai.call.completed` | INFO | Provider answered | `operation` (`embedding`, `threading`), `provider`, `neuronId`, `durationMs` |
| `ai.call.failed` | WARN | Provider call failed | as above plus `reason` (`TIMEOUT`, `UNREACHABLE`, `HTTP_ERROR`, `BAD_RESPONSE`), `providerStatus` |
| `enrichment.neuron.completed` | INFO | Neuron is `READY` | `neuronId`, `candidates`, `proposalsReceived`, `synapsesCreated` |
| `enrichment.neuron.failed` | WARN, ERROR if not the provider's fault | Neuron stays `PENDING` | `neuronId`, `trigger` (`capture`, `batch`), `errorType` |
| `enrichment.batch.completed` | INFO, WARN if any failed | Batch finished | `attempted`, `enriched`, `failed`, `stillPending`, `synapsesCreated` |
| `enrichment.batch.failed` | ERROR | Every neuron in the batch failed | `attempted`, `failed` |

### Backend: content changes
`neuron.created`, `neuron.updated`, `neuron.deleted`, `synapse.created`, `synapse.deleted`, `recall.prompt.created`, and `recall.prompt.deleted` are INFO, carry IDs only, and are written after the change is committed.

### Browser
Browsers post crashes to `POST /api/client-errors`, and the backend logs them. The endpoint is public because visitors are anonymous, so treat its contents as unverified. It accepts 30 reports a minute in total.

| Event | Level | When | Extra fields |
|---|---|---|---|
| `client.error` | WARN | A crash the server could not see | `kind` (`RENDER_CRASH`, `UNCAUGHT_ERROR`, `UNHANDLED_REJECTION`, `WEBGL_INIT_FAILED`, `INVALID_API_RESPONSE`), `clientMessage`, `clientStack`, `failedRequestId` |
| `client.error.throttled` | WARN | The cap was reached; the rest of that minute is dropped | `maxPerMinute` |

Failed API calls appear only in the browser console, because the server already logged the ones it answered.

### Web (nginx)
`web.access` covers every request except successful probes of `/health` and all of `/healthz`. It is INFO, or ERROR on a 5xx. Fields: `requestId`, `method`, `path`, `status`, `durationSeconds`, `upstreamStatus`, `bytesSent`, `clientIp`, `userAgent`. On an `/api/` path, a 502 or 504 with no backend line for the same `requestId` means the backend is down.

### Deploy
| Event | Level | When |
|---|---|---|
| `deploy.started`, `deploy.succeeded` | INFO | A new release was found / is healthy |
| `deploy.already_running` | INFO | Another run holds the lock |
| `deploy.pull_failed` | ERROR | The registry could not be reached |
| `deploy.failed` | ERROR | The release did not start or failed health checks |
| `deploy.rollback_started`, `deploy.rollback_succeeded` | WARN | The previous version is being / was restored |
| `deploy.rollback_failed` | ERROR | **The site is probably down** |
| `deploy.rollback_unavailable` | WARN | This deploy has no version to fall back to |
| `deploy.release_blocked` | WARN | Repeats every 5 minutes until a fixed release is pushed |
| `deploy.interrupted`, `deploy.config_invalid` | ERROR | The run was stopped midway / the app directory, a required secret in `.env`, or OpenBao's copy of the secrets is missing |
| `deploy.backup_failed` | ERROR | The backup before a deploy failed, so nothing was deployed |

A run that finds nothing new logs nothing.

### Backup
| Event | Level | When |
|---|---|---|
| `backup_scheduled` | INFO | The backup service started (fields `at`, `remote`) |
| `backup_written`, `backup_copied`, `backup_done` | INFO | A backup was written / copied off the machine / finished (`file`, `bytes`, `seconds`, `to`) |
| `backup_pruned` | INFO | An old backup was removed (`file`, `from`) |
| `backup_failed` | ERROR | A backup failed (`step`: password, dump_postgres, encrypt, copy_daily, ...) |
| `backup_retry_scheduled` | WARN | It tries again in an hour |
| `backup_ping_failed`, `backup_prune_failed` | WARN | Healthchecks.io or listing old copies failed; the backup itself worked |

## Suggested alerts

Thresholds are starting points, not measurements.

| Urgency | Condition |
|---|---|
| Now | `db.unavailable` twice in 3 minutes |
| Now | `app.start_failed`, or `app.started` 3 times in 10 minutes (restart loop) |
| Now | `deploy.rollback_failed` |
| Now | `web.access` with `status` 502 or 504, 5 times in 5 minutes, excluding `/api/enrichment/` paths (there a 502 means the AI provider failed) |
| Soon | any `http.request.failed` |
| Soon | `auth.token.invalid` 10 times in 5 minutes |
| Soon | `deploy.failed`, or `deploy.pull_failed` 3 times in a row |
| Soon | `backup_failed`, or `deploy.backup_failed` |
| Soon | `auth.config.invalid`, `ai.config.invalid`, or `enrichment.batch.failed` |
| Daily digest | `client.error`, `http.request.slow`, `ai.call.failed` |

Logs cannot report that the whole server is down. That needs an outside check of `https://mind.sanathupadhya.com/api/health`, which only shows that the backend is running, not that the database is.

## What must not be logged

- Owner tokens, API keys, or `Authorization` headers.
- Note content: summaries, explanations, recall text, and AI output. Log IDs instead. An ID is derived from the neuron's label, so a private note's ID can hint at its subject.
- Query strings, because they hold the topics visitors type. The one exception is nginx's error log, whose format is fixed and includes the full request line when the backend is unreachable.
