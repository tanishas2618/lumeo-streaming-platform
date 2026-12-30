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
import { startPlayback as createPlayback, heartbeatPlayback as renewPlayback, releasePlayback as endPlayback, validatePlayback } from "../services/playback.service";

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

function queryString(req: Request, key: string): string {
  const value = req.query[key];
  if (typeof value !== "string" || !value) {
    throw new AppError(400, `Missing ${key}`);
  }
  return value;
}

function bodyString(req: Request, key: string): string {
  const value = req.body?.[key];
  if (typeof value !== "string" || !value) {
    throw new AppError(400, `Invalid ${key}`);
  }
  return value;
}

async function checkPlayback(req: Request, kind: "movie" | "episode", contentId: string) {
  await validatePlayback({
    userId: req.auth!.userId,
    sessionId: req.auth!.sessionId,
    role: req.auth!.role,
    profileId: queryString(req, "profile"),
    kind,
    contentId,
    leaseId: queryString(req, "lease"),
    token: queryString(req, "token"),
  });
}

export const startPlayback: RequestHandler = async (req, res) => {
  const profileId = bodyString(req, "profileId");
  const kind = bodyString(req, "kind");
  const contentId = bodyString(req, "contentId");

  if (kind !== "movie" && kind !== "episode") {
    throw new AppError(400, "Invalid playback type");
  }

  const file = kind === "movie"
    ? await video.resolveMovie(contentId)
    : await video.resolveEpisode(contentId);

  await assertCanWatch(req.auth!.userId, profileId, file.maturity);

  const result = await createPlayback({
    userId: req.auth!.userId,
    sessionId: req.auth!.sessionId,
    role: req.auth!.role,
    profileId,
    kind,
    contentId,
  });

  res.status(201).json(result);
};

export const heartbeatPlayback: RequestHandler = async (req, res) => {
  const result = await renewPlayback({
    userId: req.auth!.userId,
    sessionId: req.auth!.sessionId,
    role: req.auth!.role,
    leaseId: bodyString(req, "leaseId"),
    token: bodyString(req, "token"),
  });

  res.json(result);
};

export const releasePlayback: RequestHandler = async (req, res) => {
  const result = await endPlayback({
    userId: req.auth!.userId,
    sessionId: req.auth!.sessionId,
    leaseId: bodyString(req, "leaseId"),
    token: bodyString(req, "token"),
  });

  res.json(result);
};

export const streamMovie: RequestHandler = async (req, res) => {
  const slug = String(req.params.slug);
  const file = await video.resolveMovie(slug);

  await assertCanWatch(req.auth!.userId, req.query.profile, file.maturity);
  await assertCanStream(req.auth!.userId, req.auth!.role);
  await checkPlayback(req, "movie", slug);

  res.setHeader("Cache-Control", "private, no-store");
  await sendVideo(req, res, file);
};

export const streamEpisode: RequestHandler = async (req, res) => {
  const episodeId = String(req.params.episodeId);
  const file = await video.resolveEpisode(episodeId);

  await assertCanWatch(req.auth!.userId, req.query.profile, file.maturity);
  await assertCanStream(req.auth!.userId, req.auth!.role);
  await checkPlayback(req, "episode", episodeId);

  res.setHeader("Cache-Control", "private, no-store");
  await sendVideo(req, res, file);
};