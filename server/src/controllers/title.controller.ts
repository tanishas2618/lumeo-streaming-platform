import type { RequestHandler } from "express";
import * as titleService from "../services/title.service";

export const list: RequestHandler = async (_req, res) => {
  res.json(await titleService.listTitles(res.locals.query));
};

export const featured: RequestHandler = async (req, res) => {
  res.json({ title: await titleService.getFeatured(req.query.kids === "1") });
};

export const genres: RequestHandler = async (req, res) => {
  res.json({ genres: await titleService.listGenres(req.query.kids === "1") });
};

export const detail: RequestHandler = async (req, res) => {
  res.json(await titleService.getTitleBySlug(String(req.params.slug), req.query.kids === "1"));
};
