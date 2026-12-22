import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import type { Request, RequestHandler, Response } from "express";
import * as video from "../services/video.service";
import { AppError } from "../utils/AppError";
import { assertCanStream } from "../services/billing.service";
import { assertCanWatch } from "../utils/kids";
import { parseRange } from "../utils/range";

async function sendVideo(req: Request, res: Response, file: video.VideoFile): Promise<void> {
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
  // If the viewer closes the tab or seeks elsewhere, the connection drops and the pipeline stops reading the file.
  await pipeline(createReadStream(file.path, { start, end }), res).catch(() => undefined);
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
