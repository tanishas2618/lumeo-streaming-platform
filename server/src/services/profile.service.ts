import { isValidObjectId } from "mongoose";
import { MAX_PROFILES_PER_USER, Profile } from "../models/Profile";
import { AppError } from "../utils/AppError";

type ProfileInput = { name?: string; isKids?: boolean; avatarHue?: number };

async function findOwned(userId: string, id: string) {
  if (!isValidObjectId(id)) throw new AppError(404, "Profile not found");
  const profile = await Profile.findOne({ _id: id, user: userId });
  if (!profile) throw new AppError(404, "Profile not found");
  return profile;
}

export const listProfiles = (userId: string) => Profile.find({ user: userId }).sort({ createdAt: 1 });

export async function createProfile(userId: string, input: ProfileInput) {
  if ((await Profile.countDocuments({ user: userId })) >= MAX_PROFILES_PER_USER) {
    throw new AppError(409, `You can have at most ${MAX_PROFILES_PER_USER} profiles`);
  }
  return Profile.create({ ...input, user: userId });
}

export async function updateProfile(userId: string, id: string, input: ProfileInput) {
  const profile = await findOwned(userId, id);
  profile.set(input);
  return profile.save();
}

export async function deleteProfile(userId: string, id: string) {
  const profile = await findOwned(userId, id);
  if ((await Profile.countDocuments({ user: userId })) <= 1) {
    throw new AppError(409, "You must keep at least one profile");
  }
  await profile.deleteOne();
}
