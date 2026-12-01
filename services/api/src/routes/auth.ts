// Login, refresh-token rotation with replay detection, and logout.
import crypto from "node:crypto";
import type { Express, Response } from "express";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { Prisma, type ShipmentStatus } from "@prisma/client";
import { prisma, queue, refreshSecret, hash, accessToken } from "../context.js";
import { route, authenticate, allow, shipmentAccess, statuses, transitions, enqueueNotification, createNotification, serviceCall } from "../http.js";

export function registerAuthRoutes(app: Express) {
const issueRefresh = async (userId: string) => {
  const token = jwt.sign({ sub: userId, jti: crypto.randomUUID() }, refreshSecret, { expiresIn: `${Number(process.env.REFRESH_TOKEN_TTL_DAYS ?? 14)}d` as jwt.SignOptions["expiresIn"] });
  const decoded = jwt.decode(token) as jwt.JwtPayload;
  const row = await prisma.refreshToken.create({ data: { tokenHash: hash(token), userId, expiresAt: new Date((decoded.exp ?? 0) * 1000) } });
  return { token, row };
};
const newRefreshToken = (userId: string) => jwt.sign({ sub: userId, jti: crypto.randomUUID() }, refreshSecret, { expiresIn: `${Number(process.env.REFRESH_TOKEN_TTL_DAYS ?? 14)}d` as jwt.SignOptions["expiresIn"] });
const setRefreshCookie = (res: Response, token: string) => res.cookie("refreshToken", token, { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/api/v1/auth", maxAge: 14 * 86_400_000 });
app.post("/api/v1/auth/login", route(async (req, res) => {
  const p = z.object({ email: z.string().email(), password: z.string().min(10) }).safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: { code: "INVALID_INPUT", message: "Valid email and password are required" } });
  const user = await prisma.user.findUnique({ where: { email: p.data.email.toLowerCase() } });
  if (!user?.active || !(await bcrypt.compare(p.data.password, user.passwordHash))) return res.status(401).json({ error: { code: "INVALID_CREDENTIALS", message: "Email or password is incorrect" } });
  const refresh = await issueRefresh(user.id); setRefreshCookie(res, refresh.token);
  res.json({ accessToken: accessToken(user), user: { id: user.id, email: user.email, role: user.role } });
}));
app.post("/api/v1/auth/refresh", route(async (req, res) => {
  const old = req.cookies?.refreshToken;
  if (!old) return res.status(401).json({ error: { code: "UNAUTHENTICATED", message: "Refresh token required" } });
  try {
    const claims = jwt.verify(old, refreshSecret) as jwt.JwtPayload;
    const stored = await prisma.refreshToken.findUnique({ where: { tokenHash: hash(old) } });
    if (!stored || stored.revokedAt || stored.expiresAt <= new Date()) throw new Error("invalid token");
    const replacementToken = newRefreshToken(stored.userId); const decoded = jwt.decode(replacementToken) as jwt.JwtPayload;
    await prisma.$transaction(async tx => { const next = await tx.refreshToken.create({ data: { tokenHash: hash(replacementToken), userId: stored.userId, expiresAt: new Date((decoded.exp ?? 0) * 1000) } }); const revoked = await tx.refreshToken.updateMany({ where: { id: stored.id, revokedAt: null, expiresAt: { gt: new Date() } }, data: { revokedAt: new Date(), replacedById: next.id } }); if (!revoked.count) throw new Error("REFRESH_REPLAY"); });
    const user = await prisma.user.findUniqueOrThrow({ where: { id: claims.sub as string } });
    setRefreshCookie(res, replacementToken); return res.json({ accessToken: accessToken(user), user: { id: user.id, email: user.email, role: user.role } });
  } catch { return res.status(401).json({ error: { code: "TOKEN_INVALID", message: "Refresh token is invalid" } }); }
}));
app.post("/api/v1/auth/logout", authenticate, route(async (req, res) => { const t = req.cookies?.refreshToken; if (t) await prisma.refreshToken.updateMany({ where: { tokenHash: hash(t), userId: req.principal!.sub, revokedAt: null }, data: { revokedAt: new Date() } }); res.clearCookie("refreshToken", { httpOnly: true, sameSite: "strict", path: "/api/v1/auth" }); res.status(204).end(); }));
}
