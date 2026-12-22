import type { ErrorRequestHandler, RequestHandler } from "express";
import { env } from "../config/env";
import { AppError } from "../utils/AppError";

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({ message: "Route not found" });
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof AppError) {
    res.status(err.status).json({ message: err.message, ...(err.details ? { details: err.details } : {}) });
    return;
  }
  // Input that failed Zod validation
  if (err?.name === "ZodError") {
    const first = err.issues?.[0];
    res.status(400).json({ message: first ? `${first.path.join(".") || "Request"}: ${first.message}` : "Invalid request" });
    return;
  }
  // Malformed JSON body
  if (err?.type === "entity.parse.failed") {
    res.status(400).json({ message: "Invalid JSON body" });
    return;
  }
  // Duplicate key (e.g. unique email race)
  if (err?.code === 11000) {
    res.status(409).json({ message: "That value is already in use" });
    return;
  }
  // Bad ObjectId etc.
  if (err?.name === "CastError") {
    res.status(400).json({ message: "Invalid identifier" });
    return;
  }
  console.error(err);
  res.status(500).json({ message: env.NODE_ENV === "production" ? "Something went wrong" : String(err?.message ?? err) });
};
