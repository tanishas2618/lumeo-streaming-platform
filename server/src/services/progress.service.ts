import { isValidObjectId } from "mongoose";
import { Episode } from "../models/Episode";
import { Profile } from "../models/Profile";
import { Title } from "../models/Title";
import { WatchProgress } from "../models/WatchProgress";
import { assertCanWatch, kidsSafe } from "../utils/kids";
import { AppError } from "../utils/AppError";
import { clearRecommendationCache } from "./recommendation.service";

type Kind = "movie" | "episode";

const COMPLETED_AT = 0.95; // 95% watched counts as finished
const MIN_RESUME_SEC = 5; // earlier than this, start from the beginning

async function ownProfile(userId: string, profileId: string) {
  if (!isValidObjectId(profileId)) throw new AppError(404, "Profile not found");
  const profile = await Profile.findOne({ _id: profileId, user: userId });
  if (!profile) throw new AppError(404, "Profile not found");
  return profile;
}

async function resolveContent(kind: Kind, contentId: string) {
  if (kind === "movie") {
    const title = await Title.findOne({ slug: contentId.toLowerCase(), type: "movie", published: true });
    if (!title) throw new AppError(404, "Title not found");
    return { title, episode: undefined, contentKey: `m:${title.id}` };
  }
  if (!isValidObjectId(contentId)) throw new AppError(404, "Episode not found");
  const episode = await Episode.findById(contentId);
  const title = episode && (await Title.findOne({ _id: episode.title, published: true }));
  if (!episode || !title) throw new AppError(404, "Episode not found");
  return { title, episode, contentKey: `e:${episode.id}` };
}

type Row = { positionSec: number; durationSec: number; completed: boolean };

/** Where playback should start: the beginning if finished or barely started. */
export const resumeAt = (p?: Row | null): number => (!p || p.completed || p.positionSec < MIN_RESUME_SEC ? 0 : Math.floor(p.positionSec));

export async function saveProgress(
  userId: string,
  input: { profileId: string; kind: Kind; contentId: string; positionSec: number; durationSec: number; clientTs: number },
) {
  const profile = await ownProfile(userId, input.profileId);
  const { title, episode, contentKey } = await resolveContent(input.kind, input.contentId);
  await assertCanWatch(userId, input.profileId, title.maturity);

  const positionSec = Math.min(input.positionSec, input.durationSec);
  const completed = positionSec / input.durationSec >= COMPLETED_AT;

  try {
    await WatchProgress.findOneAndUpdate(
      // Only overwrite if this request is not older than what is stored.
      { profile: profile._id, contentKey, $or: [{ clientTs: { $lte: input.clientTs } }, { clientTs: { $exists: false } }] },
      {
        $set: {
          user: userId,
          title: title._id,
          kind: input.kind,
          positionSec,
          durationSec: input.durationSec,
          completed,
          clientTs: input.clientTs,
          ...(episode ? { episode: episode._id } : {}),
        },
      },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
    );
    clearRecommendationCache(input.profileId);
    return { saved: true, completed };
  } catch (err) {
    // The row exists but is newer than this request, so the upsert collided with the unique index.
    if ((err as { code?: number }).code === 11000) return { saved: false, completed };
    throw err;
  }
}

export async function getProgress(userId: string, q: { profileId: string; kind: Kind; contentId: string }) {
  const profile = await ownProfile(userId, q.profileId);
  const { title, contentKey } = await resolveContent(q.kind, q.contentId);
  await assertCanWatch(userId, q.profileId, title.maturity);
  const row = await WatchProgress.findOne({ profile: profile._id, contentKey });
  return {
    positionSec: row?.positionSec ?? 0,
    durationSec: row?.durationSec ?? 0,
    completed: row?.completed ?? false,
    resumeAt: resumeAt(row),
    updatedAt: row?.updatedAt ?? null,
  };
}

/** Progress for one title: a single item for a movie, one per watched episode for a series. */
export async function titleProgress(userId: string, profileId: string, slug: string) {
  const profile = await ownProfile(userId, profileId);
  const title = await Title.findOne({ slug: slug.toLowerCase(), published: true });
  if (!title) throw new AppError(404, "Title not found");
  const rows = await WatchProgress.find({ profile: profile._id, title: title._id }).sort({ updatedAt: -1 });
  return rows.map((r) => ({
    kind: r.kind,
    episodeId: r.episode ? String(r.episode) : null,
    positionSec: r.positionSec,
    durationSec: r.durationSec,
    completed: r.completed,
    resumeAt: resumeAt(r),
    updatedAt: r.updatedAt,
  }));
}

const CONTINUE_LIMIT = 20;

export async function continueWatching(userId: string, profileId: string) {
  const profile = await ownProfile(userId, profileId);
  const rows = await WatchProgress.find({ profile: profile._id, completed: false, positionSec: { $gte: MIN_RESUME_SEC } })
    .sort({ updatedAt: -1 })
    .limit(CONTINUE_LIMIT * 3)
    .populate("title")
    .populate("episode");

  const seen = new Set<string>();
  const items = [];
  for (const r of rows) {
    const title = r.title as unknown as InstanceType<typeof Title> | null;
    if (!title || !title.published || seen.has(title.id) || (profile.isKids && !kidsSafe(title.maturity))) continue; // one entry per title: the most recent
    seen.add(title.id);
    const ep = r.episode as unknown as InstanceType<typeof Episode> | null;
    items.push({
      title,
      kind: r.kind,
      contentId: r.kind === "movie" ? title.slug : String(ep?._id),
      episode: ep ? { id: ep.id as string, seasonNumber: ep.seasonNumber, number: ep.number, name: ep.name } : null,
      positionSec: r.positionSec,
      durationSec: r.durationSec,
      percent: r.durationSec > 0 ? Math.min(100, Math.round((r.positionSec / r.durationSec) * 100)) : 0,
      updatedAt: r.updatedAt,
    });
    if (items.length >= CONTINUE_LIMIT) break;
  }
  return items;
}

export async function removeFromContinueWatching(userId: string, profileId: string, titleId: string): Promise<number> {
  const profile = await ownProfile(userId, profileId);
  if (!isValidObjectId(titleId)) throw new AppError(404, "Title not found");
  const result = await WatchProgress.deleteMany({ profile: profile._id, title: titleId });
  return result.deletedCount;
}
