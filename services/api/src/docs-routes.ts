import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import helmet from "helmet";
import { Router } from "express";
import swaggerUi from "swagger-ui-express";
import { parse as parseYaml } from "yaml";

export function createDocsRouter() {
  const router = Router();
  // The serverless bundle layout differs between deployments, so search known locations.
  // A missing contract must disable only the docs routes, never crash the whole API.
  const candidates = [
    path.join(process.cwd(), "openapi.yaml"),
    path.join(process.cwd(), "services/api/openapi.yaml"),
    path.resolve(__dirname, "../openapi.yaml"),
    path.resolve(__dirname, "../../openapi.yaml"),
    path.resolve(__dirname, "../../../docs/openapi.yaml"),
    path.join(process.cwd(), "docs/openapi.yaml"),
  ];
  const found = candidates.find(candidate => existsSync(candidate));
  if (!found) {
    console.error(JSON.stringify({ level: "error", message: "openapi.yaml not found; docs routes disabled", cwd: process.cwd(), dirname: __dirname }));
    const unavailable = (_req: unknown, res: { status: (code: number) => { json: (body: unknown) => void } }) => res.status(503).json({ error: { code: "DOCS_UNAVAILABLE", message: "API documentation is temporarily unavailable" } });
    router.get(["/openapi.json", "/docs", "/docs/"], unavailable);
    return router;
  }
  console.log(JSON.stringify({ level: "info", message: "openapi contract loaded", path: found }));
  const openapi = parseYaml(readFileSync(found, "utf8")) as Record<string, unknown>;
  if (process.env.VERCEL === "1") openapi.servers = [{ url: "/" }];
  router.use("/docs", helmet({ contentSecurityPolicy: { directives: {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'", "'unsafe-inline'"],
    styleSrc: ["'self'", "'unsafe-inline'"],
    imgSrc: ["'self'", "data:"],
    fontSrc: ["'self'", "data:"],
    connectSrc: ["'self'"],
  } } }));
  router.use("/docs", swaggerUi.serve, swaggerUi.setup(openapi));
  router.get("/openapi.json", (_req, res) => res.json(openapi));
  return router;
}
