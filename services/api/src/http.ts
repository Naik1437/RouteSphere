// Request helpers: async wrapper, authentication, RBAC, resource scoping, service calls and error mapping.
import crypto from "node:crypto";
import type { NextFunction, Request, Response, RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { Prisma, type Role, type ShipmentStatus } from "@prisma/client";
import { prisma, queue, onVercel, accessSecret, serviceToken, roles } from "./context.js";
export type Principal = { sub: string; role: Role; warehouseId?: string };
declare global { namespace Express { interface Request { principal?: Principal; cookies?: Record<string, string> } } }
export type AsyncRoute = (req: Request, res: Response, next: NextFunction) => unknown | Promise<unknown>;
export const route = (fn: AsyncRoute): RequestHandler => (req, res, next) => { Promise.resolve(fn(req, res, next)).catch(next); };
export const authenticate: RequestHandler = (req, res, next) => {
  const token = req.header("authorization")?.replace(/^Bearer /i, "");
  if (!token) return res.status(401).json({ error: { code: "UNAUTHENTICATED", message: "Sign in required" } });
  try { const p = jwt.verify(token, accessSecret) as jwt.JwtPayload; if (typeof p.sub !== "string" || !roles.includes(p.role)) throw new Error("invalid principal"); req.principal = { sub: p.sub, role: p.role, ...(typeof p.warehouseId === "string" ? { warehouseId: p.warehouseId } : {}) }; next(); }
  catch { return res.status(401).json({ error: { code: "TOKEN_INVALID", message: "Access token is invalid" } }); }
};
export const allow = (...permitted: Role[]): RequestHandler => (req, res, next) => req.principal && permitted.includes(req.principal.role) ? next() : res.status(403).json({ error: { code: "FORBIDDEN", message: "Role not permitted" } });
export const shipmentAccess = async (p: Principal, id: string, allowCustomer = true) => {
  if (["DISPATCHER", "FLEET_ADMIN"].includes(p.role)) return prisma.shipment.findUnique({ where: { id } });
  if (p.role === "CUSTOMER" && allowCustomer) return prisma.shipment.findFirst({ where: { id, customerId: p.sub } });
  if (p.role === "DRIVER") return prisma.shipment.findFirst({ where: { id, assignments: { some: { driverId: p.sub, active: true } } } });
  if (p.role === "WAREHOUSE_OPERATOR" && p.warehouseId) return prisma.shipment.findFirst({ where: { id, warehouseId: p.warehouseId, status: { in: ["CREATED", "READY"] } } });
  return null;
};
export const statuses: ShipmentStatus[] = ["CREATED", "READY", "IN_TRANSIT", "DELAYED", "DELIVERED", "CANCELLED"];
export const transitions: Record<ShipmentStatus, ShipmentStatus[]> = { CREATED: ["READY", "CANCELLED"], READY: ["IN_TRANSIT", "CANCELLED"], IN_TRANSIT: ["DELAYED", "DELIVERED", "CANCELLED"], DELAYED: ["IN_TRANSIT", "DELIVERED", "CANCELLED"], DELIVERED: [], CANCELLED: [] };
export const enqueueNotification = async (id: string) => queue.add("notification.send", { notificationId: id }, { jobId: `notification-${id}`, attempts: 5, backoff: { type: "exponential", delay: 1000 } });
export const createNotification = async (tx: Prisma.TransactionClient, input: { shipmentId?: string; recipient: string; template: string; payload: Prisma.InputJsonValue; key: string }) => tx.notification.upsert({ where: { idempotencyKey: input.key }, update: {}, create: { shipmentId: input.shipmentId, recipient: input.recipient, template: input.template, payload: input.payload, idempotencyKey: input.key } });
// Route optimization and bounded authenticated service calls.
export const serviceCall = async (base: string, endpoint: string, body: unknown, timeoutMs = onVercel ? 15000 : 2500) => { const abort = new AbortController(); const timer = setTimeout(() => abort.abort(), timeoutMs); try { const response = await fetch(`${base}${endpoint}`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${serviceToken}` }, body: JSON.stringify(body), signal: abort.signal }); if (!response.ok) throw new Error(`provider_http_${response.status}`); return await response.json() as Record<string, unknown>; } finally { clearTimeout(timer); } };

// Correlates every request with an id (honours a safe inbound X-Request-Id) and echoes it to the client.
export const requestId: RequestHandler = (req, res, next) => {
  const inbound = req.header("x-request-id");
  const id = inbound && /^[A-Za-z0-9._-]{8,100}$/.test(inbound) ? inbound : crypto.randomUUID();
  res.locals.requestId = id; res.setHeader("X-Request-Id", id); next();
};
// Maps known persistence errors to client errors instead of leaking 500s; logs structured context without bodies or secrets.
export const errorHandler = (err: unknown, req: Request, res: Response, _next: NextFunction) => {
  const requestId = res.locals.requestId as string | undefined;
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") return res.status(404).json({ error: { code: "NOT_FOUND", message: "Resource not found", requestId } });
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return res.status(409).json({ error: { code: "ALREADY_EXISTS", message: "A record with these unique values already exists", requestId } });
  if (err instanceof SyntaxError && "body" in err) return res.status(400).json({ error: { code: "INVALID_JSON", message: "Request body is not valid JSON", requestId } });
  console.error(JSON.stringify({ level: "error", requestId, method: req.method, path: req.path, message: err instanceof Error ? err.message : "unexpected error" }));
  res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred", requestId } });
};
