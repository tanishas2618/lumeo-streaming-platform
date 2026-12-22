import bcrypt from "bcryptjs";
import { User } from "../models/User";
import { Profile } from "../models/Profile";
import { Session } from "../models/Session";
import { AppError } from "../utils/AppError";

const BCRYPT_COST = 12;

export async function setParentPin(
  userId: string,
  currentPassword: string,
  pin: string,
) {
  const user = await User.findById(userId).select("+passwordHash");

  if (!user) {
    throw new AppError(401, "Authentication required");
  }

  const passwordMatches = await bcrypt.compare(
    currentPassword,
    user.passwordHash,
  );

  if (!passwordMatches) {
    throw new AppError(400, "Current password is incorrect");
  }

  user.parentPinHash = await bcrypt.hash(pin, BCRYPT_COST);
  await user.save();

  return { configured: true };
}

export async function selectProfile(
  userId: string,
  sessionId: string,
  profileId: string,
  pin?: string,
) {
  const profile = await Profile.findOne({
    _id: profileId,
    user: userId,
  });

  if (!profile) {
    throw new AppError(404, "Profile not found");
  }

  if (!profile.isKids) {
    const user = await User.findById(userId).select("+parentPinHash");

    if (!user) {
      throw new AppError(401, "Authentication required");
    }

    if (user.parentPinHash) {
      if (!pin || !(await bcrypt.compare(pin, user.parentPinHash))) {
        throw new AppError(403, "Incorrect Parent PIN");
      }
    }
  }

  const session = await Session.findOneAndUpdate(
    {
      _id: sessionId,
      user: userId,
      revokedAt: { $exists: false },
      expiresAt: { $gt: new Date() },
    },
    { $set: { activeProfile: profile._id } },
    { new: true },
  );

  if (!session) {
    throw new AppError(401, "Session expired. Please sign in again.");
  }

  return profile;
}
