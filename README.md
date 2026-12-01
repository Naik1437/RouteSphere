# RouteSphere

Synthetic logistics operations system for Project 10. The original assessment controls acceptance; do not publish source assessment or internal directives. No cloud spend is required for local use.

## Components

- `apps/web`: Next.js + TypeScript + Tailwind + TanStack Query; five API-backed role workspaces.
- `services/api`: Express + Prisma/PostgreSQL; JWT access and rotating, revocable refresh tokens; resource-scoped REST APIs.
- `services/routes` and `services/tracking`: separate FastAPI route sequencing and GPS/ETA validation services.
- `services/worker`: Redis/BullMQ notifications, delayed shipment detection, retries and recovery.
- `compose.yaml`: persistent Postgres/Redis volumes, health checks, local-only service ports, optional Caddy HTTPS profile.

## Run locally

Requires Node 22+, Docker Desktop/Compose and internet access for first dependency/image installation. Copy `.env.example` to `.env` and retain local-only secrets. Run `npm ci`, `docker compose up -d --build`, then `docker compose exec -T api npm run db:seed`. The additive Prisma migrations run when the API starts. Preserve existing data; never use `docker compose down -v`.

Web: `http://localhost:3010`; API: `http://localhost:4010/api/v1`; API readiness: `http://localhost:4010/health/ready`; tracking: `http://localhost:8010/docs`; route planner: `http://localhost:8011/docs`.

Synthetic demo password is `RouteSphere-Demo-Only-2026!` for `dispatcher@routesphere.test`, `driver@routesphere.test`, `warehouse@routesphere.test`, `customer@routesphere.test`, and `fleet@routesphere.test`. Never use these demo credentials in a shared/production environment. Dispatcher workflows include creation, dispatch, assignment, route and label operations; drivers can post GPS, upload POD and complete delivery; warehouse actions are sequence- and warehouse-scoped; customers can view their own shipment location/ETA; fleet admins manage vehicles and maintenance.

## Verification, operations, limitations

Run `npm run build`, `npm run test:integration`, `docker compose exec -T routes python -m coverage run --source=app -m pytest -q`, and `docker compose exec -T tracking python -m coverage run --source=app -m pytest -q`; follow each Python run with `python -m coverage report -m` in the same service. CI records per-service line coverage. `docs/openapi.yaml` describes the API. Local maps, notification and label integrations are deterministic mocks; `MOCK_GEOCODING_FAIL`, `MOCK_LABEL_FAIL`, `MOCK_NOTIFICATION_FAIL` and `MOCK_NOTIFICATION_FAIL_FIRST_N` simulate outages. Routing uses a feasibility-aware greedy algorithm with approximate Haversine distance, not road/traffic routing.

For the security and browser checks, run `npm run test:webhook-security`, `npm run docs:validate`, and `npm run test:e2e` after installing Chromium with `npx playwright install chromium`. The e2e fixture creates uniquely named synthetic accounts and records. Swagger UI is served at `http://localhost:4010/docs/`, with the parsed contract at `/openapi.json`. Configure `WEBHOOK_HMAC_SECRET` in the local `.env` before accepting signed provider events; the example file contains a placeholder only.

`./backup.ps1` creates a custom-format backup under ignored `backups/`. `./restore-to-new-db.ps1 -BackupFile <dump>` restores to a new `routesphere_restore_*` database and will not overwrite the live database. This was verified locally; see `PROJECT_STATUS.md`.

Caddy HTTPS is prepared with same-origin API routing. Set `SITE_ADDRESS` to a DNS name pointing to the host and expose 80/443 before `docker compose --profile production up -d caddy`. The Caddy profile is an optional self-hosted alternative and is not the current public deployment; do not provision paid resources.

## Public cloud deployment (free tier)

Public demo: https://routesphere-cloud.vercel.app (Swagger UI at `/docs/`, contract at `/openapi.json`, readiness at `/health/ready`). Topology: Vercel Hobby Services host the Next.js web app, Express API and both FastAPI services (`vercel.json`, region `bom1`); Aiven Free PostgreSQL and Valkey hold data and queues; Hostless runs the BullMQ worker from `services/worker/Dockerfile`. Provisioning, secrets, read-only cloud backup (`scripts/backup-cloud.ps1`) and acceptance steps are in `docs/cloud-deployment.md`. After merge to `master`, the CI `deploy` job deploys automatically once the `VERCEL_TOKEN`, `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` repository secrets exist, then smoke-tests readiness, OpenAPI and Swagger. Hosted acceptance: `ROUTESPHERE_API_URL=https://routesphere-cloud.vercel.app ROUTESPHERE_CLOUD_ACCEPTANCE=1 npm run test:integration` (creates uniquely named synthetic records; never deletes data). Operator checks (secrets are entered through hidden prompts and never stored in the repository): `scripts/backup-cloud.ps1` takes a read-only pg_dump 18 backup with `sslmode=require` and validates it with `pg_restore --list`; `scripts/verify-cloud-webhook.ps1` checks the hosted signed-webhook path (optional `-SecretFile` takes a DPAPI-protected file). Verified 2026-12-01: cloud backup created and validated, hosted webhook 1/1, hosted Playwright 5/5, full hosted lifecycle; see `PROJECT_STATUS.md`. After an instant rollback, Vercel stops auto-assigning the production domain; use `vercel promote <deployment>` once the fix is verified. Demo accounts are synthetic (`dispatcher|driver|warehouse|customer|customer2|fleet@routesphere.test`); the shared demo password is in `services/api/prisma/seed.ts` and is for synthetic data only. Check the latest test evidence, residual security findings and acceptance gaps in `PROJECT_STATUS.md` and `ASSESSMENT_MATRIX.md`.
