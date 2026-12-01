// Warehouses and ordered receiving/handling events.
import crypto from "node:crypto";
import type { Express, Response } from "express";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { Prisma, type ShipmentStatus } from "@prisma/client";
import { prisma, queue, refreshSecret, hash, accessToken } from "../context.js";
import { route, authenticate, allow, shipmentAccess, statuses, transitions, enqueueNotification, createNotification, serviceCall } from "../http.js";

export function registerWarehouseRoutes(app: Express) {
// Warehouse receiving and ordered handling actions.
app.get("/api/v1/warehouses", authenticate, allow("DISPATCHER", "WAREHOUSE_OPERATOR", "FLEET_ADMIN"), route(async (_req, res) => res.json({ data: await prisma.warehouse.findMany({ where: { active: true }, orderBy: { code: "asc" } }) })));
app.post("/api/v1/warehouses", authenticate, allow("FLEET_ADMIN"), route(async (req, res) => { const p = z.object({ code: z.string().min(2).max(20), name: z.string().min(2).max(100) }).safeParse(req.body); if (!p.success) return res.status(400).json({ error: { code: "INVALID_INPUT", message: "Warehouse details are invalid" } }); res.status(201).json({ data: await prisma.warehouse.create({ data: p.data }) }); }));
app.post("/api/v1/warehouse/events", authenticate, allow("WAREHOUSE_OPERATOR"), route(async (req, res) => { const p = z.object({ shipmentId: z.string(), warehouseId: z.string(), action: z.enum(["RECEIVED", "PICKED", "PACKED", "RELEASED"]), idempotencyKey: z.string().min(8) }).safeParse(req.body); if (!p.success) return res.status(400).json({ error: { code: "INVALID_INPUT", message: "Warehouse event is invalid" } }); if (p.data.warehouseId !== req.principal!.warehouseId) return res.status(403).json({ error: { code: "FORBIDDEN", message: "Warehouse assignment mismatch" } }); const order = ["RECEIVED", "PICKED", "PACKED", "RELEASED"]; try { const row = await prisma.$transaction(async tx => { await tx.$queryRaw`SELECT id FROM "Shipment" WHERE id=${p.data.shipmentId} FOR UPDATE`; const s = await tx.shipment.findFirst({ where: { id: p.data.shipmentId, warehouseId: p.data.warehouseId } }); if (!s) throw new Error("NOT_FOUND"); const last = await tx.warehouseEvent.findFirst({ where: { shipmentId: p.data.shipmentId }, orderBy: { occurredAt: "desc" } }); if (order.indexOf(p.data.action) !== order.indexOf(last?.action ?? "RECEIVED") + (last ? 1 : 0)) throw new Error("ORDER"); const event = await tx.warehouseEvent.create({ data: { ...p.data, actorId: req.principal!.sub } }); if (p.data.action === "RELEASED" && s.status === "CREATED") { await tx.shipment.update({ where: { id: s.id }, data: { status: "READY" } }); await tx.statusTransition.create({ data: { shipmentId: s.id, fromStatus: "CREATED", toStatus: "READY", actorId: req.principal!.sub, idempotencyKey: `warehouse-release:${p.data.idempotencyKey}` } }); } return event; }); res.status(201).json({ data: row }); } catch { res.status(409).json({ error: { code: "WAREHOUSE_SEQUENCE", message: "Warehouse event is duplicate, out of sequence, or outside operator scope" } }); } }));
}
