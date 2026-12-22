import { Schema, model } from "mongoose";
import { cleanJSON } from "./plugins";

const seasonSchema = new Schema(
  {
    title: { type: Schema.Types.ObjectId, ref: "Title", required: true },
    number: { type: Number, required: true, min: 1 },
  },
  { timestamps: true },
);
seasonSchema.index({ title: 1, number: 1 }, { unique: true });

cleanJSON(seasonSchema);
export const Season = model("Season", seasonSchema);
