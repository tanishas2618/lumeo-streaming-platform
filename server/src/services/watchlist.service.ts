import { isValidObjectId } from "mongoose";
import { Profile } from "../models/Profile";
import { Title } from "../models/Title";
import { Watchlist } from "../models/Watchlist";
import { kidsSafe } from "../utils/kids";
import { AppError } from "../utils/AppError";
import { clearRecommendationCache } from "./recommendation.service";

async function ownProfile(userId: string, profileId: string) {
  if (!isValidObjectId(profileId)) {
    throw new AppError(404, "Profile not found");
  }

  const profile = await Profile.findOne({
    _id: profileId,
    user: userId,
  });

  if (!profile) {
    throw new AppError(404, "Profile not found");
  }

  return profile;
}

export async function listWatchlist(userId: string, profileId: string) {
  const profile = await ownProfile(userId, profileId);

  const entries = await Watchlist.find({ profile: profile._id })
    .sort({ createdAt: -1 })
    .populate({
      path: "title",
      match: { published: true },
    });

  return entries
    .filter((entry) => {
      const title = entry.title as unknown as InstanceType<typeof Title> | null;
      return title && (!profile.isKids || kidsSafe(title.maturity));
    })
    .map((entry) => entry.title);
}

export async function addToWatchlist(
  userId: string,
  profileId: string,
  titleId: string,
) {
  const profile = await ownProfile(userId, profileId);

  if (!isValidObjectId(titleId)) {
    throw new AppError(404, "Title not found");
  }

  const title = await Title.findOne({
    _id: titleId,
    published: true,
  });

  if (!title) {
    throw new AppError(404, "Title not found");
  }

  if (profile.isKids && !kidsSafe(title.maturity)) {
    throw new AppError(403, "Not available on this profile");
  }

  try {
    await Watchlist.create({
      user: userId,
      profile: profile._id,
      title: title._id,
    });
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) {
      throw error;
    }
  }

  clearRecommendationCache(profileId);
  return { added: true };
}

export async function removeFromWatchlist(
  userId: string,
  profileId: string,
  titleId: string,
) {
  const profile = await ownProfile(userId, profileId);

  if (!isValidObjectId(titleId)) {
    throw new AppError(404, "Title not found");
  }

  const result = await Watchlist.deleteOne({
    user: userId,
    profile: profile._id,
    title: titleId,
  });

  if (result.deletedCount > 0) {
    clearRecommendationCache(profileId);
  }

  return { removed: result.deletedCount > 0 };
}
