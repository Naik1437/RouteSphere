// Drivers, vehicles, assignments, maintenance and fleet analytics.
import crypto from "node:crypto";
import type { Express, Response } from "express";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { Prisma, type ShipmentStatus } from "@prisma/client";
import { prisma, queue, refreshSecret, hash, accessToken } from "../context.js";
import { route, authenticate, allow, shipmentAccess, statuses, transitions, enqueueNotification, createNotification, serviceCall } from "../http.js";

export function registerFleetRoutes(app: Express) {
// Driver/fleet directory and vehicle operations.
app.get("/api/v1/drivers", authenticate, allow("DISPATCHER", "FLEET_ADMIN"), route(async (_req, res) => res.json({ data: await prisma.user.findMany({ where: { role: "DRIVER" }, select: { id: true, email: true, active: true, createdAt: true } }) })));
app.post("/api/v1/drivers", authenticate, allow("FLEET_ADMIN"), route(async (req, res) => { const p = z.object({ email: z.string().email(), password: z.string().min(12) }).safeParse(req.body); if (!p.success) return res.status(400).json({ error: { code: "INVALID_INPUT", message: "Driver details are invalid" } }); const u = await prisma.user.create({ data: { email: p.data.email.toLowerCase(), passwordHash: await bcrypt.hash(p.data.password, 12), role: "DRIVER" }, select: { id: true, email: true, role: true, active: true } }); res.status(201).json({ data: u }); }));
app.get("/api/v1/vehicles", authenticate, allow("DISPATCHER", "FLEET_ADMIN", "WAREHOUSE_OPERATOR"), route(async (_req, res) => res.json({ data: await prisma.vehicle.findMany({ include: { assignments: { where: { active: true } } }, orderBy: { registration: "asc" } }) })));
app.post("/api/v1/vehicles", authenticate, allow("FLEET_ADMIN"), route(async (req, res) => { const p = z.object({ registration: z.string().min(2).max(24), capacityKg: z.number().positive().max(100000), active: z.boolean().optional() }).safeParse(req.body); if (!p.success) return res.status(400).json({ error: { code: "INVALID_INPUT", message: "Vehicle details are invalid" } }); const v = await prisma.vehicle.create({ data: p.data }); res.status(201).json({ data: v }); }));
app.patch("/api/v1/vehicles/:id", authenticate, allow("FLEET_ADMIN"), route(async (req, res) => { const p = z.object({ capacityKg: z.number().positive().max(100000).optional(), active: z.boolean().optional() }).safeParse(req.body); if (!p.success || !Object.keys(p.data ?? {}).length) return res.status(400).json({ error: { code: "INVALID_INPUT", message: "Vehicle update is invalid" } }); const v = await prisma.vehicle.update({ where: { id: req.params.id }, data: p.data }); res.json({ data: v }); }));
app.get("/api/v1/assignments", authenticate, allow("DISPATCHER", "FLEET_ADMIN"), route(async (_req, res) => res.json({ data: await prisma.assignment.findMany({ where: { active: true }, include: { shipment: true, driver: { select: { id: true, email: true } }, vehicle: true }, orderBy: { assignedAt: "desc" }, take: 100 }) })));
app.get("/api/v1/analytics/fleet", authenticate, allow("DISPATCHER", "FLEET_ADMIN"), route(async (_req, res) => { const [counts, vehicles, drivers, positions] = await Promise.all([prisma.shipment.groupBy({ by: ["status"], _count: { _all: true } }), prisma.vehicle.count({ where: { active: true } }), prisma.user.count({ where: { role: "DRIVER", active: true } }), prisma.gpsProjection.count()]); res.json({ data: { shipmentCounts: counts.map(x => ({ status: x.status, count: x._count._all })), activeVehicles: vehicles, activeDrivers: drivers, trackedShipments: positions } }); }));
// Maintenance and bounded, private proof-of-delivery persistence in PostgreSQL.
app.get("/api/v1/maintenance", authenticate, allow("FLEET_ADMIN", "DISPATCHER"), route(async (_req, res) => res.json({ data: await prisma.maintenance.findMany({ include: { vehicle: true }, orderBy: { createdAt: "desc" }, take: 100 }) })));
app.post("/api/v1/maintenance", authenticate, allow("FLEET_ADMIN"), route(async (req, res) => { const p = z.object({ vehicleId: z.string(), shipmentId: z.string().optional(), description: z.string().min(3).max(500), dueAt: z.string().datetime().optional() }).safeParse(req.body); if (!p.success) return res.status(400).json({ error: { code: "INVALID_INPUT", message: "Maintenance request is invalid" } }); const row = await prisma.maintenance.create({ data: { ...p.data, dueAt: p.data.dueAt ? new Date(p.data.dueAt) : undefined } }); res.status(201).json({ data: row }); }));
app.patch("/api/v1/maintenance/:id/complete", authenticate, allow("FLEET_ADMIN"), route(async (req, res) => { const row = await prisma.maintenance.update({ where: { id: req.params.id }, data: { completedAt: new Date() } }); res.json({ data: row }); }));
}
