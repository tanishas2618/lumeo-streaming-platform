import type { RequestHandler } from "express";
import { env } from "../config/env";
import { getBilling } from "../services/billing.service";
import { AppError } from "../utils/AppError";

/**
 * Blocks everything that is not account management or payment recovery unless the
 * user has an active plan. Admins are exempt. Use after requireAuth.
 */
export const requireSubscription: RequestHandler = async (req, _res, next) => {
  if (!env.ENFORCE_SUBSCRIPTION || req.auth!.role === "admin") return next();
  const billing = await getBilling(req.auth!.userId);
  if (billing.status !== "active") throw new AppError(402, "An active plan is required");
  next();
};
