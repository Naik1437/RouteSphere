// Offline provider simulations (geocode, labels) and notification retry.
import crypto from "node:crypto";
import type { Express, Response } from "express";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { Prisma, type ShipmentStatus } from "@prisma/client";
import { prisma, queue, refreshSecret, hash, accessToken } from "../context.js";
import { route, authenticate, allow, shipmentAccess, statuses, transitions, enqueueNotification, createNotification, serviceCall } from "../http.js";

export function registerIntegrationsRoutes(app: Express) {
// Free deterministic local adapters. Failure simulation is explicit via env vars.
const places: Record<string, [number, number]> = { bengaluru: [12.9716, 77.5946], mumbai: [19.076, 72.8777], delhi: [28.6139, 77.209], chennai: [13.0827, 80.2707], hyderabad: [17.385, 78.4867] };
app.post("/api/v1/integrations/geocode", authenticate, allow("DISPATCHER", "FLEET_ADMIN"), route(async (req, res) => { const p = z.object({ query: z.string().min(2).max(100) }).safeParse(req.body); if (!p.success) return res.status(400).json({ error: { code: "INVALID_INPUT", message: "Place query is required" } }); if (process.env.MOCK_GEOCODING_FAIL === "true") return res.status(503).json({ error: { code: "PROVIDER_UNAVAILABLE", message: "Local geocoding simulation is configured to fail" } }); const coords = places[p.data.query.trim().toLowerCase()]; if (!coords) return res.status(404).json({ error: { code: "PLACE_NOT_FOUND", message: "Place is not in the offline mock catalog" } }); res.json({ data: { provider: "offline-place-catalog", query: p.data.query, latitude: coords[0], longitude: coords[1], simulated: true } }); }));
app.post("/api/v1/shipments/:id/labels", authenticate, allow("DISPATCHER"), route(async (req, res) => { const s = await prisma.shipment.findUnique({ where: { id: req.params.id } }); if (!s) return res.status(404).json({ error: { code: "NOT_FOUND", message: "Shipment not found" } }); if (process.env.MOCK_LABEL_FAIL === "true") return res.status(503).json({ error: { code: "PROVIDER_UNAVAILABLE", message: "Shipping label simulation is configured to fail" } }); const row = await prisma.providerArtifact.create({ data: { shipmentId: s.id, provider: "local-label-mock", kind: "shipping-label", reference: `LBL-${crypto.randomUUID()}`, data: { reference: s.reference, simulated: true } } }); res.status(201).json({ data: row }); }));
app.get("/api/v1/notifications", authenticate, allow("DISPATCHER", "FLEET_ADMIN"), route(async (_req, res) => res.json({ data: await prisma.notification.findMany({ orderBy: { createdAt: "desc" }, take: 100, select: { id: true, shipmentId: true, recipient: true, template: true, status: true, attempts: true, lastError: true, sentAt: true, createdAt: true } }) })));
app.post("/api/v1/notifications/:id/retry", authenticate, allow("DISPATCHER", "FLEET_ADMIN"), route(async (req, res) => { const row = await prisma.notification.update({ where: { id: req.params.id }, data: { status: "PENDING", attempts: 0, lastError: null } }); await queue.add("notification.send", { notificationId: row.id }, { jobId: `notification-${row.id}-retry-${Date.now()}`, attempts: 5, backoff: { type: "exponential", delay: 1000 } }); res.status(202).json({ data: { id: row.id, status: row.status } }); }));
}
