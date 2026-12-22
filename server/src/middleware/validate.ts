import type { RequestHandler } from "express";
import type { ZodType } from "zod";
import { AppError } from "../utils/AppError";

function fail(error: { issues: Array<{ path: PropertyKey[]; message: string }> }): never {
  const details: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join(".") || "body";
    if (!details[key]) details[key] = issue.message;
  }
  throw new AppError(400, "Validation failed", details);
}

/** Validates and replaces req.body. */
export const validateBody =
  (schema: ZodType): RequestHandler =>
  (req, _res, next) => {
    const result = schema.safeParse(req.body ?? {});
    if (!result.success) fail(result.error);
    req.body = result.data;
    next();
  };

/** Validates req.query; the parsed result is read from res.locals.query. */
export const validateQuery =
  (schema: ZodType): RequestHandler =>
  (req, res, next) => {
    const result = schema.safeParse(req.query);
    if (!result.success) fail(result.error);
    res.locals.query = result.data;
    next();
  };
