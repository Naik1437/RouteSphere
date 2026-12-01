import { readFileSync } from "node:fs";
import path from "node:path";
import helmet from "helmet";
import { Router } from "express";
import swaggerUi from "swagger-ui-express";
import { parse as parseYaml } from "yaml";

export function createDocsRouter() {
  const router = Router();
  const openapi = parseYaml(readFileSync(path.resolve(__dirname, "../../../docs/openapi.yaml"), "utf8")) as Record<string, unknown>;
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
