import { createHash } from "node:crypto";
import { Prisma, PrismaClient } from "@prisma/client";
import { Router, type Request } from "express";
import { verifyWebhookSignature } from "./webhook-security.js";

declare global {
  namespace Express {
    interface Request { rawBody?: Buffer }
  }
}

export function createWebhookRouter(prisma: PrismaClient) {
  const router = Router();
  router.post("/:provider", async (req: Request, res) => {
    const secret = process.env.WEBHOOK_HMAC_SECRET;
    if (!secret) return res.status(503).json({ error: { code: "WEBHOOK_DISABLED", message: "Webhook verification is not configured" } });
    const provider = req.params.provider;
    const eventId = req.header("x-routesphere-event-id") ?? "";
    const timestamp = req.header("x-routesphere-timestamp") ?? "";
    const signature = req.header("x-routesphere-signature") ?? "";
    const rawBody = req.rawBody;
    if (!/^[a-z0-9][a-z0-9_-]{0,39}$/.test(provider) || !/^[A-Za-z0-9._:-]{1,120}$/.test(eventId) || !rawBody) {
      return res.status(400).json({ error: { code: "INVALID_WEBHOOK", message: "Webhook headers or payload are invalid" } });
    }
    if (!verifyWebhookSignature({ rawBody, timestamp, signature, secret, provider, eventId })) {
      return res.status(401).json({ error: { code: "INVALID_WEBHOOK_SIGNATURE", message: "Webhook signature is invalid or expired" } });
    }
    let payload: unknown;
    try { payload = JSON.parse(rawBody.toString("utf8")); }
    catch { return res.status(400).json({ error: { code: "INVALID_WEBHOOK", message: "Webhook body must be valid JSON" } }); }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return res.status(400).json({ error: { code: "INVALID_WEBHOOK", message: "Webhook body must be a JSON object" } });
    }
    try {
      const event = await prisma.webhookEvent.create({ data: {
        provider,
        eventId,
        signatureTimestamp: new Date(Number(timestamp) * 1000),
        payloadHash: createHash("sha256").update(rawBody).digest("hex"),
        payload: payload as Prisma.InputJsonValue,
      } });
      return res.status(202).json({ data: { id: event.id, accepted: true } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return res.status(409).json({ error: { code: "WEBHOOK_REPLAY", message: "This provider event was already received" } });
      }
      return res.status(500).json({ error: { code: "WEBHOOK_STORAGE_FAILED", message: "Webhook could not be recorded" } });
    }
  });
  return router;
}
