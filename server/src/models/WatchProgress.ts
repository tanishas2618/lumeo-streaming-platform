import { Schema, model } from "mongoose";

/** Where a profile stopped watching a movie or an episode. One row per profile per item. */
const watchProgressSchema = new Schema(
  {
    profile: { type: Schema.Types.ObjectId, ref: "Profile", required: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    title: { type: Schema.Types.ObjectId, ref: "Title", required: true },
    episode: { type: Schema.Types.ObjectId, ref: "Episode" },
    kind: { type: String, enum: ["movie", "episode"], required: true },
    // "m:<titleId>" or "e:<episodeId>"
    contentKey: { type: String, required: true },
    positionSec: { type: Number, required: true, min: 0 },
    durationSec: { type: Number, required: true, min: 0 },
    completed: { type: Boolean, default: false },
    // Time the player made the request. Used to ignore delayed or retried writes that arrive late.
    clientTs: { type: Number },
  },
  { timestamps: true },
);
watchProgressSchema.index({ profile: 1, contentKey: 1 }, { unique: true });
watchProgressSchema.index({ profile: 1, updatedAt: -1 });
watchProgressSchema.index({ profile: 1, completed: 1, updatedAt: -1 });
watchProgressSchema.index({ profile: 1, title: 1 });
watchProgressSchema.index({ user: 1 });

export const WatchProgress = model("WatchProgress", watchProgressSchema);
