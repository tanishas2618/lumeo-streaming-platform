import { Schema, model } from "mongoose";
import { cleanJSON } from "./plugins";

/** Append-only record of admin actions. */
const auditLogSchema = new Schema({
  actor: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  actorEmail: { type: String, required: true },
  action: { type: String, required: true, index: true },
  target: { type: String },
  summary: { type: String, required: true },
  ip: { type: String },
  createdAt: { type: Date, default: () => new Date(), index: true },
});
cleanJSON(auditLogSchema);
export const AuditLog = model("AuditLog", auditLogSchema);
