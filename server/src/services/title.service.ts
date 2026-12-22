import type { QueryFilter } from "mongoose";
import { Episode } from "../models/Episode";
import { Season } from "../models/Season";
import { Title } from "../models/Title";
import { KIDS_MATURITY } from "../utils/kids";
import { AppError } from "../utils/AppError";

type ListParams = { type?: "movie" | "series"; genre?: string; q?: string; page: number; limit: number; kids?: "1" };
const audience = (kids: boolean): Record<string, unknown> => (kids ? { maturity: { $in: KIDS_MATURITY } } : {});

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export async function listTitles({ type, genre, q, page, limit, kids }: ListParams) {
  const filter: QueryFilter<{ published: boolean }> = { published: true, ...audience(Boolean(kids)) };
  if (type) filter.type = type;
  if (genre) filter.genres = genre;
  if (q) {
    const re = new RegExp(escapeRegex(q), "i");
    filter.$or = [{ title: re }, { cast: re }];
  }

  const [items, total] = await Promise.all([
    Title.find(filter)
      .sort({ createdAt: 1, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Title.countDocuments(filter),
  ]);
  return { items, page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) };
}

export async function getFeatured(kids = false) {
  const base: Record<string, unknown> = { published: true, ...audience(kids) };
  const title = await Title.findOne({ ...base, featured: true }).sort({ updatedAt: -1 });
  return title ?? Title.findOne(base).sort({ createdAt: 1 });
}

export const listGenres = async (kids = false) => (await Title.distinct("genres", { published: true, ...audience(kids) })).sort();

export async function getTitleBySlug(slug: string, kids = false) {
  const title = await Title.findOne({ slug: slug.toLowerCase(), published: true, ...audience(kids) });
  if (!title) throw new AppError(404, "Title not found");
  if (title.type !== "series") return { title, seasons: undefined };

  const [seasons, episodes] = await Promise.all([
    Season.find({ title: title._id }).sort({ number: 1 }),
    Episode.find({ title: title._id }).sort({ seasonNumber: 1, number: 1 }),
  ]);
  return {
    title,
    seasons: seasons.map((s) => ({
      number: s.number,
      episodes: episodes
        .filter((e) => e.seasonNumber === s.number)
        .map((e) => ({ id: e.id, number: e.number, name: e.name, runtime: e.runtime, summary: e.summary, hasVideo: Boolean(e.videoKey), introStart: e.introStart, introEnd: e.introEnd })),
    })),
  };
}
