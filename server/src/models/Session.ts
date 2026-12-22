import { Schema, model } from "mongoose";

/** One row per signed-in device. Refresh tokens are stored hashed. */
const sessionSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    activeProfile: { type: Schema.Types.ObjectId, ref: "Profile" },
    refreshTokenHash: { type: String, required: true, unique: true },
    previousRefreshTokenHash: { type: String, index: true },
    userAgent: { type: String },
    deviceLabel: { type: String },
    deviceKey: { type: String },
    ip: { type: String },
    lastUsedAt: { type: Date, default: () => new Date() },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date },
  },
  { timestamps: true },
);

// MongoDB removes expired sessions automatically.
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const Session = model("Session", sessionSchema);
