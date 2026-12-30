import crypto from "node:crypto";
import { isValidObjectId } from "mongoose";
import { PlaybackLease } from "../models/PlaybackLease";
import { Profile } from "../models/Profile";
import { Session } from "../models/Session";
import { AppError } from "../utils/AppError";
import { assertCanStream, getPlaybackLimit } from "./billing.service";

const LEASE_MS = 90_000;
export const HEARTBEAT_INTERVAL_MS = 30_000;

type PlaybackKind = "movie" | "episode";

function hashToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function validId(value: string) {
  return isValidObjectId(value);
}

export async function startPlayback(input: {
  userId: string;
  sessionId: string;
  role: string;
  profileId: string;
  kind: PlaybackKind;
  contentId: string;
}) {
  const { userId, sessionId, role, profileId, kind, contentId } = input;

  if (!validId(profileId) || !validId(sessionId)) {
    throw new AppError(404, "Profile or session not found");
  }

  const [profile, session] = await Promise.all([
    Profile.findOne({ _id: profileId, user: userId }),
    Session.findOne({
      _id: sessionId,
      user: userId,
      revokedAt: { $exists: false },
      expiresAt: { $gt: new Date() },
    }),
  ]);

  if (!profile || !session) {
    throw new AppError(404, "Profile or session not found");
  }

  if (!contentId || contentId.length > 100) {
    throw new AppError(400, "Invalid content");
  }

  await assertCanStream(userId, role);

  const maxStreams = await getPlaybackLimit(userId, role);

  const now = new Date();
  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashToken(token);

  for (let slot = 0; slot < maxStreams; slot++) {
    const leaseData = {
      profile: profileId,
      session: sessionId,
      tokenHash,
      contentKind: kind,
      contentId,
      heartbeatAt: now,
      expiresAt: new Date(now.getTime() + LEASE_MS),
    };

    try {
      let lease = await PlaybackLease.findOneAndUpdate(
        {
          user: userId,
          slot,
          $or: [
            { expiresAt: { $lte: now } },
            { revokedAt: { $exists: true } },
          ],
        },
        {
          $set: leaseData,
          $unset: { revokedAt: 1 },
        },
        { new: true },
      );

      if (!lease) {
        lease = await PlaybackLease.create({
          user: userId,
          slot,
          ...leaseData,
        });
      }

      return {
        leaseId: lease.id,
        token,
        expiresAt: lease.expiresAt,
      };
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
    }
  }
  throw new AppError(429, "You have reached your plan's concurrent playback limit.");
}

export async function validatePlayback(input: {
  userId: string;
  sessionId: string;
  role: string;
  profileId: string;
  kind: PlaybackKind;
  contentId: string;
  leaseId: string;
  token: string;
}) {
  const now = new Date();

  if (!validId(input.leaseId) || !validId(input.profileId)) {
    throw new AppError(403, "Playback session is invalid");
  }

  const lease = await PlaybackLease.findOne({
    _id: input.leaseId,
    user: input.userId,
    session: input.sessionId,
    profile: input.profileId,
    contentKind: input.kind,
    contentId: input.contentId,
    tokenHash: hashToken(input.token),
    expiresAt: { $gt: now },
    revokedAt: { $exists: false },
  }).select("+tokenHash");

  if (!lease) {
    throw new AppError(403, "Playback session expired. Restart playback.");
  }

  const maxStreams = await getPlaybackLimit(input.userId, input.role);

  if (lease.slot >= maxStreams) {
    throw new AppError(403, "Your current plan does not allow this many concurrent streams.");
  }
}

export async function heartbeatPlayback(input: {
  userId: string;
  sessionId: string;
  role: string;
  leaseId: string;
  token: string;
}) {
  const now = new Date();

  if (!validId(input.leaseId)) {
    throw new AppError(404, "Playback session not found");
  }

  const lease = await PlaybackLease.findOne({
    _id: input.leaseId,
    user: input.userId,
    session: input.sessionId,
    tokenHash: hashToken(input.token),
    expiresAt: { $gt: now },
    revokedAt: { $exists: false },
  });

  if (!lease) {
    throw new AppError(404, "Playback session expired");
  }

  const maxStreams = await getPlaybackLimit(input.userId, input.role);
  if (lease.slot >= maxStreams) {
    throw new AppError(403, "Your current plan does not allow this many concurrent streams.");
  }

  const result = await PlaybackLease.updateOne(
    {
      _id: input.leaseId,
      user: input.userId,
      session: input.sessionId,
      tokenHash: hashToken(input.token),
      expiresAt: { $gt: now },
      revokedAt: { $exists: false },
    },
    {
      $set: {
        heartbeatAt: now,
        expiresAt: new Date(now.getTime() + LEASE_MS),
      },
    },
  );

  if (!result.matchedCount) {
    throw new AppError(404, "Playback session expired");
  }

  return { renewed: true, expiresAt: new Date(now.getTime() + LEASE_MS) };
}

export async function releasePlayback(input: {
  userId: string;
  sessionId: string;
  leaseId: string;
  token: string;
}) {
  if (!validId(input.leaseId)) {
    throw new AppError(404, "Playback session not found");
  }

  const result = await PlaybackLease.updateOne(
    {
      _id: input.leaseId,
      user: input.userId,
      session: input.sessionId,
      tokenHash: hashToken(input.token),
      revokedAt: { $exists: false },
    },
    { $set: { revokedAt: new Date() } },
  );

  if (!result.matchedCount) {
    throw new AppError(404, "Playback session not found");
  }

  return { released: true };
}