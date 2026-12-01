# RouteSphere free-tier cloud deployment (live demo; acceptance pending)

This setup keeps the existing Compose services, database volumes and local data unchanged.
Use only synthetic demonstration data in the cloud. Do not add payment details, activate
a trial, select a paid SKU, or reuse a service belonging to a previous project.

## Topology

- Vercel Services (Hobby, non-commercial): one project at the repository root imports
  `vercel.json`. Next.js receives web traffic; Express receives `/api/*`, `/health/*`,
  `/docs/*` and `/openapi.json` (Swagger static assets go to Next.js). Tracking and route optimization are private FastAPI
  services reached via runtime URL bindings, with the existing internal token.
- Aiven: one Free PostgreSQL service and one Free Valkey service; independent
  dedicated RouteSphere resources only. Use TLS connection strings. Check the
  account's free capacity and Valkey's noeviction policy before proceeding.
- Hostless: one always-running background worker from the repository's existing
  `services/worker/Dockerfile`, with Docker context at repository root. No public
  worker port. Start at the free resource size and verify memory headroom; do not upgrade.

## Provision and configure

1. In Aiven, create **Free** PostgreSQL and Valkey only if there is an unused free
   allocation for each. Confirm the service plan and cost before creation. Choose a
   fresh database dedicated to synthetic RouteSphere data. Obtain the connection strings
   privately from the dashboard. Use PostgreSQL TLS (`sslmode=require`) and a small
   Prisma pool (`connection_limit=2`); validate certificate handling as supported
   by the provider. Valkey requires a `rediss://` URI and `noeviction`.
2. In Vercel, verify a Hobby project with framework **Services** is available without
   upgrading; the root directory must be the repository root. Configure these variables
   privately in the project, for preview and production as appropriate:
   - `DATABASE_URL` and `REDIS_URL` from Aiven;
   - four distinct, cryptographically random values of at least 32 characters:
     `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `INTERNAL_SERVICE_TOKEN` and
     `WEBHOOK_HMAC_SECRET`. Set the same internal token for both Python services.
   - `NODE_ENV=production` for the deployed API when applicable. Leave
     `NEXT_PUBLIC_API_URL` unset (same-origin requests) and do not hardcode a preview
     domain. `WEB_ORIGIN` may be set to the final HTTPS origin.
   - Service bindings define `TRACKING_SERVICE_URL` and `ROUTE_SERVICE_URL`.
   - If Services is unavailable or configuration fails, stop and report the exact
     blocker rather than creating paid resources.
3. From a separate shell with only the new cloud database URI supplied as
   `DATABASE_URL` (never commit or print the URI; do not load the local .env),
   install from the lockfile and run `npm run db:generate`,
   `npm run db:migrate`, then `npm run db:seed` **only after confirming this is the
   dedicated synthetic cloud database**. Do not run migrate reset or restore local data.
4. Deploy the Vercel preview, confirm the API and both private compute services
   respond as intended. Verify the preview has public HTTPS access before submission.
5. On Hostless choose a background worker, import only RouteSphere, Dockerfile path
   `services/worker/Dockerfile`, context repository root. Set the same Aiven URLs,
   `ROUTESPHERE_CLOUD=1` and `NODE_ENV=production`. Do not enable failure flags.
   Observe startup, scheduler and simulated notification logs and verify the free
   resource budget after deployment. Completed/failed queue job metadata is bounded
   only in cloud mode.
6. Verify preview acceptance before merging the deployment branch and promoting.

## Acceptance gate

Record actual HTTPS URLs, HTTP 200 frontend, `/health/ready`, Swagger UI and
OpenAPI responses, unauthenticated shipment HTTP 401, login and role workflows for all
five roles against the cloud database. Verify warehouse release through driver
delivery, route and GPS computation, queued notification processing and persistent
state after a redeploy. Capture worker logs (redact secrets), CI URL, commit SHA, and
backup availability. Verify each provider reports a free plan and no incurred charges.
Do not mark A14 complete or give a deployment-ready score until this passes.

Official references:
- https://vercel.com/kb/guide/vercel-services
- https://aiven.io/free-tier
- https://aiven.io/docs/products/valkey/concepts/valkey-free-tier
- https://hostless.cloud/

Free plans have service quotas and may change or suspend inactive resources. This is a
portfolio/demo deployment, not a production SLA or a guarantee of perpetual availability.


## Repeatable hosted acceptance (after deploying the branch)

Run in the cloud checkout with Node.js 22 or newer:

```powershell
$env:ROUTESPHERE_API_URL = "https://routesphere-cloud.vercel.app"
$env:ROUTESPHERE_CLOUD_ACCEPTANCE = "1"
node --test --test-name-pattern "seeded role logins and customer shipment isolation|serves interactive Swagger UI" tests/phase2-api.test.mjs
```

The lifecycle test creates one new synthetic shipment, driver and vehicle; it checks
DELIVERED, cross-customer access denial, and waits up to 90 seconds for the worker's
fresh shipment.delivered notification to be SENT with a persisted timestamp.
The documentation test checks JavaScript/CSS content types, not just HTTP 200.
Run Playwright against the public URL and confirm all five roles pass.
Generate a private backup on your local machine with
`powershell -ExecutionPolicy Bypass -File scripts/backup-cloud.ps1` (requires Docker,
PostgreSQL 18 client image and access to the original dedicated service URI).
Keep the dump private and outside Git. Catalog validation is not a restore drill.
