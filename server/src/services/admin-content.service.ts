import { isValidObjectId } from "mongoose";
import { env } from "../config/env";
import { Episode } from "../models/Episode";
import { Season } from "../models/Season";
import { Title } from "../models/Title";
import { WatchProgress } from "../models/WatchProgress";
import { AppError } from "../utils/AppError";
import { audit, type Actor } from "./admin.service";
import { checkFile, imageDir, removeIfUnused, videoDir } from "./upload";

const need = <T>(v: T, what: string): NonNullable<T> => {
  if (!v) throw new AppError(404, `${what} not found`);
  return v as NonNullable<T>;
};
const ok = (id: string) => isValidObjectId(id);

export async function getTitle(id: string) {
  return need(ok(id) ? await Title.findById(id) : null, "Title");
}

export async function uploadTitleVideo(a: Actor, id: string, file?: Express.Multer.File) {
  const key = checkFile(file, "video");
  let t;
  try {
    t = await getTitle(id);
  } catch (e) {
    await removeIfUnused(videoDir, key);
    throw e;
  }
  if (t.type !== "movie") throw new AppError(400, "Upload videos to episodes for a series");
  const old = t.videoKey;
  t.videoKey = key;
  await t.save();
  await removeIfUnused(videoDir, old);
  await audit(a, "title.video", `Uploaded video for "${t.title}"`, id);
  return t;
}

export async function uploadTitleImage(a: Actor, id: string, kind: "poster" | "backdrop", file?: Express.Multer.File) {
  const name = checkFile(file, "image");
  const t = await getTitle(id);
  const url = `${env.PUBLIC_API_URL ?? `http://localhost:${env.PORT}`}/media/images/${name}`;
  const field = kind === "poster" ? "posterUrl" : "backdropUrl";
  const old = t[field]?.split("/media/images/")[1];
  t[field] = url;
  await t.save();
  if (old && !old.includes("/") && !(await Title.exists({ $or: [{ posterUrl: { $regex: old } }, { backdropUrl: { $regex: old } }] }))) await removeIfUnused(imageDir, old).catch(() => undefined);
  await audit(a, "title.image", `Uploaded ${kind} for "${t.title}"`, id);
  return t;
}

export async function listSeasons(titleId: string) {
  await getTitle(titleId);
  const [seasons, episodes] = await Promise.all([Season.find({ title: titleId }).sort({ number: 1 }), Episode.find({ title: titleId }).sort({ seasonNumber: 1, number: 1 })]);
  return seasons.map((s) => ({ ...s.toJSON(), episodes: episodes.filter((e) => String(e.season) === s.id).map((e) => ({ ...e.toJSON(), hasVideo: Boolean(e.videoKey) })) }));
}

export async function addSeason(a: Actor, titleId: string, number: number) {
  const t = await getTitle(titleId);
  if (t.type !== "series") throw new AppError(400, "Only series have seasons");
  if (await Season.exists({ title: titleId, number })) throw new AppError(409, `Season ${number} already exists`);
  const s = await Season.create({ title: titleId, number });
  await audit(a, "season.create", `Added season ${number} to "${t.title}"`, s.id);
  return s;
}

export async function deleteSeason(a: Actor, id: string) {
  const s = need(ok(id) ? await Season.findById(id) : null, "Season");
  const eps = await Episode.find({ season: id }, "_id videoKey");
  await WatchProgress.deleteMany({ episode: { $in: eps.map((e) => e._id) } });
  await Episode.deleteMany({ season: id });
  await s.deleteOne();
  for (const e of eps) await removeIfUnused(videoDir, e.videoKey);
  await audit(a, "season.delete", `Deleted season ${s.number} with ${eps.length} episode(s)`, id);
}

type EpisodeBody = { number: number; name: string; summary?: string; runtime?: number; introStart?: number; introEnd?: number };

function checkIntro(b: Partial<EpisodeBody>) {
  if (b.introStart !== undefined && b.introEnd !== undefined && b.introEnd <= b.introStart) throw new AppError(400, "Intro end must be after intro start");
}

export async function addEpisode(a: Actor, seasonId: string, body: EpisodeBody) {
  checkIntro(body);
  const s = need(ok(seasonId) ? await Season.findById(seasonId) : null, "Season");
  if (await Episode.exists({ season: seasonId, number: body.number })) throw new AppError(409, `Episode ${body.number} already exists`);
  const e = await Episode.create({ ...body, title: s.title, season: s.id, seasonNumber: s.number });
  await audit(a, "episode.create", `Added S${s.number} E${e.number} "${e.name}"`, e.id);
  return e;
}

export async function updateEpisode(a: Actor, id: string, body: Partial<EpisodeBody>) {
  checkIntro(body);
  const e = need(ok(id) ? await Episode.findByIdAndUpdate(id, body, { returnDocument: "after", runValidators: true }) : null, "Episode");
  await audit(a, "episode.update", `Updated S${e.seasonNumber} E${e.number}`, id);
  return e;
}

export async function deleteEpisode(a: Actor, id: string) {
  const e = need(ok(id) ? await Episode.findByIdAndDelete(id) : null, "Episode");
  await WatchProgress.deleteMany({ episode: id });
  await removeIfUnused(videoDir, e.videoKey);
  await audit(a, "episode.delete", `Deleted S${e.seasonNumber} E${e.number} "${e.name}"`, id);
}

export async function uploadEpisodeVideo(a: Actor, id: string, file?: Express.Multer.File) {
  const key = checkFile(file, "video");
  const e = await Episode.findById(ok(id) ? id : null);
  if (!e) {
    await removeIfUnused(videoDir, key);
    throw new AppError(404, "Episode not found");
  }
  const old = e.videoKey;
  e.videoKey = key;
  await e.save();
  await removeIfUnused(videoDir, old);
  await audit(a, "episode.video", `Uploaded video for S${e.seasonNumber} E${e.number}`, id);
  return e;
}
