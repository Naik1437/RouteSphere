# RouteSphere Project 10 â€” current status

## Final verified evidence — 2026-12-01 (supersedes earlier "pending" notes)

Production: https://routesphere-cloud.vercel.app, built from `master` `edfb453` (deployment `routesphere-cloud-77imkv6oe`, region bom1).

- **Hosted acceptance on master (deployment `oycky3rlg`, same code):** integration 5/6. Passed: role logins and customer isolation; full lifecycle WH-1796123231764 warehouse release -> assignment -> transit -> POD -> DELIVERED with hosted route optimization, GPS and ETA; delivery notification SENT by the Hostless worker at 2026-12-01T11:07:18Z; concurrent assignment exclusivity; GPS invalid/duplicate/late/history; Swagger/OpenAPI; 404/409 error mapping with `requestId`. The webhook case failed there only because the test lacked the production secret (resolved below).
- **Hosted Playwright:** 5/5 roles (dispatcher map + assignment, driver GPS, warehouse action, customer location, fleet vehicle).
- **Hosted signed webhook:** `scripts/verify-cloud-webhook.ps1` passed 1/1 at 2026-12-01T11:34:19Z: valid signature 202, bad signature 401, expired timestamp 401, replay 409. `WEBHOOK_HMAC_SECRET` was rotated to a new 256-bit random value, set through stdin as a sensitive Production variable, followed by one approved redeploy. The secret has never been printed or committed.
- **Cloud backup:** `scripts/backup-cloud.ps1` (fixed: libpq does not expand a URI in `PGDATABASE`, so the URI is now split into PG* variables forwarded to Docker by name, with `sslmode=require`; the client is pg_dump 18). The operator run produced `backups/routesphere-cloud-20261201-164624.dump` (60,560 bytes, custom format, git-ignored) and the script's built-in `pg_restore --list` validation passed (operator-reported). The read-only dump did not modify cloud records. A 0-byte file from the failed pre-fix attempt (16:42) is not evidence.
- **Production incident (A15) — detected, recovered, fixed:** the approved deploy of `a048bbb` failed every API request (`FUNCTION_INVOCATION_FAILED`). The runtime log showed `ENOENT /docs/openapi.yaml`: the docs router threw at startup when the contract was not at `process.cwd()` in the serverless bundle. Detection was the post-deploy smoke test (500 on `/health/ready` and `/docs/`). Recovery: `vercel rollback` to the previous deployment about 2 minutes later, with health, docs and web confirmed 200. Fix: PR #6 searches the known bundle locations, and a missing contract now disables only the docs routes (503) instead of crashing the API. It was verified locally with the contract both present and missing, CI was green, and it was merged. Redeploy: because of the rollback, Vercel no longer auto-assigned the domain, so the new deployment was promoted explicitly and verified (all endpoints 200, `X-Request-Id` present). Prevention: post-deploy smoke checks are kept in the CI `deploy` job; rollback-then-promote is documented. Still open: an automated CI test for the docs fallback.
- **Repository:** PRs #1–#6 merged with green CI. The repository is public.

## Current cloud checkpoint — 2026-12-01

This checkpoint supersedes conflicting historical claims below. The repository is public at https://github.com/Naik1437/RouteSphere. The public demo is https://routesphere-cloud.vercel.app (Vercel Hobby, Aiven PostgreSQL/Valkey free plans, Hostless worker configured). Deployment changes are in PR #3 until acceptance and merge. Do not describe the deployment as production-ready or assign an unsupported score.

- Cloud migrations and synthetic seed succeeded (operator terminal evidence). HTTPS frontend, login, API readiness and OpenAPI responded. The independent audit confirmed five role logins and access control.
- Hosted assignment records reached READY after the Mumbai region/Prisma transaction fix. Browser verification using existing synthetic fixtures confirmed route optimization, driver GPS update and customer ETA success on 2026-12-01.
- The prior hosted Playwright failure is known; a fresh full passing result must be recorded before final acceptance. A historical SENT notification is indirect worker evidence only.
- This repair introduces driver transit controls, clear result views, notification statuses, three frontend component-render tests, and a Swagger asset smoke check. New changes must be deployed and verified; implementation is not proof.
- The cloud lifecycle acceptance test verifies warehouse release, assignment, transit, proof, delivery, cross-customer denial, and a fresh SENT notification. The backup script is read-only against the dedicated cloud database and validates the archive catalog. Both require observed results.
- Remaining acceptance gates: full hosted test results, fresh worker completion, Swagger rendering, backup evidence, PR #3 merge/automatic deployment, and recording. Test records are synthetic; do not delete any database records without explicit authorization.
- Independent reviewer baseline: approximately 1,015/1,500, not a final assessor grade.

## Hosted acceptance evidence — 2026-12-01 (supersedes the "prior hosted Playwright failure" note above)

Run from the reviewer workstation against https://routesphere-cloud.vercel.app on deployed commit `2748abc`, with owner approval; synthetic records only, nothing deleted.

- `ROUTESPHERE_API_URL=<public URL> ROUTESPHERE_CLOUD_ACCEPTANCE=1 node --test tests/phase2-api.test.mjs`: 4 passed, 1 failed. Passed: five role logins and customer isolation; full lifecycle WH-1796120485617 warehouse release -> assignment -> transit -> POD -> DELIVERED with route optimization, GPS and ETA through the hosted Python services; concurrent assignment exclusivity; GPS invalid/duplicate/late/history protection; Swagger UI and OpenAPI. Fresh worker evidence: delivery notification SENT at 2026-12-01T10:21:31.695Z via the Hostless worker and Aiven Valkey.
- The webhook case failed with 401 where 202 was expected: the test signs with the CI-only fallback secret, and production correctly rejects signatures not made with its own `WEBHOOK_HMAC_SECRET`. The rejection path is verified live; the valid-signature/replay path is verified only in CI. To verify it live, run once with the production secret in a local shell variable (never committed).
- `PLAYWRIGHT_BASE_URL=<public URL> ROUTESPHERE_API_URL=<public URL> npx playwright test`: 5 passed (dispatcher map + assignment, driver GPS, warehouse action, customer location, fleet vehicle).
- Local on branch `repair/final-acceptance`: component tests 3/3, webhook security 2/2, OpenAPI validation 1/1, lint passed.
- Repair: CI `deploy` job (master only, after all checks; inert until the Vercel secrets exist) with a post-deploy smoke test; README deployment section corrected.
- Still open: cloud backup evidence (`scripts/backup-cloud.ps1`, operator-run), PR #3 merge, Vercel secrets for automatic deployment, demo recording.

## Implementation repair — 2026-12-01 (branch `repair/api-modules-hardening`)

- API maintainability: `server.ts` (226 dense lines) was split into `context.ts`, `http.ts` and six domain modules under `services/api/src/routes/`, with the route code moved verbatim.
- Defects fixed: missing records on vehicle PATCH, maintenance completion and notification retry used to return 500 and now return 404 `NOT_FOUND`; duplicate driver email or warehouse code used to return 500 and now returns 409 `ALREADY_EXISTS`; malformed JSON returns 400 `INVALID_JSON`.
- Request correlation: every response now carries `X-Request-Id` (a safe inbound id is honoured), and error bodies and structured error logs include it.
- Python routes/tracking now refuse to start on Vercel without a strong, non-default `INTERNAL_SERVICE_TOKEN`, matching the API's existing fail-fast. Regression tests added.
- `scripts/verify-cloud-webhook.ps1`: operator-run hosted valid-signature webhook check; the secret is entered through a hidden prompt.
- Verified locally against the rebuilt API container: integration 6/6 (5 in the full run plus the webhook test after configuring the local-only `WEBHOOK_HMAC_SECRET` in ignored `.env`), including the new 404/409/request-id regression; Playwright 5/5; routes pytest 7/7; tracking pytest 7/7; API type-check and workspace lint passed.
- Not deployed: production still runs `2748abc` until an approved redeploy.

## Historical checkpoints (retained for traceability)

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

- No public cloud/HTTPS deployment. No confirmed OCI tenancy/free capacity, public DNS/domain, or deploy host; cloud provisioning was not attempted and spend is â‚¹0.
- Caddy config is prepared but no certificate/DNS/reverse-proxy runtime verification. No browser end-to-end checks of dashboard interactions.
- Assessment-by-assessment A01â€“A15 acceptance/evidence review remains incomplete. Provider outage recovery and delayed-scan incident simulation were implemented but not independently drilled in this run. OpenAPI YAML has not yet been machine-validated.
- `npm audit --audit-level=high` reports four high findings through pinned Prisma 6 CLI transitive dependencies: `deepmerge-ts <8.0.0` and `effect <=3.22.0`. Prisma 6.19.3 config pins vulnerable versions; compatible clean upgrade was not available without overriding a major dependency. No `--force` upgrade used. Security review remains incomplete.
- GitHub CLI auth is valid, but no RouteSphere remote/repository was configured. Local Git metadata previously denied writes. Local commit/push has not yet been verified.
- No live external maps/geocoding, mail/SMS, or carrier provider; all those integrations are synthetic mocks by design.

No completion, deployment, independent review or A01â€“A15 acceptance is claimed. No secrets or original company assessment/directive files belong in Git. No cloud spend; no destructive data operation.

## Resume update â€” 2026-12-01

- Confirmed repository `C:\Users\neele\RouteSphere`, PowerShell and authenticated GitHub access. Compose stack is running: API, routes, tracking, worker, web, PostgreSQL and Redis; original persistent volumes were not changed.
- A targeted credential-pattern scan over project source (excluding dependencies, Git metadata and internal assessment/directive) returned no matches. `.env` and the existing custom-format DB backup are ignored. Original `project 10.docx` and internal execution directive are now explicitly ignored for Git.
- Updated `.github/workflows/ci.yml` to generate Prisma Client, run API integration tests against ephemeral Postgres/Redis with seeded data and API/worker processes, run Python coverage, and run lint/build. CI run `46576825708` passed every job on SHA `90c273b` (Gitleaks, npm audit, route/tracking tests and coverage, lint, build, migration/seed, service startup and API integration).
- Expanded `docs/architecture.md` with data flow, failure boundaries, API/Postman pointers and deployment state. `docs/RouteSphere.postman_collection.json` parses as JSON. `docs/openapi.yaml` is present but a YAML/OpenAPI validator was not available locally, so contract validation remains pending.
- Verification this resume: `npm run lint` passed; `npm run build` passed across web/API/worker; `npm run test:integration` passed 3/3 against the existing live local stack; route tests passed 6/6 and tracking tests passed 6/6 inside existing containers (Starlette/AnyIO deprecation warning).
- Added Python coverage collection/reporting to CI and documented local commands in `README.md`. CI results: routes 98% (61 statements, 1 missed); tracking 89% (55 statements, 6 missed).
- Gitleaks completed successfully in CI; targeted local credential-pattern scan also returned no matches. `npm audit --audit-level=high` reports zero vulnerabilities after root overrides resolve `deepmerge-ts@8.0.2` and `effect@3.22.5`.
- Private GitHub repo `https://github.com/Naik1437/RouteSphere` exists. Commits `887d7ea`, `f3e6f89`, `dfb61c9`, and `90c273b` are pushed to `master`; CI on `90c273b` passed all jobs. See `https://github.com/Naik1437/RouteSphere/actions/runs/46576825708`.

### A15 local incident evidence

Five controlled simulations ran against synthetic local data. Script: `scripts/run-incident-simulations.mjs`. Successful run evidence: `docs/evidence/incident-simulations-20261201042934.md`.

- Incorrect GPS: latitude 91 returned HTTP 400 `INVALID_INPUT`.
- Delayed/out-of-order GPS: current event returned 201/projected=true; older event returned 201/projected=false.
- Route service failure: stopping the route service caused API HTTP 503 `ROUTE_UNAVAILABLE`; route readiness recovered after restart.
- Queue backlog: with worker stopped, assignment remained persisted and two BullMQ jobs waited; after worker restart, a later Redis `LLEN bull:routesphere-events:wait` query returned 0. All Compose services were running at the follow-up check.
- Notification outage: worker was run with `MOCK_NOTIFICATION_FAIL_FIRST_N=3`; persisted attempts showed three failures before success, and delivery status ended `SENT` after attempt 4.

The successful incident run retained synthetic accounts, vehicles, shipments, GPS events, notifications and queue records in the existing database. No live production records were used or removed.

Diagnosis and regression/prevention links are in the evidence report. These were local drills, not cloud incidents. Existing Postgres/Redis volumes were preserved; the script has `finally` restoration for route and worker services.

Vercel read-only check found a Hobby account but no linked/available RouteSphere project. Its existing project list has no RouteSphere project; Vercel alone does not host this Compose stack's persistent Postgres/Redis plus worker. No eligible full-stack â‚¹0 host, public DNS/domain or HTTPS endpoint was identified, so deployment was not attempted.

Remaining from the prior phase: assessment-by-assessment review and any eligible host/public-DNS/HTTPS deployment evidence. The submission work below updates the OpenAPI and browser evidence state.

## Final submission work â€” 2026-12-01

- Added raw-body HMAC-SHA256 verification with timestamp freshness (300 seconds), constant-time signature comparison and PostgreSQL replay uniqueness at `(provider,eventId)`. Files: `services/api/src/webhook-security.ts`, `services/api/src/webhook-routes.ts`, `services/api/prisma/schema.prisma`, migration `services/api/prisma/migrations/20261201020000_webhook_replay/migration.sql`. Regression tests: `tests/webhook-security.test.mjs` passed 2/2 for exact-byte tampering, malformed signatures and stale timestamps; API integration test now covers invalid signature, expiry, accept-once and replay conflict.
- Extracted API documentation and webhook handlers into `services/api/src/docs-routes.ts` and `services/api/src/webhook-routes.ts`. Local smoke returned Swagger UI HTTP 200 and `/openapi.json` HTTP 200 with OpenAPI 3.1 and webhook path. OpenAPI parser test passed 1/1; Postman collection parsed as JSON.
- Added inline dispatcher SVG map as `apps/web/components/dispatcher-map.tsx`. Playwright exercised all five role flows against the existing local stack: 5 passed, 0 failed. Concrete run note: `docs/evidence/playwright-role-workflows-2026-12-01.md`; source: `tests/e2e/roles.spec.ts`.
- Expanded `docs/architecture.md` with ER and request/data-flow Mermaid diagrams and webhook signature/replay rules. Expanded `docs/RouteSphere.postman_collection.json` with dispatch, route, GPS, warehouse, fleet, notification and signed webhook requests. Added test runner config in `playwright.config.ts` and CI browser workflow steps.
- Local `npm run lint`, `npm run build`, webhook unit tests and OpenAPI validation passed. Final `npm audit --audit-level=high` after dependency additions reported 0 vulnerabilities.
- Feature branch `feature/webhook-playwright-submission` is pushed at `6c36cac875ae9940639911e2c8f46a150f9a5119`. GitHub Actions run `46581775903` passed on implementation SHA `6c36cac`. After the documentation-only evidence commit `2401eb8`, run `46582585564` passed and run `46582591156` failed the Secret scan job; exact finding details were unavailable before the timebox. Treat the latest head as not fully green. PR #1 is open at https://github.com/Naik1437/RouteSphere/pull/1. Annotated tag `v0.2.0-rc.1` is pushed on the CI-passing commit. PR review/merge is not claimed.
- Deployment remains blocked under â‚¹0: Vercel Hobby was inspected read-only; no RouteSphere project exists, and Vercel alone cannot host this Compose stack's persistent DB/Redis plus worker. No cloud provisioning was attempted.

Feature branch CI ran the DB-backed webhook integration suite successfully, along with the Playwright browser suite. Existing local database volumes were left untouched.


- Governance evidence: gh api repos/Naik1437/RouteSphere/branches/master/protection returned HTTP 403 because branch protection for a private repository requires GitHub Pro or public visibility. Repository visibility was preserved; no paid upgrade or public exposure was made.
- Final remote CI on feature SHA 6c36cac: run 46581775903 succeeded. PR #1 is open; tag 0.2.0-rc.1 is published. No merge/review approval claimed.



## Warehouse-release lifecycle fix — 2026-12-01

- Confirmed defect: `/api/v1/warehouse/events` previously recorded `RELEASED` but left shipment status `CREATED`, making warehouse and dispatcher views disagree. Fixed in `services/api/src/server.ts`: final release now updates `CREATED` to `READY` and writes the corresponding `StatusTransition` in the same transaction. Sequence, warehouse scope and idempotency checks remain enforced.
- Added lifecycle regression in `tests/phase2-api.test.mjs`: fresh shipment -> RECEIVED -> rejected out-of-order RELEASED -> PICKED -> PACKED -> RELEASED -> assert READY -> dispatcher assignment -> driver IN_TRANSIT -> synthetic POD -> DELIVERED. This scenario passed as the first case in the run.
- Focused API regression: role/isolation + full warehouse-to-delivery lifecycle passed; assignment concurrency passed; GPS coordinate/duplicate/late/history checks passed; Swagger/OpenAPI endpoint smoke passed (4 selected tests, all passed). Webhook unit suite passed 2/2. Full local integration also reports webhook endpoint cases unavailable because local Compose lacks `WEBHOOK_HMAC_SECRET` and the secure API response is 503; do not confuse that environment result with a pass. GitHub CI is expected to verify the configured webhook integration.
- Preserved completed UI work in `apps/web/app/page.tsx` and `apps/web/app/globals.css`. Five-role Playwright suite previously passed 5/5 after the row-accessibility fix; this turn did not modify the UI.
- The previous Docker permission-denied health-list command was a sandbox execution restriction; earlier elevated service checks were healthy. API build succeeded and only the API container was rebuilt/restarted for the confirmed backend change. No database reset or cloud action.
- Score readiness remains unassessed at criterion-level. Existing matrix contains historic contradictory checkpoints; this note is the latest evidence, not a claim of 1425+ marks or full submission readiness.

## Cloud deployment preparation — 2026-12-01

- Candidate zero-cost topology: Vercel Hobby Services for Next.js, Express and both private FastAPI services; Aiven Free PostgreSQL and Valkey for persistent data; Hostless Free for the continuous BullMQ worker. Configuration: `vercel.json`; secure provisioning and acceptance runbook: `docs/cloud-deployment.md`. Existing Compose remains unchanged.
- Verified in a clean checkout of master b2f8817: npm ci, Prisma generation, API TypeScript build, worker TypeScript build, webhook unit tests 2/2 and OpenAPI validation 1/1 passed. Vercel CLI 68.0.0 local mode detected Next.js, Express and both FastAPI services; runtime smoke was blocked by environment error uv_interface_addresses (Unknown system error 1). Service roots, entrypoints, bindings and rewrite targets validated statically.
- Vercel CLI in this workspace is logged out; Hostless requires account sign-in, and Aiven service capacity has not been confirmed. No cloud resource was created, no credentials were shared, no charge was incurred, and no live deployment URL exists. A14 remains UNVERIFIED until actual end-to-end cloud checks.

## First public cloud deployment — 2026-12-01

- Deployment configuration: branch `deployment/free-tier-services`; Vercel production project `routesphere-cloud`, framework Services. CLI reported Ready in 58 seconds with Next.js, Express, tracking and routes builds. Production: https://routesphere-cloud.vercel.app/.
- Dedicated Aiven PostgreSQL Free service: all three Prisma migrations and synthetic seed succeeded from the owner's Windows terminal. Public `/health/ready` returned `{"status":"ready"}`; browser dispatcher demo sign-in showed seeded shipment RS-DEMO-SHIP-001 and the dashboard.
- Aiven Free Valkey was provisioned; API readiness passed. Hostless worker creation was queued; runtime and job consumption are not yet verified.
- OpenAPI JSON returned successfully. Interactive Swagger UI was missing a serverless asset; copied required Swagger assets into the API build, explicitly included them and served them under /docs. Focused API build, OpenAPI test and local cloud-mode docs smoke passed. Cloud redeploy and verification still required.
- Remaining: hosted role workflows (including Python routes and tracking), worker queue consumption, backup/redeploy evidence, quota/usage confirmation, final CI/merge, recording. No overall score or permanent uptime assertion.

### Cloud assignment transaction correction — 2026-12-01

- Production redeploy `ca27330` Ready in 32 seconds. Hosted Playwright stopped at the fixture setup assignment (HTTP 500; one failed, four not run). Vercel runtime log reported Prisma transaction not found/closed during `user.findUniqueOrThrow`. The route service had not returned its guarded 503; the failure occurred inside the database transaction.
- Scoped remediation: keep serializable transaction and validation logic unchanged, allow managed-cloud Prisma transactions a 10-second acquisition wait and 25-second execution window; set single Vercel function region `bom1` near the dedicated Aiven database and a 60-second API function ceiling. Local Prisma defaults remain unchanged. Cloud rerun still required.
