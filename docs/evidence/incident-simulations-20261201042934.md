# RouteSphere controlled incident simulations

Run at 2026-12-01T04:29:59.051Z against the local synthetic-data stack. This report contains statuses only; no access tokens or user secrets are recorded.

### Incorrect GPS rejection (expected 400)

```json
{
  "status": 400,
  "error": {
    "code": "INVALID_INPUT",
    "message": "GPS event is invalid or too far in the future"
  }
}
```

**Diagnosis:** API coordinate bounds validation rejects latitude outside `[-90, 90]` before service ingestion. No event was accepted. **Regression/prevention:** `tests/phase2-api.test.mjs` covers invalid GPS; retain schema bounds and the separate tracking-service validation.

### Delayed/out-of-order GPS (accepted to history, excluded from projection)

```json
{
  "current": {
    "status": 201,
    "projected": true
  },
  "delayed": {
    "status": 201,
    "projected": false,
    "duplicate": false
  },
  "shipmentId": "cmx4770ob00p1mx01htq8v8wf"
}
```

**Diagnosis:** Events are appended for history, while the current-location projection advances only for a newer `occurredAt`. **Regression/prevention:** the API integration test covers duplicate and late events and asserts the latest projection remains unchanged; preserve the monotonic projection comparison and event idempotency constraints.

### Route service outage and recovery

```json
{
  "outageStatus": 503,
  "outageCode": "ROUTE_UNAVAILABLE",
  "recoveredReady": true
}
```

**Diagnosis:** Route optimization depends on the separate route service; the API translated its connection failure into a bounded 503 instead of committing a route plan. **Recovery:** restarting the route container restored readiness. **Regression/prevention:** route service health checks and API timeout/error mapping remain enabled; add a failure assertion to CI if incident drills are later automated there.

### Worker pause / queue backlog / recovery

```json
{
  "workerStopped": true,
  "assignmentExists": true,
  "waitingJobs": 2,
  "shipmentId": "cmx47767p00pzmx01fonwaw9q",
  "workerRestarted": true,
  "workerRunning": true
}
```

**Diagnosis:** The durable BullMQ queue retained work while its worker was stopped; two jobs waited. **Recovery:** worker restart resumed consumption and a follow-up Redis waiting-list count was 0; all Compose services were running. **Regression/prevention:** keep queue data in Redis persistence, worker restart policy and periodic notification recovery enabled; assert backlog drain in a future automated operations test.

Follow-up command: `docker compose exec -T redis redis-cli LLEN bull:routesphere-events:wait` returned `0`; `docker compose ps --services --status running` listed `api`, `postgres`, `redis`, `routes`, `tracking`, `web`, and `worker`.

### Notification provider outage with retry recovery

```json
{
  "configuredFailures": 3,
  "persistedFailedAttemptsBeforeSuccess": 3,
  "finalStatus": "SENT",
  "totalAttempts": 4,
  "recovered": true,
  "shipmentId": "cmx477anz00qemx012qy4zni3"
}
```

**Diagnosis:** The simulated provider failed the first three send attempts; BullMQ retry/backoff delivered successfully on attempt 4. **Recovery:** persisted notification status was `SENT`. **Regression/prevention:** retain bounded retries, attempt/error persistence, notification requeue endpoint and worker recovery scheduler; the API integration suite checks retry-to-sent behavior.
