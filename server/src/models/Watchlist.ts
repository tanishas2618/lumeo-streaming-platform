import { Schema, model } from "mongoose";

const watchlistSchema = new Schema(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    profile: {
      type: Schema.Types.ObjectId,
      ref: "Profile",
      required: true,
    },
    title: {
      type: Schema.Types.ObjectId,
      ref: "Title",
      required: true,
    },
  },
  { timestamps: true },
);

watchlistSchema.index({ profile: 1, title: 1 }, { unique: true });
watchlistSchema.index({ profile: 1, createdAt: -1 });
watchlistSchema.index({ user: 1 });

export const Watchlist = model("Watchlist", watchlistSchema);
