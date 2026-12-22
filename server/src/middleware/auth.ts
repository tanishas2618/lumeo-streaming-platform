import type { RequestHandler } from "express";
import { Types } from "mongoose";
import { Session } from "../models/Session";
import { AppError } from "../utils/AppError";
import { ACCESS_COOKIE } from "../utils/cookies";
import { verifyAccessToken, type Role } from "../utils/token";

/**
 * Requires a valid access token AND an active session. Checking the session on
 * every request is what makes "log out" and "terminate device" take effect at once.
 */
export const requireAuth: RequestHandler = async (req, _res, next) => {
  const token = req.cookies?.[ACCESS_COOKIE];
  if (!token) throw new AppError(401, "Authentication required");

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch {
    throw new AppError(401, "Session expired. Please sign in again.");
  }

  if (!Types.ObjectId.isValid(payload.sid)) throw new AppError(401, "Session expired. Please sign in again.");
  const active = await Session.exists({
    _id: payload.sid,
    user: payload.sub,
    revokedAt: { $exists: false },
    expiresAt: { $gt: new Date() },
  });
  if (!active) throw new AppError(401, "Session expired. Please sign in again.");

  req.auth = { userId: payload.sub, sessionId: payload.sid, role: payload.role };
  next();
};

export const requireRole =
  (...roles: Role[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.auth || !roles.includes(req.auth.role)) throw new AppError(403, "You do not have permission to do that");
    next();
  };
