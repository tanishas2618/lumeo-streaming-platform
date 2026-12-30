import { isValidObjectId } from "mongoose";
import { Session } from "../models/Session";
import { User } from "../models/User";
import { AppError } from "../utils/AppError";
import * as emails from "./emails";

const active = (userId: string) => ({ user: userId, revokedAt: { $exists: false }, expiresAt: { $gt: new Date() } });

export async function listSessions(userId: string, currentSessionId: string) {
  const sessions = await Session.find(active(userId)).sort({ lastUsedAt: -1 });
  // Token hashes and raw user agents are never returned.
  return sessions.map((s) => ({
    id: s.id as string,
    device: s.deviceLabel ?? "Unknown device",
    ip: s.ip ?? null,
    createdAt: s.createdAt,
    lastUsedAt: s.lastUsedAt,
    expiresAt: s.expiresAt,
    current: s.id === currentSessionId,
  }));
}

export async function revokeSession(userId: string, sessionId: string): Promise<void> {
  if (!isValidObjectId(sessionId)) throw new AppError(404, "Session not found");
  const result = await Session.updateOne({ _id: sessionId, ...active(userId) }, { revokedAt: new Date() });
  if (result.matchedCount === 0) throw new AppError(404, "Session not found");
}

export async function revokeOthers(userId: string, currentSessionId: string): Promise<number> {
  const result = await Session.updateMany({ ...active(userId), _id: { $ne: currentSessionId } }, { revokedAt: new Date() });
  return result.modifiedCount;
}

export async function revokeAll(userId: string): Promise<number> {
  const result = await Session.updateMany(active(userId), { revokedAt: new Date() });
  const user = await User.findById(userId);
  if (user) void emails.sendSignedOutEverywhere(user);
  return result.modifiedCount;
}
