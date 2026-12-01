// Shared infrastructure clients and security configuration for the API.
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { PrismaClient, type Role } from "@prisma/client";
import { Queue } from "bullmq";
import Redis from "ioredis";
import "dotenv/config";
export const onVercel = process.env.VERCEL === "1";
if (onVercel) {
  for (const key of ["DATABASE_URL", "REDIS_URL", "JWT_ACCESS_SECRET", "JWT_REFRESH_SECRET", "INTERNAL_SERVICE_TOKEN", "WEBHOOK_HMAC_SECRET"]) {
    const value = process.env[key];
    if (!value || (key.endsWith("SECRET") || key === "INTERNAL_SERVICE_TOKEN") && (value.length < 32 || value.includes("change_me") || value.includes("local_only"))) {
      throw new Error(`Required cloud configuration missing or unsafe: ${key}`);
    }
  }
  if (process.env.JWT_ACCESS_SECRET === process.env.JWT_REFRESH_SECRET) throw new Error("JWT secrets must be distinct");
}
// Keep local defaults; managed PostgreSQL can need more time after a cold start.
export const prisma = new PrismaClient(onVercel ? {
  transactionOptions: { maxWait: 10_000, timeout: 25_000 },
} : undefined);
export const redis = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379", { maxRetriesPerRequest: onVercel ? 1 : null });
export const queue = new Queue("routesphere-events", { connection: redis });
export const port = Number(process.env.API_PORT ?? 4010);
export const accessSecret = process.env.JWT_ACCESS_SECRET ?? "local_only_change_to_32_chars_minimum";
export const refreshSecret = process.env.JWT_REFRESH_SECRET ?? "local_only_change_to_32_chars_minimum";
export const serviceToken = process.env.INTERNAL_SERVICE_TOKEN ?? "local_service_token_change_me";
export const roles: Role[] = ["DISPATCHER", "DRIVER", "WAREHOUSE_OPERATOR", "CUSTOMER", "FLEET_ADMIN"];
export const hash = (value: string) => crypto.createHash("sha256").update(value).digest("hex");
export const accessToken = (u: { id: string; role: Role; warehouseId?: string | null }) => jwt.sign({ sub: u.id, role: u.role, warehouseId: u.warehouseId ?? undefined }, accessSecret, { expiresIn: (process.env.ACCESS_TOKEN_TTL ?? "15m") as jwt.SignOptions["expiresIn"] });
