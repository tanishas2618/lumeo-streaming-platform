import { cleanJSON } from "./plugins";
import { Schema, model } from "mongoose";

/** Every sign-in attempt. Used to recognise known devices and, later, for the admin login-activity report. */
const loginEventSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User" },
    email: { type: String, required: true, lowercase: true },
    success: { type: Boolean, required: true },
    suspicious: { type: Boolean, default: false },
    reason: { type: String },
    ip: { type: String },
    userAgent: { type: String },
    deviceKey: { type: String },
    createdAt: { type: Date, default: () => new Date() },
  },
  { versionKey: false },
);
loginEventSchema.index({ email: 1, success: 1, createdAt: -1 });
loginEventSchema.index({ user: 1, success: 1, deviceKey: 1 });
loginEventSchema.index({ createdAt: -1 });
// Keep 90 days of history.
loginEventSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 86_400 });

cleanJSON(loginEventSchema);
export const LoginEvent = model("LoginEvent", loginEventSchema);
