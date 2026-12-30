import type { Request, RequestHandler } from "express";
import * as authService from "../services/auth.service";
import { REFRESH_COOKIE, clearAuthCookies, setAuthCookies } from "../utils/cookies";

const meta = (req: Request) => ({ userAgent: req.get("user-agent"), ip: req.ip });

type PublicUser = { id: string; name: string; email: string; role: string };
const publicUser = (u: PublicUser) => ({ id: u.id, name: u.name, email: u.email, role: u.role });

export const register: RequestHandler = async (req, res) => {
  const { user, tokens } = await authService.register(req.body, meta(req));
  setAuthCookies(res, tokens.access, tokens.refresh);
  res.status(201).json({ user: publicUser(user) });
};

export const login: RequestHandler = async (req, res) => {
  const { user, tokens } = await authService.login(req.body, meta(req));
  setAuthCookies(res, tokens.access, tokens.refresh);
  res.json({ user: publicUser(user) });
};

export const refresh: RequestHandler = async (req, res) => {
  try {
    const { user, tokens } = await authService.refresh(req.cookies?.[REFRESH_COOKIE]);
    setAuthCookies(res, tokens.access, tokens.refresh);
    res.json({ user: publicUser(user) });
  } catch (err) {
    clearAuthCookies(res);
    throw err;
  }
};

export const logout: RequestHandler = async (req, res) => {
  if (req.auth) await authService.logout(req.auth.sessionId);
  clearAuthCookies(res);
  res.status(204).end();
};

export const me: RequestHandler = async (req, res) => {
  const user = await authService.getUser(req.auth!.userId);
  res.json({ user: publicUser(user) });
};

export const changePassword: RequestHandler = async (req, res) => {
  await authService.changePassword(req.auth!.userId, req.auth!.sessionId, req.body);
  res.status(204).end();
};

export const forgotPassword: RequestHandler = async (req, res) => {
  await authService.requestPasswordReset(req.body.email);
  res.json({
    message: "If an account exists with that email, a password reset link has been sent.",
  });
};

export const resetPassword: RequestHandler = async (req, res) => {
  await authService.resetPassword(req.body.token, req.body.newPassword);
  clearAuthCookies(res);
  res.json({ message: "Password reset successfully. Please sign in again." });
};

export const verifyEmail: RequestHandler = async (req, res) => {
  await authService.verifyEmail(req.body.token);
  res.json({ message: "Email verified successfully." });
};

export const resendVerification: RequestHandler = async (req, res) => {
  await authService.resendVerification(req.body.email);
  res.json({
    message: "If verification is needed, a new verification link has been sent.",
  });
};
