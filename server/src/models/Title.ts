import { Schema, model } from "mongoose";
import { cleanJSON } from "./plugins";

export const MATURITY_LEVELS = ["U", "U/A 7+", "U/A 13+", "U/A 16+", "A"] as const;

const titleSchema = new Schema(
  {
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    type: { type: String, enum: ["movie", "series"], required: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    year: { type: Number, required: true, min: 1888 },
    maturity: { type: String, enum: MATURITY_LEVELS, required: true },
    runtime: { type: Number, min: 1 },
    genres: { type: [String], default: [] },
    synopsis: { type: String, required: true, maxlength: 2000 },
    language: { type: String, default: "English" },
    cast: { type: [String], default: [] },
    posterUrl: { type: String },
    backdropUrl: { type: String },
    // File name inside VIDEO_DIR (movies only). Never sent to clients; they get `hasVideo`.
    videoKey: { type: String },
    featured: { type: Boolean, default: false },
    published: { type: Boolean, default: true },
  },
  { timestamps: true },
);
titleSchema.index({ published: 1, type: 1, createdAt: -1 });
titleSchema.index({ published: 1, genres: 1 });
titleSchema.index({ published: 1, featured: 1 });
cleanJSON(titleSchema, (r) => {
  r.hasVideo = Boolean(r.videoKey);
  delete r.videoKey;
});

export const Title = model("Title", titleSchema);
