import { isValidObjectId } from "mongoose";
import path from "node:path";
import { env } from "../config/env";
import { Episode } from "../models/Episode";
import { Title } from "../models/Title";
import { AppError } from "../utils/AppError";

const VIDEO_ROOT = path.resolve(process.cwd(), env.VIDEO_DIR);
const MIME: Record<string, string> = {
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".webm": "video/webm",
};

export type VideoFile =
  | { storage: "local"; path: string; mime: string }
  | { storage: "r2"; key: string; mime: string };

function toVideoFile(key: string | undefined | null): VideoFile {
  if (!key) throw new AppError(404, "Video not available");

  const isR2Key = key.startsWith("videos/");
  const filename = isR2Key ? key.slice("videos/".length) : key;

  if (
    !filename ||
    !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(filename) ||
    (isR2Key && key.split("/").length !== 2)
  ) {
    throw new AppError(404, "Video not available");
  }

  const mime = MIME[path.extname(filename).toLowerCase()];
  if (!mime) throw new AppError(404, "Video not available");

  if (isR2Key) {
    return { storage: "r2", key, mime };
  }

  const full = path.resolve(VIDEO_ROOT, filename);
  if (!full.startsWith(VIDEO_ROOT + path.sep)) {
    throw new AppError(404, "Video not available");
  }

  return { storage: "local", path: full, mime };
}

export async function resolveMovie(slug: string): Promise<VideoFile & { maturity: string }> {
  const title = await Title.findOne({
    slug: slug.toLowerCase(),
    type: "movie",
    published: true,
  });

  if (!title) throw new AppError(404, "Video not available");

  return { ...toVideoFile(title.videoKey), maturity: title.maturity };
}

export async function resolveEpisode(episodeId: string): Promise<VideoFile & { maturity: string }> {
  if (!isValidObjectId(episodeId)) {
    throw new AppError(404, "Video not available");
  }

  const episode = await Episode.findById(episodeId);
  const title = episode && (await Title.findOne({
    _id: episode.title,
    published: true,
  }));

  if (!episode || !title) {
    throw new AppError(404, "Video not available");
  }

  return { ...toVideoFile(episode.videoKey), maturity: title.maturity };
}
