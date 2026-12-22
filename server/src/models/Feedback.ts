import { Schema, model } from "mongoose";

export const FEEDBACK_TYPES = ["more_like_this", "not_interested", "already_watched"] as const;

/** One row per profile and title; a newer choice replaces the older one. */
const feedbackSchema = new Schema(
  {
    profile: { type: Schema.Types.ObjectId, ref: "Profile", required: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    title: { type: Schema.Types.ObjectId, ref: "Title", required: true },
    type: { type: String, enum: FEEDBACK_TYPES, required: true },
  },
  { timestamps: true },
);
feedbackSchema.index({ profile: 1, title: 1 }, { unique: true });

export const Feedback = model("Feedback", feedbackSchema);
