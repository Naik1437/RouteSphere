import { createHmac, timingSafeEqual } from "node:crypto";

export const WEBHOOK_TOLERANCE_SECONDS = 300;

// Signed message: `${timestamp}.${provider}.${eventId}.` followed by the exact raw body bytes.
// Binding provider and event id prevents replaying a valid body/signature under a different identity.
export function signWebhook(rawBody: Buffer, timestamp: string, secret: string, provider: string, eventId: string): string {
  return `sha256=${createHmac("sha256", secret).update(`${timestamp}.${provider}.${eventId}.`).update(rawBody).digest("hex")}`;
}

export function verifyWebhookSignature(input: {
  rawBody: Buffer;
  timestamp: string;
  signature: string;
  secret: string;
  provider: string;
  eventId: string;
  nowSeconds?: number;
}): boolean {
  if (!/^\d{10}$/.test(input.timestamp) || !/^sha256=[a-f0-9]{64}$/.test(input.signature)) return false;
  const eventSeconds = Number(input.timestamp);
  const now = input.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (Math.abs(now - eventSeconds) > WEBHOOK_TOLERANCE_SECONDS) return false;
  const expected = Buffer.from(signWebhook(input.rawBody, input.timestamp, input.secret, input.provider, input.eventId).slice(7), "hex");
  const supplied = Buffer.from(input.signature.slice(7), "hex");
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}
