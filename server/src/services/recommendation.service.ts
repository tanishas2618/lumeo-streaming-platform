import { isValidObjectId, type Types } from "mongoose";
import { env } from "../config/env";
import { Feedback, type FEEDBACK_TYPES } from "../models/Feedback";
import { Profile } from "../models/Profile";
import { Title } from "../models/Title";
import { WatchProgress } from "../models/WatchProgress";
import { Watchlist } from "../models/Watchlist";
import { AppError } from "../utils/AppError";
import { KIDS_MATURITY } from "../utils/kids";

type Candidate = { id: string; title: string; genres: string[]; cast: string[]; language: string };

/** Replaceable in tests. Returns title ids, best first. */
export const groq = {
  async rank(taste: string, candidates: Candidate[]): Promise<string[]> {
    if (!env.GROQ_API_KEY) throw new Error("no key");
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      signal: AbortSignal.timeout(6000),
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.GROQ_API_KEY}` },
      body: JSON.stringify({
        model: env.GROQ_MODEL,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: 'You rank streaming titles for one viewer. Reply with JSON only: {"ranked":["id",...]} using only ids you were given, best match first.' },
          { role: "user", content: `Viewer taste: ${taste}\nCandidates: ${JSON.stringify(candidates)}` },
        ],
      }),
    });
    if (!res.ok) throw new Error(`groq ${res.status}`);
    const data = (await res.json()) as { choices: { message: { content: string } }[] };
    return (JSON.parse(data.choices[0].message.content) as { ranked: string[] }).ranked;
  },
};

const cache = new Map<string, { ids: string[]; ai: boolean; at: number }>();
const TTL_MS = 10 * 60_000;
export const clearRecommendationCache = (profileId?: string) => (profileId ? cache.delete(profileId) : cache.clear());

const bump = (m: Map<string, number>, keys: string[], w: number) => keys.forEach((k) => m.set(k, (m.get(k) ?? 0) + w));
const lang = (t: { language?: string | null }) => t.language ?? "English";

async function rankIds(userId: string, profile: { id: string; isKids: boolean }) {
  const [progress, feedback, watchlist] = await Promise.all([
    WatchProgress.find({ profile: profile.id }, "title completed").lean(),
    Feedback.find({ profile: profile.id }).lean(),
    Watchlist.find({ profile: profile.id }, "title").lean(),
  ]);
  const watched = new Map<string, number>();
  progress.forEach((p) => watched.set(String(p.title), Math.max(watched.get(String(p.title)) ?? 0, p.completed ? 1.5 : 1)));
  feedback.forEach((f) => {
    if (f.type === "more_like_this") watched.set(String(f.title), 3);
    if (f.type === "already_watched") watched.set(String(f.title), Math.max(watched.get(String(f.title)) ?? 0, 1.5));
  });

  const watchlistedIds = new Set(watchlist.map((entry) => String(entry.title)));
  for (const id of watchlistedIds) {
    watched.set(id, Math.max(watched.get(id) ?? 0, 2));
  }

  const hidden = new Set([
    ...feedback.map((f) => String(f.title)),
    ...watchlistedIds,
  ]);
  progress.filter((p) => p.completed).forEach((p) => hidden.add(String(p.title)));
  const disliked = new Set(feedback.filter((f) => f.type === "not_interested").map((f) => String(f.title)));

  const known = await Title.find({ _id: { $in: [...watched.keys(), ...disliked] } }, "genres cast language").lean();
  const genreW = new Map<string, number>(), castW = new Map<string, number>(), langW = new Map<string, number>();
  for (const t of known) {
    const id = String(t._id);
    const w = disliked.has(id) ? -1 : (watched.get(id) ?? 0);
    bump(genreW, t.genres, w); bump(castW, t.cast, w); bump(langW, [lang(t)], w);
  }

  const filter: Record<string, unknown> = { published: true };
  if (profile.isKids) filter.maturity = { $in: KIDS_MATURITY };
  const pool = await Title.find(filter).lean();
  const candidates = pool.filter((t) => !hidden.has(String(t._id)));
  const plays = await WatchProgress.aggregate<{ _id: Types.ObjectId; n: number }>([{ $group: { _id: { t: "$title", p: "$profile" } } }, { $group: { _id: "$_id.t", n: { $sum: 1 } } }]);
  const popular = new Map(plays.map((p) => [String(p._id), p.n]));
  const sum = (m: Map<string, number>, keys: string[]) => keys.reduce((a, k) => a + (m.get(k) ?? 0), 0);
  const raw = candidates.map((t) => ({ t, genre: sum(genreW, t.genres), cast: sum(castW, t.cast), lang: sum(langW, [lang(t)]), pop: popular.get(String(t._id)) ?? 0 }));
  const max = (f: (r: (typeof raw)[number]) => number) => Math.max(1, ...raw.map(f));
  const [mg, mc, ml, mp] = [max((r) => r.genre), max((r) => r.cast), max((r) => r.lang), max((r) => r.pop)];
  const scored = raw.map((r) => ({ ...r, sim: 0.7 * (r.genre / mg) + 0.2 * (r.cast / mc) + 0.1 * (r.lang / ml), popN: r.pop / mp }));
  scored.sort((a, b) => b.sim * 0.65 + b.popN * 0.35 - (a.sim * 0.65 + a.popN * 0.35));

  // AI re-ranks the best 30; every other title keeps its heuristic order.
  let aiRank = new Map<string, number>();
  let ai = false;
  const top = scored.slice(0, 30);
  if (top.length > 1) {
    try {
      const topPreferences = (weights: Map<string, number>) =>
        [...weights.entries()]
          .filter(([, weight]) => weight > 0)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 8)
          .map(([value]) => value);

      const taste = [
        `Preferred genres: ${topPreferences(genreW).join(", ") || "unknown"}`,
        `Preferred cast: ${topPreferences(castW).join(", ") || "unknown"}`,
        `Preferred languages: ${topPreferences(langW).join(", ") || "unknown"}`,
        profile.isKids ? "This is a children's profile." : "",
      ].filter(Boolean).join(". ");
      const ranked = await groq.rank(taste, top.map((r) => ({ id: String(r.t._id), title: r.t.title, genres: r.t.genres, cast: r.t.cast.slice(0, 3), language: lang(r.t) })));
      const valid = ranked.filter((id) => top.some((r) => String(r.t._id) === id));
      aiRank = new Map([...new Set(valid)].map((id, i, all) => [id, 1 - i / all.length]));
      ai = aiRank.size > 0;
    } catch {
      ai = false; // Groq missing or failing: fall back to the heuristic order
    }
  }
  const finalScore = (r: (typeof scored)[number]) => (ai ? 0.4 * (aiRank.get(String(r.t._id)) ?? 0) + 0.35 * r.sim + 0.25 * r.popN : 0.65 * r.sim + 0.35 * r.popN);
  scored.sort((a, b) => finalScore(b) - finalScore(a));
  return { ids: [...new Set(scored.map((r) => String(r.t._id)))], ai };
}

async function ownProfile(userId: string, profileId: string) {
  const profile = isValidObjectId(profileId) ? await Profile.findOne({ _id: profileId, user: userId }) : null;
  if (!profile) throw new AppError(404, "Profile not found");
  return profile;
}

export async function recommend(userId: string, profileId: string, page: number, limit: number) {
  const profile = await ownProfile(userId, profileId);
  let hit = cache.get(profileId);
  if (!hit || Date.now() - hit.at > TTL_MS) {
    hit = { ...(await rankIds(userId, profile)), at: Date.now() };
    cache.set(profileId, hit);
  }
  const ids = hit.ids.slice((page - 1) * limit, page * limit);
  const docs = await Title.find({ _id: { $in: ids } });
  const byId = new Map(docs.map((d) => [d.id, d]));
  return { items: ids.map((i) => byId.get(i)).filter(Boolean), page, limit, total: hit.ids.length, totalPages: Math.ceil(hit.ids.length / limit), aiRanked: hit.ai };
}

export async function giveFeedback(userId: string, profileId: string, titleId: string, type: (typeof FEEDBACK_TYPES)[number]) {
  const profile = await ownProfile(userId, profileId);
  if (!isValidObjectId(titleId) || !(await Title.exists({ _id: titleId, published: true }))) throw new AppError(404, "Title not found");
  await Feedback.findOneAndUpdate({ profile: profile.id, title: titleId }, { user: userId, type }, { upsert: true });
  clearRecommendationCache(profileId);
  return { saved: true };
}

export async function similarTitles(
  userId: string,
  profileId: string,
  titleId: string,
  limit = 12,
) {
  const profile = await ownProfile(userId, profileId);

  if (!isValidObjectId(titleId)) {
    throw new AppError(404, "Title not found");
  }

  const source = await Title.findOne({
    _id: titleId,
    published: true,
  }).lean();

  if (!source) {
    throw new AppError(404, "Title not found");
  }

  const filter: Record<string, unknown> = {
    published: true,
    _id: { $ne: source._id },
  };

  if (profile.isKids) {
    filter.maturity = { $in: KIDS_MATURITY };
  }

  const candidates = await Title.find(filter).lean();

  const overlap = (a: string[], b: string[]) =>
    a.filter((value) => b.includes(value)).length;

  const ranked = candidates
    .map((candidate) => {
      const genreScore = overlap(source.genres, candidate.genres);
      const castScore = overlap(source.cast, candidate.cast);
      const languageScore =
        lang(source) === lang(candidate) ? 1 : 0;

      return {
        candidate,
        score:
          genreScore * 0.7 +
          castScore * 0.2 +
          languageScore * 0.1,
      };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return {
    items: ranked.map((item) => item.candidate),
    total: ranked.length,
  };
}
