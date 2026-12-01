import express, { type NextFunction, type Request, type Response, type RequestHandler } from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { createWebhookRouter } from "./webhook-routes.js";
import { createDocsRouter } from "./docs-routes.js";
import { prisma, redis, queue, onVercel, port } from "./context.js";
import { route, requestId, errorHandler } from "./http.js";
import { registerAuthRoutes } from "./routes/auth.js";
import { registerShipmentsRoutes } from "./routes/shipments.js";
import { registerFleetRoutes } from "./routes/fleet.js";
import { registerTrackingRoutes } from "./routes/tracking.js";
import { registerWarehouseRoutes } from "./routes/warehouse.js";
import { registerIntegrationsRoutes } from "./routes/integrations.js";

const app = express();
if (onVercel) app.set("trust proxy", 1);
app.use(requestId);
app.disable("x-powered-by"); app.use(helmet());
app.use(cors({ origin: process.env.WEB_ORIGIN ?? "http://localhost:3010", credentials: true }));
app.use(createDocsRouter());
app.use(express.json({ limit: "2mb", verify: (req, _res, buffer) => { (req as typeof req & { rawBody?: Buffer }).rawBody = Buffer.from(buffer); } }));
app.use("/api/v1/webhooks", createWebhookRouter(prisma));
app.use((req, _res, next) => { const h = req.header("cookie") ?? ""; req.cookies = Object.fromEntries(h.split(";").map(v => v.trim().split(/=(.*)/s, 2)).filter(v => v.length === 2).map(([k, v]) => [k, decodeURIComponent(v)])); next(); });
// Per-IP limit; production uses the default 120/min. CI raises it only for its single-IP test client.
const rateLimitPerMinute = Number(process.env.RATE_LIMIT_PER_MINUTE) > 0 ? Number(process.env.RATE_LIMIT_PER_MINUTE) : 120;
app.use(rateLimit({ windowMs: 60_000, limit: rateLimitPerMinute, standardHeaders: true, legacyHeaders: false }));
app.get("/health/live", (_req, res) => res.json({ status: "ok" }));
app.get("/health/ready", route(async (_req, res) => { await prisma.$queryRaw`SELECT 1`; await redis.ping(); res.json({ status: "ready" }); }));

registerAuthRoutes(app);
registerShipmentsRoutes(app);
registerFleetRoutes(app);
registerTrackingRoutes(app);
registerWarehouseRoutes(app);
registerIntegrationsRoutes(app);

app.use(errorHandler);
export default app;
if (!onVercel) {
  const server = app.listen(port, "0.0.0.0", () => console.log(JSON.stringify({ level: "info", message: "api listening", port })));
  async function shutdown() { server.close(); await queue.close(); await redis.quit(); await prisma.$disconnect(); }
  process.once("SIGTERM", () => void shutdown()); process.once("SIGINT", () => void shutdown());
}
