import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import cookieParser from "cookie-parser";
import mongoose from "mongoose";
import { env } from "./config/env";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";
import authRoutes from "./routes/auth.routes";
import profileRoutes from "./routes/profile.routes";
import sessionRoutes from "./routes/session.routes";
import streamRoutes from "./routes/stream.routes";
import { continueRouter, progressRouter } from "./routes/progress.routes";
import billingRoutes from "./routes/billing.routes";
import * as billing from "./services/billing.service";
import recommendationRoutes from "./routes/recommendation.routes";
import adminRoutes from "./routes/admin.routes";
import { imageDir } from "./services/upload";
import titleRoutes from "./routes/title.routes";
import watchlistRoutes from "./routes/watchlist.routes";

const app = express();
if (env.TRUST_PROXY > 0) app.set("trust proxy", env.TRUST_PROXY);

app.use(helmet({ crossOriginResourcePolicy: { policy: "same-site" } }));
app.use(cors({ origin: env.CLIENT_URL, credentials: true, exposedHeaders: ["Content-Range", "Accept-Ranges", "Content-Length"] }));
// The webhook signature covers the exact bytes Razorpay sent, so this route reads the raw body.
app.post("/api/billing/webhook", express.raw({ type: "application/json", limit: "1mb" }), async (req, res) => {
  const h = req.headers;
  res.json(await billing.handleWebhook(req.body as Buffer, h["x-razorpay-signature"] as string | undefined, h["x-razorpay-event-id"] as string | undefined));
});
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());
if (env.NODE_ENV !== "test") app.use(morgan("dev"));

app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    database: mongoose.connection.readyState === 1 ? "connected" : "disconnected",
    time: new Date().toISOString(),
  });
});

app.use("/media/images", express.static(imageDir, { maxAge: "7d", index: false, dotfiles: "deny" }));
app.use("/api/auth", authRoutes);
app.use("/api/profiles", profileRoutes);
app.use("/api/sessions", sessionRoutes);
app.use("/api/billing", billingRoutes);
app.use("/api/recommendations", recommendationRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/titles", titleRoutes);
app.use("/api/stream", streamRoutes);
app.use("/api/progress", progressRouter);
app.use("/api/continue-watching", continueRouter);
app.use("/api/watchlist", watchlistRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
