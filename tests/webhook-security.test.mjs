import test from "node:test";
import assert from "node:assert/strict";
import { signWebhook, verifyWebhookSignature } from "../services/api/src/webhook-security.ts";

const secret = "RouteSphere-webhook-test-secret-only";
const rawBody = Buffer.from('{"event":"shipment.updated"}');
const timestamp = "1700000000";

test("verifies timestamped HMAC against the exact raw payload", () => {
  const signature = signWebhook(rawBody, timestamp, secret);
  assert.equal(verifyWebhookSignature({ rawBody, timestamp, signature, secret, nowSeconds: 1_700_000_000 }), true);
  assert.equal(verifyWebhookSignature({ rawBody: Buffer.from(`${rawBody} `), timestamp, signature, secret, nowSeconds: 1_700_000_000 }), false);
  assert.equal(verifyWebhookSignature({ rawBody, timestamp, signature: `sha256=${"0".repeat(64)}`, secret, nowSeconds: 1_700_000_000 }), false);
});

test("rejects expired timestamps and malformed signature headers", () => {
  const signature = signWebhook(rawBody, timestamp, secret);
  assert.equal(verifyWebhookSignature({ rawBody, timestamp, signature, secret, nowSeconds: 1_700_000_300 }), true);
  assert.equal(verifyWebhookSignature({ rawBody, timestamp, signature, secret, nowSeconds: 1_700_000_301 }), false);
  assert.equal(verifyWebhookSignature({ rawBody, timestamp: "bad", signature, secret, nowSeconds: 1_700_000_000 }), false);
  assert.equal(verifyWebhookSignature({ rawBody, timestamp, signature: "sha256=bad", secret, nowSeconds: 1_700_000_000 }), false);
});
