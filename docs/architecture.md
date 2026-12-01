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
