import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { env } from "../config/env";

export type Role = "user" | "admin";
export type AccessPayload = { sub: string; sid: string; role: Role };

export function signAccessToken(payload: AccessPayload): string {
  return jwt.sign(payload, env.ACCESS_TOKEN_SECRET, {
    algorithm: "HS256",
    expiresIn: env.ACCESS_TOKEN_TTL_MIN * 60,
  });
}

export function verifyAccessToken(token: string): AccessPayload {
  const decoded = jwt.verify(token, env.ACCESS_TOKEN_SECRET, { algorithms: ["HS256"] });
  if (typeof decoded === "string") throw new Error("Invalid token");
  const { sub, sid, role } = decoded as Partial<AccessPayload>;
  if (!sub || !sid || !role) throw new Error("Invalid token");
  return { sub, sid, role };
}

/** Opaque random refresh token. Only its SHA-256 hash is stored in the database. */
export const newRefreshToken = (): string => crypto.randomBytes(48).toString("base64url");
export const hashToken = (token: string): string => crypto.createHash("sha256").update(token).digest("hex");
