import { isValidObjectId } from "mongoose";
import path from "node:path";
import { env } from "../config/env";
import { Episode } from "../models/Episode";
import { Title } from "../models/Title";
import { AppError } from "../utils/AppError";

const VIDEO_ROOT = path.resolve(process.cwd(), env.VIDEO_DIR);
const MIME: Record<string, string> = { ".mp4": "video/mp4", ".m4v": "video/mp4", ".webm": "video/webm" };

export type VideoFile = { path: string; mime: string };

/** Turns a stored file name into a path inside VIDEO_DIR, or refuses. Blocks "../" tricks. */
function toVideoFile(key: string | undefined | null): VideoFile {
  if (!key || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(key)) throw new AppError(404, "Video not available");
  const full = path.resolve(VIDEO_ROOT, key);
  const mime = MIME[path.extname(full).toLowerCase()];
  if (!full.startsWith(VIDEO_ROOT + path.sep) || !mime) throw new AppError(404, "Video not available");
  return { path: full, mime };
}

export async function resolveMovie(slug: string): Promise<VideoFile & { maturity: string }> {
  const title = await Title.findOne({ slug: slug.toLowerCase(), type: "movie", published: true });
  if (!title) throw new AppError(404, "Video not available");
  return { ...toVideoFile(title.videoKey), maturity: title.maturity };
}

export async function resolveEpisode(episodeId: string): Promise<VideoFile & { maturity: string }> {
  if (!isValidObjectId(episodeId)) throw new AppError(404, "Video not available");
  const episode = await Episode.findById(episodeId);
  const title = episode && (await Title.findOne({ _id: episode.title, published: true }));
  if (!episode || !title) throw new AppError(404, "Video not available");
  return { ...toVideoFile(episode.videoKey), maturity: title.maturity };
}
