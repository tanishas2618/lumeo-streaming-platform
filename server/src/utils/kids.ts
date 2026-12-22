import { isValidObjectId } from "mongoose";
import { Profile } from "../models/Profile";
import { AppError } from "./AppError";

export const KIDS_MATURITY = ["U", "U/A 7+"];
export const kidsSafe = (maturity: string) => KIDS_MATURITY.includes(maturity);

/** No profile is treated like a Kids profile, so dropping the parameter unlocks nothing. */
export async function assertCanWatch(userId: string, profileId: unknown, maturity: string) {
  let restricted = true;
  if (profileId !== undefined) {
    const profile = isValidObjectId(profileId) ? await Profile.findOne({ _id: profileId, user: userId }) : null;
    if (!profile) throw new AppError(404, "Profile not found");
    restricted = profile.isKids;
  }
  if (restricted && !kidsSafe(maturity)) throw new AppError(403, "Not available on this profile");
}
