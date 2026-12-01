import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import helmet from "helmet";
import { Router, static as serveStatic } from "express";
import swaggerUi from "swagger-ui-express";
import { parse as parseYaml } from "yaml";

export function createDocsRouter() {
  const router = Router();
  const cloudPath = path.join(process.cwd(), "openapi.yaml");
  const localPath = path.resolve(__dirname, "../../../docs/openapi.yaml");
  const openapi = parseYaml(readFileSync(existsSync(cloudPath) ? cloudPath : localPath, "utf8")) as Record<string, unknown>;
  if (process.env.VERCEL === "1") openapi.servers = [{ url: "/" }];
  router.use("/docs", helmet({ contentSecurityPolicy: { directives: {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'", "'unsafe-inline'"],
    styleSrc: ["'self'", "'unsafe-inline'"],
    imgSrc: ["'self'", "data:"],
    fontSrc: ["'self'", "data:"],
    connectSrc: ["'self'"],
  } } }));
  if (process.env.VERCEL === "1") router.use("/docs", serveStatic(path.join(process.cwd(), "cloud-swagger"), { index: false }));
  router.use("/docs", swaggerUi.serve, swaggerUi.setup(openapi));
  router.get("/openapi.json", (_req, res) => res.json(openapi));
  return router;
}
