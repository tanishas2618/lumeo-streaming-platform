import type { RequestHandler } from "express";
import * as sessionService from "../services/session.service";
import { clearAuthCookies } from "../utils/cookies";

export const list: RequestHandler = async (req, res) => {
  res.json({ sessions: await sessionService.listSessions(req.auth!.userId, req.auth!.sessionId) });
};

export const revoke: RequestHandler = async (req, res) => {
  const id = String(req.params.id);
  await sessionService.revokeSession(req.auth!.userId, id);
  if (id === req.auth!.sessionId) clearAuthCookies(res);
  res.status(204).end();
};

export const revokeOthers: RequestHandler = async (req, res) => {
  res.json({ revoked: await sessionService.revokeOthers(req.auth!.userId, req.auth!.sessionId) });
};

export const revokeAll: RequestHandler = async (req, res) => {
  const revoked = await sessionService.revokeAll(req.auth!.userId);
  clearAuthCookies(res);
  res.json({ revoked });
};
