import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { RequestHandler } from "express";
import multer from "multer";
import { env } from "../config/env";
import { Episode } from "../models/Episode";
import { Title } from "../models/Title";
import { AppError } from "../utils/AppError";
import { deleteR2Object, isR2Enabled } from "./r2.service";

export const videoDir = path.resolve(process.cwd(), env.VIDEO_DIR);
export const imageDir = path.resolve(process.cwd(), env.IMAGE_DIR);
fs.mkdirSync(videoDir, { recursive: true });
fs.mkdirSync(imageDir, { recursive: true });

const make = (dir: string, exts: string[], maxMb: number) =>
  multer({
    limits: { fileSize: maxMb * 1024 * 1024, files: 1 },
    storage: multer.diskStorage({
      destination: dir,
      filename: (_req, file, cb) =>
        cb(null, `${crypto.randomBytes(16).toString("hex")}${path.extname(file.originalname).toLowerCase()}`),
    }),
    fileFilter: (_req, file, cb) =>
      exts.includes(path.extname(file.originalname).toLowerCase())
        ? cb(null, true)
        : cb(new AppError(400, `Allowed file types: ${exts.join(", ")}`)),
  }).single("file");

const wrap = (m: RequestHandler): RequestHandler => (req, res, next) =>
  m(req, res, (err?: unknown) => {
    if (!err) return next();
    if (err instanceof AppError) return next(err);
    const code = (err as { code?: string }).code;
    next(new AppError(code === "LIMIT_FILE_SIZE" ? 413 : 400, code === "LIMIT_FILE_SIZE" ? "That file is too large" : "Upload failed"));
  });

export const uploadVideo = wrap(make(videoDir, [".mp4", ".webm"], env.MAX_VIDEO_MB));
export const uploadImage = wrap(make(imageDir, [".jpg", ".jpeg", ".png", ".webp"], 5));

/** Checks the real file header, not the name the browser reported. */
export function checkFile(file: Express.Multer.File | undefined, kind: "video" | "image"): string {
  if (!file) throw new AppError(400, "Choose a file to upload");

  const head = Buffer.alloc(12);
  const fd = fs.openSync(file.path, "r");
  try {
    fs.readSync(fd, head, 0, 12, 0);
  } finally {
    fs.closeSync(fd);
  }

  const ok =
    kind === "video"
      ? head.subarray(4, 8).toString() === "ftyp" ||
        head.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xDF, 0xA3]))
      : head.subarray(0, 3).equals(Buffer.from([0xFF, 0xD8, 0xFF])) ||
        head.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47])) ||
        (head.subarray(0, 4).toString() === "RIFF" && head.subarray(8, 12).toString() === "WEBP");

  if (!ok) {
    fs.rmSync(file.path, { force: true });
    throw new AppError(400, kind === "video" ? "That is not a valid MP4 or WebM video" : "That is not a valid JPEG, PNG or WebP image");
  }

  return file.filename;
}

/** Deletes an old upload once nothing refers to it. */
export async function removeIfUnused(dir: string, key?: string | null) {
  if (!key || key === "sample.mp4" || key.includes("..")) return;

  const used = (await Title.exists({ videoKey: key })) || (await Episode.exists({ videoKey: key }));
  if (used) return;

  if (key.startsWith("videos/")) {
    if (isR2Enabled()) await deleteR2Object(key, "video");
    return;
  }

  if (key.includes("/") || path.basename(key) !== key) return;

  fs.rmSync(path.join(dir, key), { force: true });
}
