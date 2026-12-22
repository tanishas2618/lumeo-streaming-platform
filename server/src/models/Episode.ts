import { Schema, model } from "mongoose";
import { cleanJSON } from "./plugins";

const episodeSchema = new Schema(
  {
    title: { type: Schema.Types.ObjectId, ref: "Title", required: true, index: true },
    season: { type: Schema.Types.ObjectId, ref: "Season", required: true },
    seasonNumber: { type: Number, required: true, min: 1 },
    number: { type: Number, required: true, min: 1 },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    runtime: { type: Number, min: 1 },
    summary: { type: String, maxlength: 1000, default: "" },
    introStart: { type: Number, min: 0 },
    introEnd: { type: Number, min: 0 },
    videoKey: { type: String },
  },
  { timestamps: true },
);
episodeSchema.index({ season: 1, number: 1 }, { unique: true });

cleanJSON(episodeSchema, (r) => {
  r.hasVideo = Boolean(r.videoKey);
  delete r.videoKey;
});
export const Episode = model("Episode", episodeSchema);
