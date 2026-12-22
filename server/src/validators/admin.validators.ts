import { z } from "zod";
import { MATURITY_LEVELS } from "../models/Title";

export const page = { page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(20) };
const bool = z.enum(["true", "false"]).transform((v) => v === "true");

export const titlesQuery = z.object({ ...page, q: z.string().trim().max(80).optional(), type: z.enum(["movie", "series"]).optional(), published: bool.optional(), sort: z.enum(["title", "year", "createdAt"]).default("createdAt"), order: z.enum(["asc", "desc"]).default("desc") });
export const usersQuery = z.object({ ...page, q: z.string().trim().max(80).optional(), role: z.enum(["user", "admin"]).optional(), sort: z.enum(["name", "email", "createdAt"]).default("createdAt"), order: z.enum(["asc", "desc"]).default("desc") });
export const paymentsQuery = z.object({ ...page, status: z.enum(["created", "paid", "failed"]).optional() });
export const loginsQuery = z.object({ ...page, success: bool.optional(), suspicious: bool.optional() });
export const auditQuery = z.object({ ...page, action: z.string().max(60).optional() });

export const titleBody = z.object({
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use lowercase letters, numbers and hyphens").max(80),
  type: z.enum(["movie", "series"]),
  title: z.string().trim().min(1).max(120),
  year: z.number().int().min(1888).max(2100),
  maturity: z.enum(MATURITY_LEVELS),
  runtime: z.number().int().min(1).optional(),
  genres: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
  cast: z.array(z.string().trim().min(1).max(80)).max(30).default([]),
  language: z.string().trim().min(1).max(40).default("English"),
  synopsis: z.string().trim().min(1).max(2000),
  posterUrl: z.string().url().refine((u) => /^https?:\/\//.test(u), "Use an http or https address").optional(),
  backdropUrl: z.string().url().refine((u) => /^https?:\/\//.test(u), "Use an http or https address").optional(),
  featured: z.boolean().default(false),
  published: z.boolean().default(true),
});
export const titlePatch = titleBody.partial();
export const bulkBody = z.object({ ids: z.array(z.string()).min(1).max(100), action: z.enum(["publish", "unpublish", "delete"]) });
const num = z.number().int().min(0).max(86400);
export const seasonBody = z.object({ number: z.number().int().min(1).max(100) });
export const episodeBody = z.object({ number: z.number().int().min(1).max(1000), name: z.string().trim().min(1).max(120), summary: z.string().trim().max(1000).default(""), runtime: z.number().int().min(1).max(1000).optional(), introStart: num.optional(), introEnd: num.optional() });
export const episodePatch = episodeBody.partial();
export const roleBody = z.object({ role: z.enum(["user", "admin"]) });
