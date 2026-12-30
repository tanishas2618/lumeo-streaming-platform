import type { RequestHandler } from "express";
import * as watchlist from "../services/watchlist.service";

export const list: RequestHandler = async (req, res) => {
  const { profileId } = res.locals.query;
  res.json({ items: await watchlist.listWatchlist(req.auth!.userId, profileId) });
};

export const add: RequestHandler = async (req, res) => {
  const { profileId, titleId } = req.body;
  res.json(await watchlist.addToWatchlist(req.auth!.userId, profileId, titleId));
};

export const remove: RequestHandler = async (req, res) => {
  const { profileId } = res.locals.query;
  res.json(await watchlist.removeFromWatchlist(
    req.auth!.userId,
    profileId,
    String(req.params.titleId),
  ));
};
