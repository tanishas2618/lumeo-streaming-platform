import { Schema, model } from "mongoose";

/**
 * One document represents one concurrent playback slot.
 * A user's slot can be reused after its lease expires or is released.
 */
const playbackLeaseSchema = new Schema(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    slot: {
      type: Number,
      required: true,
      min: 0,
    },
    profile: {
      type: Schema.Types.ObjectId,
      ref: "Profile",
      required: true,
    },
    session: {
      type: Schema.Types.ObjectId,
      ref: "Session",
      required: true,
    },
    tokenHash: {
      type: String,
      required: true,
      select: false,
    },
    contentKind: {
      type: String,
      enum: ["movie", "episode"],
      required: true,
    },
    contentId: {
      type: String,
      required: true,
    },
    heartbeatAt: {
      type: Date,
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    revokedAt: {
      type: Date,
    },
  },
  { timestamps: true },
);

// A user can own only one lease in each slot.
playbackLeaseSchema.index(
  { user: 1, slot: 1 },
  { unique: true },
);

playbackLeaseSchema.index({ user: 1, expiresAt: 1 });
playbackLeaseSchema.index({ session: 1, revokedAt: 1 });

export const PlaybackLease = model(
  "PlaybackLease",
  playbackLeaseSchema,
);