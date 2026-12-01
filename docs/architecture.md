# RouteSphere architecture and operational boundaries

- Express owns identity, shipment/dispatch entities, PostgreSQL transactions, authorization and durable queue submission.
- PostgreSQL is the source of truth, including append-only GPS event history; Redis transports BullMQ jobs and is not authoritative.
- FastAPI tracking validates/derives location metrics; route optimization is stateless. Neither service owns business records.
- Next.js is a role-oriented client; it never authorizes access by itself.
- Caddy is the only planned public production ingress. Database, Redis, worker and Python services remain private in production. The Compose mapping currently binds development ports to loopback; production exposure and DNS are not configured.

## Data flow and failure boundaries

The browser sends role-scoped requests to Express. Express authenticates and authorizes each request, stores business state in PostgreSQL, and enqueues notification work in Redis/BullMQ. The worker retries transient mock-provider failures with exponential backoff and persists attempts and delivery state. The tracking service validates GPS coordinates and event ordering; PostgreSQL retains the event history and latest accepted projection. The route service is stateless and returns a feasibility-aware greedy sequence with explicit infeasible stops. ETA and distance are approximations, not traffic-aware navigation.

POD and shipping-label records are synthetic metadata; no public object-storage provider is configured. Backups use `backup.ps1`; restore is restricted to a new `routesphere_restore_*` database. Caddy's production profile is prepared but needs a real DNS name and reachable host before HTTPS can be verified. No cloud deployment is currently claimed.

## API and operator references

- API contract: `docs/openapi.yaml` (OpenAPI 3.1).
- Importable requests: `docs/RouteSphere.postman_collection.json` (replace demo password before use).
- Setup, seeded synthetic roles, checks and local URLs: `README.md`.
- Runtime evidence and blockers: `PROJECT_STATUS.md`.

## Webhook contract

POST `/api/v1/webhooks/{provider}` with `X-RouteSphere-Event-Id`, Unix-seconds `X-RouteSphere-Timestamp`, and `X-RouteSphere-Signature: sha256=<hex>`. Compute HMAC-SHA256 over the exact raw request bytes prefixed by `<timestamp>.`, using `WEBHOOK_HMAC_SECRET`. Requests outside the five-minute window, malformed headers, or signature mismatches are rejected. `(provider,eventId)` is unique in PostgreSQL, so replay returns HTTP 409. The endpoint stores signed JSON metadata and does not apply arbitrary provider payloads to shipment state.

## Data relationships

```mermaid
erDiagram
  USER ||--o{ REFRESH_TOKEN : owns
  USER ||--o{ SHIPMENT : customer
  USER ||--o{ ASSIGNMENT : driver
  USER ||--o{ PROOF_OF_DELIVERY : uploads
  WAREHOUSE ||--o{ USER : staffs
  WAREHOUSE ||--o{ SHIPMENT : handles
  WAREHOUSE ||--o{ WAREHOUSE_EVENT : records
  VEHICLE ||--o{ ASSIGNMENT : serves
  SHIPMENT ||--o{ STOP : contains
  SHIPMENT ||--o{ ASSIGNMENT : assigned
  SHIPMENT ||--o{ GPS_EVENT : records
  SHIPMENT ||--o| GPS_PROJECTION : projects
  SHIPMENT ||--o{ STATUS_TRANSITION : changes
  SHIPMENT ||--o{ POD : proves
  SHIPMENT ||--o{ NOTIFICATION : notifies
  SHIPMENT ||--o{ WAREHOUSE_EVENT : handles
  SHIPMENT ||--o{ PROVIDER_ARTIFACT : labels
  VEHICLE ||--o{ MAINTENANCE : services
  SHIPMENT ||--o{ ROUTE_PLAN : plans
  VEHICLE ||--o{ ROUTE_PLAN : routes
  USER { string id PK; string email; string role }
  REFRESH_TOKEN { string id PK; string userId FK; datetime expiresAt; datetime revokedAt }
  WAREHOUSE { string id PK; string code UK; string name }
  SHIPMENT { string id PK; string reference UK; string customerId FK; string warehouseId FK; string status }
  STOP { string id PK; string shipmentId FK; int sequence; float latitude; float longitude }
  ASSIGNMENT { string id PK; string shipmentId FK; string driverId FK; string vehicleId FK; boolean active }
  GPS_EVENT { string id PK; string shipmentId FK; string eventId UK; datetime occurredAt }
  GPS_PROJECTION { string shipmentId PK; float latitude; float longitude; datetime occurredAt }
  STATUS_TRANSITION { string id PK; string shipmentId FK; string idempotencyKey UK }
  PROOF_OF_DELIVERY { string id PK; string shipmentId FK; string uploadedById FK; string storageKey }
  MAINTENANCE { string id PK; string vehicleId FK; string shipmentId FK; datetime dueAt }
  WAREHOUSE_EVENT { string id PK; string shipmentId FK; string warehouseId FK; string idempotencyKey UK }
  NOTIFICATION { string id PK; string shipmentId FK; string status; string idempotencyKey UK }
  PROVIDER_ARTIFACT { string id PK; string shipmentId FK; string reference UK }
  ROUTE_PLAN { string id PK; string shipmentId FK; string vehicleId FK; float distanceKm }
  WEBHOOK_EVENT { string id PK; string provider; string eventId; string payloadHash }
```

## Request/data flow

```mermaid
sequenceDiagram
  actor Operator
  participant Web as Next.js dashboard
  participant API as Express API
  participant DB as PostgreSQL
  participant Route as FastAPI route service
  participant Track as FastAPI tracking service
  participant Queue as Redis/BullMQ
  participant Worker
  Operator->>Web: role action
  Web->>API: authenticated REST request
  API->>API: authenticate and enforce role/resource scope
  opt Dispatch/route request
    API->>Route: route feasibility / optimization
    Route-->>API: sequence, distance and feasibility
  end
  opt GPS event or ETA request
    API->>Track: validate GPS event or estimate ETA
    Track-->>API: validation or ETA result
  end
  API->>DB: persist authorized event / domain transaction
  API->>Queue: enqueue durable notification/event
  Worker->>Queue: consume with retry/backoff
  Worker->>DB: persist attempt and delivery state
  API-->>Web: scoped response
```

The dispatcher map is inline SVG rendered from shipment stop coordinates and the latest accepted GPS projections. It is a synthetic-coordinate overview, not a road-tile map or turn-by-turn navigation layer.

## API module layout

`services/api/src/server.ts` only composes the Express app: security middleware, request-id correlation, docs and webhook routers, health probes, the domain route modules and the error handler. Shared clients and fail-fast cloud configuration live in `context.ts`; request helpers (async wrapper, JWT authentication, role guard, resource-scoped shipment access, bounded service calls, `X-Request-Id`, Prisma error mapping to 404/409) live in `http.ts`. Domain routes are in `src/routes/`: `auth`, `shipments` (CRUD, stops, atomic assignment, lifecycle, proof of delivery), `fleet` (drivers, vehicles, maintenance, analytics), `tracking` (route optimization, GPS ingest/projection/history, ETA), `warehouse` and `integrations` (offline provider simulations, notification retry). Every error response carries `error.code`, `error.message` and `error.requestId`; the same id is returned in the `X-Request-Id` header and written to structured error logs.
