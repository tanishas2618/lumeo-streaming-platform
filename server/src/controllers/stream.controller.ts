import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import type { Request, RequestHandler, Response } from "express";
import * as video from "../services/video.service";
import { headR2Object, getR2Object } from "../services/r2.service";
import { AppError } from "../utils/AppError";
import { assertCanStream } from "../services/billing.service";
import { assertCanWatch } from "../utils/kids";
import { parseRange } from "../utils/range";

async function sendLocalVideo(req: Request, res: Response, file: Extract<video.VideoFile, { storage: "local" }>): Promise<void> {
  const info = await stat(file.path).catch(() => null);
  if (!info?.isFile()) throw new AppError(404, "Video not available");

  const size = info.size;
  const range = parseRange(req.headers.range, size);

  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Content-Type", file.mime);
  res.setHeader("Cache-Control", "private, no-cache");

  if (range.kind === "unsatisfiable") {
    res.status(416).setHeader("Content-Range", `bytes */${size}`);
    res.end();
    return;
  }

  let start = 0;
  let end = size - 1;

  if (range.kind === "range") {
    ({ start, end } = range);
    res.status(206).setHeader("Content-Range", `bytes ${start}-${end}/${size}`);
  }

  res.setHeader("Content-Length", size === 0 ? 0 : end - start + 1);

  if (req.method === "HEAD" || size === 0) {
    res.end();
    return;
  }

  await pipeline(createReadStream(file.path, { start, end }), res).catch(() => undefined);
}

async function sendR2Video(req: Request, res: Response, file: Extract<video.VideoFile, { storage: "r2" }>): Promise<void> {
  let info;

  try {
    info = await headR2Object(file.key, "video");
  } catch {
    throw new AppError(404, "Video not available");
  }

  const size = Number(info.ContentLength);
  if (!Number.isSafeInteger(size) || size < 0) {
    throw new AppError(404, "Video not available");
  }

  const range = parseRange(req.headers.range, size);

  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Content-Type", file.mime);
  res.setHeader("Cache-Control", "private, no-cache");

  if (range.kind === "unsatisfiable") {
    res.status(416).setHeader("Content-Range", `bytes */${size}`);
    res.end();
    return;
  }

  let start = 0;
  let end = size - 1;

  if (range.kind === "range") {
    ({ start, end } = range);
    res.status(206).setHeader("Content-Range", `bytes ${start}-${end}/${size}`);
  }

  const length = size === 0 ? 0 : end - start + 1;
  res.setHeader("Content-Length", length);

  if (req.method === "HEAD" || size === 0) {
    res.end();
    return;
  }

  try {
    const result = await getR2Object(
      file.key,
      "video",
      range.kind === "range" ? `bytes=${start}-${end}` : undefined,
    );

    if (!result.Body) throw new AppError(404, "Video not available");

    await pipeline(result.Body as NodeJS.ReadableStream, res).catch(() => undefined);
  } catch (error) {
    if (!res.headersSent) throw new AppError(404, "Video not available");
    res.destroy(error instanceof Error ? error : undefined);
  }
}

async function sendVideo(req: Request, res: Response, file: video.VideoFile): Promise<void> {
  if (file.storage === "local") {
    await sendLocalVideo(req, res, file);
    return;
  }

  await sendR2Video(req, res, file);
}

export const streamMovie: RequestHandler = async (req, res) => {
  const file = await video.resolveMovie(String(req.params.slug));
  await assertCanWatch(req.auth!.userId, req.query.profile, file.maturity);
  await assertCanStream(req.auth!.userId, req.auth!.role);
  await sendVideo(req, res, file);
};

export const streamEpisode: RequestHandler = async (req, res) => {
  const file = await video.resolveEpisode(String(req.params.episodeId));
  await assertCanWatch(req.auth!.userId, req.query.profile, file.maturity);
  await assertCanStream(req.auth!.userId, req.auth!.role);
  await sendVideo(req, res, file);
};
