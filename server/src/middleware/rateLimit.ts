import { rateLimit } from "express-rate-limit";
import { env } from "../config/env";

/** Limits payment attempts, which create orders at Razorpay. */
export const billingLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skip: () => env.NODE_ENV === "test",
  message: { message: "Too many payment attempts. Please wait a few minutes." },
});

/** Slows down password guessing on login and registration. */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skip: () => env.NODE_ENV === "test",
  message: { message: "Too many attempts. Please try again in a few minutes." },
});

/** Slows repeated Parent PIN verification attempts. */
export const parentPinLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skip: () => env.NODE_ENV === "test",
  message: { message: "Too many PIN attempts. Please try again in 15 minutes." },
});

/** Limits password reset and email verification requests. */
export const sensitiveAuthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skip: () => env.NODE_ENV === "test",
  message: { message: "Too many security requests. Please try again later." },
});
