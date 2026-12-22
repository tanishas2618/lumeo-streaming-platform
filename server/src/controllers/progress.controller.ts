import type { RequestHandler } from "express";
import * as progress from "../services/progress.service";

export const save: RequestHandler = async (req, res) => {
  res.json(await progress.saveProgress(req.auth!.userId, req.body));
};

export const get: RequestHandler = async (req, res) => {
  res.json(await progress.getProgress(req.auth!.userId, res.locals.query));
};

export const forTitle: RequestHandler = async (req, res) => {
  const { profileId } = res.locals.query;
  res.json({ items: await progress.titleProgress(req.auth!.userId, profileId, String(req.params.slug)) });
};

export const continueList: RequestHandler = async (req, res) => {
  res.json({ items: await progress.continueWatching(req.auth!.userId, res.locals.query.profileId) });
};

export const continueRemove: RequestHandler = async (req, res) => {
  const removed = await progress.removeFromContinueWatching(req.auth!.userId, res.locals.query.profileId, String(req.params.titleId));
  res.json({ removed });
};
