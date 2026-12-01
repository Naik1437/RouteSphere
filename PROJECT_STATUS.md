# RouteSphere Project 10 — current status

Updated 2026-12-01. This record supersedes stale Phase 1 environment claims below in prior history; source assessment remains authoritative and acceptance is not claimed complete.

## Implemented

- Five role API-backed dashboards at `apps/web/app/page.tsx`: dispatcher shipment creation/assignment/route/label operations; driver GPS/POD/delivery; warehouse ordered receiving actions; customer tracking/ETA; fleet vehicle operations. Express enforces role/resource scope.
- Persistent Express/Prisma/PostgreSQL operations across shipments, stops, assignment, drivers, vehicles, maintenance, warehouses, status, POD, GPS history/projection, ETA, analytics, route plans, notifications, and provider artifacts. Additive migration: `services/api/prisma/migrations/20261201010000_phase2/migration.sql`.
- Separate authenticated FastAPI route and tracking services; BullMQ worker with delayed shipment detection, notification retry and recovery; offline provider mocks and failure toggles.
- OpenAPI contract at `docs/openapi.yaml`; Caddy HTTPS profile configured for same-origin API routing. Safe backup/restore scripts: `backup.ps1`, `restore-to-new-db.ps1`; restore is restricted to a new `routesphere_restore_*` database.

## Actual verification on 2026-12-01

- `npm.cmd run build`: passed; Next.js, API TypeScript and worker TypeScript builds passed.
- Docker builds: API, worker, web, routes and tracking images built; web container rebuilt and running.
- `node --test tests/phase2-api.test.mjs`: 3 passed, 0 failed. Tests cover all five seeded role logins, customer isolation, actual concurrent assignment race, GPS invalid/duplicate/late behavior and history protection, POD-before-delivery, lifecycle transitions and notification requeue.
- Route tests: `python -m pytest -q`, 6 passed. Tracking tests: `python -m pytest -q`, 6 passed. One upstream Starlette/AnyIO deprecation warning per Python suite. Bare `pytest` first failed test collection because of launcher import path; `python -m pytest` is the verified invocation.
- `npx prisma migrate status`: two migrations found; database schema up to date. API startup applies migrations. `npm run db:seed` completed. Existing Postgres and Redis volumes were preserved; no reset was performed.
- Backup created at ignored `backups/routesphere-20261201-075838.dump` (53,356 bytes); restored to new database `routesphere_restore_20261201075839`. Restore database has 17 public tables. Live DB remains intact.
- Runtime: Postgres/Redis and API/routes/tracking healthy; web HTTP 200; worker running. URLs: web `http://localhost:3010`, API `http://localhost:4010`, tracking `http://localhost:8010`, routes `http://localhost:8011`.

## Remaining mandatory gaps and blockers

- No public cloud/HTTPS deployment. No confirmed OCI tenancy/free capacity, public DNS/domain, or deploy host; cloud provisioning was not attempted and spend is ₹0.
- Caddy config is prepared but no certificate/DNS/reverse-proxy runtime verification. No browser end-to-end checks of dashboard interactions.
- Assessment-by-assessment A01–A15 acceptance/evidence review remains incomplete. Provider outage recovery and delayed-scan incident simulation were implemented but not independently drilled in this run. OpenAPI YAML has not yet been machine-validated.
- `npm audit --audit-level=high` reports four high findings through pinned Prisma 6 CLI transitive dependencies: `deepmerge-ts <8.0.0` and `effect <=3.22.0`. Prisma 6.19.3 config pins vulnerable versions; compatible clean upgrade was not available without overriding a major dependency. No `--force` upgrade used. Security review remains incomplete.
- GitHub CLI auth is valid, but no RouteSphere remote/repository was configured. Local Git metadata previously denied writes. Local commit/push has not yet been verified.
- No live external maps/geocoding, mail/SMS, or carrier provider; all those integrations are synthetic mocks by design.

No completion, deployment, independent review or A01–A15 acceptance is claimed. No secrets or original company assessment/directive files belong in Git. No cloud spend; no destructive data operation.

## Resume update — 2026-12-01

- Confirmed repository `C:\Users\neele\RouteSphere`, PowerShell and authenticated GitHub access. Compose stack is running: API, routes, tracking, worker, web, PostgreSQL and Redis; original persistent volumes were not changed.
- A targeted credential-pattern scan over project source (excluding dependencies, Git metadata and internal assessment/directive) returned no matches. `.env` and the existing custom-format DB backup are ignored. Original `project 10.docx` and internal execution directive are now explicitly ignored for Git.
- Updated `.github/workflows/ci.yml` to generate Prisma Client, run API integration tests against ephemeral Postgres/Redis with seeded data and API/worker processes, use the verified `python -m pytest` invocation for both Python services, and run lint/build. First CI run failed because generation and DB setup were missing; workflow corrected, rerun pending.
- Expanded `docs/architecture.md` with data flow, failure boundaries, API/Postman pointers and deployment state. `docs/RouteSphere.postman_collection.json` parses as JSON. `docs/openapi.yaml` is present but a YAML/OpenAPI validator was not available locally, so contract validation remains pending.
- Verification this resume: `npm run lint` passed; `npm run build` passed across web/API/worker; `npm run test:integration` passed 3/3 against the existing live local stack; route tests passed 6/6 and tracking tests passed 6/6 inside existing containers (Starlette/AnyIO deprecation warning).
- Secret scan was a targeted credential-pattern scan, not an independently verified Gitleaks run. CI includes Gitleaks but has no remote run yet.
- Security audit: `npm audit --audit-level=high` passes with zero vulnerabilities after pinning compatible safe transitive overrides in root `package.json` and `package-lock.json`: `deepmerge-ts@8.0.2`, `effect@3.22.5`.
- Private GitHub repo `https://github.com/Naik1437/RouteSphere` exists. Commits `887d7ea` and `f3e6f89` are pushed to `master`. Run `46565523492` failed due to absent Prisma generation, DB setup and the unresolved audit at that SHA; run `46573724267` passed lint/build/migrations but failed integration tests because route/tracking services were not started in CI. Workflow now starts those services with test token and URLs; next run pending. Five incident drills remain outstanding. Public DNS/eligible free host remain unconfirmed; deployment and HTTPS remain blocked.

No incident simulation evidence was produced in this resume. Delayed GPS, wrong GPS, route failure, queue backlog and notification outage remain A15 work; mock failure toggles alone are not incident evidence.
