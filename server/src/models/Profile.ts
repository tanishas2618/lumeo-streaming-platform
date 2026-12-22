import { Schema, model } from "mongoose";
import { cleanJSON } from "./plugins";

export const MAX_PROFILES_PER_USER = 5;

const profileSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 30 },
    isKids: { type: Boolean, default: false },
    avatarHue: { type: Number, min: 0, max: 359, default: () => Math.floor(Math.random() * 360) },
  },
  { timestamps: true },
);
cleanJSON(profileSchema);

export const Profile = model("Profile", profileSchema);
