import fs from "node:fs";
import path from "node:path";
import { isValidObjectId } from "mongoose";
import { env } from "../config/env";
import { Episode } from "../models/Episode";
import { Season } from "../models/Season";
import { Title } from "../models/Title";
import { WatchProgress } from "../models/WatchProgress";
import { AppError } from "../utils/AppError";
import { audit, type Actor } from "./admin.service";
import { checkFile, imageDir, removeIfUnused, videoDir } from "./upload";
import { deleteR2Object, getR2PublicUrl, isR2Enabled, uploadToR2 } from "./r2.service";

const need = <T>(v: T, what: string): NonNullable<T> => {
  if (!v) throw new AppError(404, `${what} not found`);
  return v as NonNullable<T>;
};
const ok = (id: string) => isValidObjectId(id);

function contentType(filename: string, kind: "video" | "image"): string {
  const ext = path.extname(filename).toLowerCase();
  const types: Record<string, string> = {
    ".mp4": "video/mp4",
    ".webm": "video/webm",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
  };
  const result = types[ext];
  if (!result || (kind === "video" ? !result.startsWith("video/") : !result.startsWith("image/"))) {
    throw new AppError(400, "Unsupported file type");
  }
  return result;
}

async function storeUpload(file: Express.Multer.File, kind: "video" | "image"): Promise<string> {
  const filename = checkFile(file, kind);

  let enabled: boolean;
  try {
    enabled = isR2Enabled();
  } catch (error) {
    fs.rmSync(file.path, { force: true });
    throw error;
  }

  if (!enabled) return filename;

  const key = `${kind === "video" ? "videos" : "images"}/${filename}`;

  try {
    await uploadToR2(key, file.path, contentType(filename, kind), kind);
    return key;
  } finally {
    fs.rmSync(file.path, { force: true });
  }
}

async function rollbackR2(key: string) {
  if (key.startsWith("videos/") || key.startsWith("images/")) {
    await deleteR2Object(key, key.startsWith("videos/") ? "video" : "image").catch(() => undefined);
  }
}

async function removeOldImageIfUnused(oldUrl: string | null | undefined, imageName: string) {
  if (!oldUrl) return;

  const stillUsed = await Title.exists({
    $or: [{ posterUrl: oldUrl }, { backdropUrl: oldUrl }],
  });
  if (stillUsed) return;

  if (imageName.startsWith("images/")) {
    if (isR2Enabled()) await deleteR2Object(imageName, "image").catch(() => undefined);
    return;
  }

  if (!imageName.includes("/") && !imageName.includes("..")) {
    fs.rmSync(path.join(imageDir, imageName), { force: true });
  }
}

function oldImageKey(url: string | null | undefined): string | undefined {
  if (!url) return undefined;

  const publicBase = env.R2_PUBLIC_URL?.replace(/\/+$/, "");
  if (publicBase && url.startsWith(`${publicBase}/images/`)) {
    return url.slice(publicBase.length + 1);
  }

  const marker = "/media/images/";
  const index = url.lastIndexOf(marker);
  if (index >= 0) return url.slice(index + marker.length);

  return undefined;
}

export async function getTitle(id: string) {
  return need(ok(id) ? await Title.findById(id) : null, "Title");
}

export async function uploadTitleVideo(a: Actor, id: string, file?: Express.Multer.File) {
  if (!file) throw new AppError(400, "Choose a file to upload");

  let t;
  try {
    t = await getTitle(id);
  } catch (e) {
    fs.rmSync(file.path, { force: true });
    throw e;
  }

  if (t.type !== "movie") {
    fs.rmSync(file.path, { force: true });
    throw new AppError(400, "Upload videos to episodes for a series");
  }

  const key = await storeUpload(file, "video");
  const old = t.videoKey;

  try {
    t.videoKey = key;
    await t.save();
  } catch (e) {
    await rollbackR2(key);
    if (!key.includes("/")) fs.rmSync(path.join(videoDir, key), { force: true });
    throw e;
  }

  await removeIfUnused(videoDir, old);
  await audit(a, "title.video", `Uploaded video for "${t.title}"`, id);
  return t;
}

export async function uploadTitleImage(a: Actor, id: string, kind: "poster" | "backdrop", file?: Express.Multer.File) {
  if (!file) throw new AppError(400, "Choose a file to upload");

  const t = await getTitle(id).catch((e) => {
    fs.rmSync(file.path, { force: true });
    throw e;
  });

  const name = await storeUpload(file, "image");
  const url = name.startsWith("images/")
    ? getR2PublicUrl(name)
    : `${env.PUBLIC_API_URL ?? `http://localhost:${env.PORT}`}/media/images/${name}`;

  const field = kind === "poster" ? "posterUrl" : "backdropUrl";
  const oldUrl = t[field];
  const oldKey = oldImageKey(oldUrl);

  try {
    t[field] = url;
    await t.save();
  } catch (e) {
    await rollbackR2(name);
    if (!name.includes("/")) fs.rmSync(path.join(imageDir, name), { force: true });
    throw e;
  }

  if (oldKey) await removeOldImageIfUnused(oldUrl, oldKey);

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
  const e = need(ok(id) ? await Episode.findById(id) : null, "Episode");
  checkIntro({
    ...body,
    introStart: body.introStart !== undefined ? body.introStart : e.introStart ?? undefined,
    introEnd: body.introEnd !== undefined ? body.introEnd : e.introEnd ?? undefined,
  });
  e.set(body);
  await e.save();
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
  if (!file) throw new AppError(400, "Choose a file to upload");

  const e = await Episode.findById(ok(id) ? id : null);
  if (!e) {
    fs.rmSync(file.path, { force: true });
    throw new AppError(404, "Episode not found");
  }

  const key = await storeUpload(file, "video");
  const old = e.videoKey;

  try {
    e.videoKey = key;
    await e.save();
  } catch (error) {
    await rollbackR2(key);
    if (!key.includes("/")) fs.rmSync(path.join(videoDir, key), { force: true });
    throw error;
  }

  await removeIfUnused(videoDir, old);
  await audit(a, "episode.video", `Uploaded video for S${e.seasonNumber} E${e.number}`, id);
  return e;
}
