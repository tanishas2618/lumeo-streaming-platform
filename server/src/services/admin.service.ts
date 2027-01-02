import { isValidObjectId } from "mongoose";
import { AuditLog } from "../models/AuditLog";
import { Episode } from "../models/Episode";
import { Feedback } from "../models/Feedback";
import { LoginEvent } from "../models/LoginEvent";
import { Payment, Subscription } from "../models/Billing";
import { PlaybackLease } from "../models/PlaybackLease";
import { Watchlist } from "../models/Watchlist";
import { Season } from "../models/Season";
import { Title } from "../models/Title";
import { User } from "../models/User";
import { WatchProgress } from "../models/WatchProgress";
import { AppError } from "../utils/AppError";
import { clearRecommendationCache } from "./recommendation.service";

export type Actor = { id: string; email: string; ip?: string };
type Q = Record<string, unknown> & { page: number; limit: number };

export const audit = (a: Actor, action: string, summary: string, target?: string) =>
  AuditLog.create({ actor: a.id, actorEmail: a.email, action, summary, target, ip: a.ip });

const paged = async (model: { find: Function; countDocuments: Function }, filter: object, q: Q, sort: Record<string, 1 | -1>) => {
  const [items, total] = await Promise.all([model.find(filter).sort(sort).skip((q.page - 1) * q.limit).limit(q.limit), model.countDocuments(filter)]);
  return { items, page: q.page, limit: q.limit, total, totalPages: Math.ceil(total / q.limit) };
};
const rx = (s: string) => new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
const dir = (o: unknown) => (o === "asc" ? 1 : -1);

export async function stats() {
  const since = new Date(Date.now() - 30 * 86_400_000);
  const day = (f: string) => ({ $dateToString: { format: "%Y-%m-%d", date: f } });
  const [users, titleCounts, plans, paymentStats, failed, activity, logins] = await Promise.all([
    User.countDocuments(),
    Title.aggregate<{ total: number; movies: number; series: number; published: number; unpublished: number }>([{
      $group: {
        _id: null,
        total: { $sum: 1 },
        movies: { $sum: { $cond: [{ $eq: ["$type", "movie"] }, 1, 0] } },
        series: { $sum: { $cond: [{ $eq: ["$type", "series"] }, 1, 0] } },
        published: { $sum: { $cond: ["$published", 1, 0] } },
        unpublished: { $sum: { $cond: ["$published", 0, 1] } },
      },
    }]),
    Subscription.aggregate<{ _id: string; n: number }>([
      { $match: { currentPeriodEnd: { $gt: new Date() } } },
      { $group: { _id: "$plan", n: { $sum: 1 } } },
    ]),
    Payment.aggregate<{ totals: { total: number; n: number; last30: number }[]; byDay: { _id: string; paise: number }[] }>([
      { $match: { status: "paid", provider: { $nin: ["mock", "stripe_test", "razorpay_test"] } } },
      {
        $facet: {
          totals: [{
            $group: {
              _id: null,
              total: { $sum: "$amountPaise" },
              n: { $sum: 1 },
              last30: { $sum: { $cond: [{ $gte: ["$createdAt", since] }, "$amountPaise", 0] } },
            },
          }],
          byDay: [
            { $match: { createdAt: { $gte: since } } },
            { $group: { _id: day("$createdAt"), paise: { $sum: "$amountPaise" } } },
            { $sort: { _id: 1 } },
          ],
        },
      },
    ]),
    Payment.countDocuments({ status: "failed", provider: { $nin: ["mock", "stripe_test", "razorpay_test"] } }),
    WatchProgress.aggregate<{
      plays: { _id: string; n: number }[];
      popular: { title?: string; viewers: number }[];
    }>([{
      $facet: {
        plays: [
          { $match: { updatedAt: { $gte: since } } },
          { $group: { _id: day("$updatedAt"), n: { $sum: 1 } } },
          { $sort: { _id: 1 } },
        ],
        popular: [
          { $group: { _id: { t: "$title", p: "$profile" } } },
          { $group: { _id: "$_id.t", viewers: { $sum: 1 } } },
          { $sort: { viewers: -1 } },
          { $limit: 5 },
          { $lookup: { from: "titles", localField: "_id", foreignField: "_id", as: "t" } },
          { $project: { viewers: 1, title: { $arrayElemAt: ["$t.title", 0] } } },
        ],
      },
    }]),
    LoginEvent.aggregate([{ $match: { createdAt: { $gte: since } } }, { $group: { _id: { ok: "$success", day: day("$createdAt") }, n: { $sum: 1 } } }, { $sort: { "_id.day": 1 } }]),
  ]);
  const paymentResult = paymentStats[0] ?? { totals: [], byDay: [] };
  const activityResult = activity[0] ?? { plays: [], popular: [] };
  return {
    totals: {
      users,
      titles: titleCounts[0]?.total ?? 0,
      movies: titleCounts[0]?.movies ?? 0,
      series: titleCounts[0]?.series ?? 0,
      publishedTitles: titleCounts[0]?.published ?? 0,
      unpublishedTitles: titleCounts[0]?.unpublished ?? 0,
      activeSubscriptions: plans.reduce((sum, p) => sum + p.n, 0),
      revenuePaise: paymentResult.totals[0]?.total ?? 0,
      revenueLast30Paise: paymentResult.totals[0]?.last30 ?? 0,
      paidPayments: paymentResult.totals[0]?.n ?? 0,
      failedPayments: failed,
    },
    viewsByDay: activityResult.plays.map((p) => ({ day: p._id, count: p.n })),
    revenueByDay: paymentResult.byDay.map((r) => ({ day: r._id, paise: r.paise })),
    popular: activityResult.popular.map((p) => ({ title: p.title ?? "Deleted title", viewers: p.viewers })),
    plans: plans.map((p) => ({ plan: p._id, count: p.n })),
    logins: logins.map((l) => ({ day: l._id.day, success: l._id.ok, count: l.n })),
  };
}

export const listUsers = (q: Q & { q?: string; role?: string; sort: string; order: string }) =>
  paged(User, { ...(q.q ? { $or: [{ name: rx(q.q) }, { email: rx(q.q) }] } : {}), ...(q.role ? { role: q.role } : {}) }, q, { [q.sort]: dir(q.order) });
export const listTitles = (q: Q & { q?: string; type?: string; published?: boolean; sort: string; order: string }) =>
  paged(Title, { ...(q.q ? { title: rx(q.q) } : {}), ...(q.type ? { type: q.type } : {}), ...(q.published !== undefined ? { published: q.published } : {}) }, q, { [q.sort]: dir(q.order) });
export const listPayments = (q: Q & { status?: string }) => paged(Payment, q.status ? { status: q.status } : {}, q, { createdAt: -1 });
export const listLogins = (q: Q & { success?: boolean; suspicious?: boolean }) =>
  paged(LoginEvent, { ...(q.success !== undefined ? { success: q.success } : {}), ...(q.suspicious !== undefined ? { suspicious: q.suspicious } : {}) }, q, { createdAt: -1 });
export const listAudit = (q: Q & { action?: string }) => paged(AuditLog, q.action ? { action: q.action } : {}, q, { createdAt: -1 });

export async function setRole(a: Actor, userId: string, role: "user" | "admin") {
  if (!isValidObjectId(userId)) throw new AppError(404, "User not found");
  if (userId === a.id) throw new AppError(400, "You cannot change your own role");
  const user = await User.findByIdAndUpdate(userId, { role }, { returnDocument: "after" });
  if (!user) throw new AppError(404, "User not found");
  await audit(a, "user.role", `Set ${user.email} to ${role}`, userId);
  return user;
}

export async function createTitle(a: Actor, body: object & { slug: string }) {
  if (await Title.exists({ slug: body.slug })) throw new AppError(409, "That slug is already used");
  const t = await Title.create(body);
  await audit(a, "title.create", `Created "${t.title}"`, t.id);
  return t;
}
export async function updateTitle(a: Actor, id: string, body: object) {
  const t = isValidObjectId(id) ? await Title.findByIdAndUpdate(id, body, { returnDocument: "after", runValidators: true }) : null;
  if (!t) throw new AppError(404, "Title not found");
  clearRecommendationCache();
  await audit(a, "title.update", `Updated "${t.title}"`, id);
  return t;
}
export async function bulkTitles(a: Actor, ids: string[], action: "publish" | "unpublish" | "delete") {
  const good = ids.filter((i) => isValidObjectId(i));
  if (action === "delete") {
    const episodes = await Episode.find({ title: { $in: good } }, "_id");
    const episodeIds = episodes.map((episode) => String(episode._id));
    await Promise.all([
      Episode.deleteMany({ title: { $in: good } }),
      Season.deleteMany({ title: { $in: good } }),
      WatchProgress.deleteMany({ title: { $in: good } }),
      Feedback.deleteMany({ title: { $in: good } }),
      Watchlist.deleteMany({ title: { $in: good } }),
      PlaybackLease.deleteMany({
        $or: [
          { contentKind: "movie", contentId: { $in: good } },
          { contentKind: "episode", contentId: { $in: episodeIds } },
        ],
      }),
    ]);
  }
  const r = action === "delete" ? await Title.deleteMany({ _id: { $in: good } }) : await Title.updateMany({ _id: { $in: good } }, { published: action === "publish" });
  clearRecommendationCache();
  const n = "deletedCount" in r ? r.deletedCount : r.modifiedCount;
  await audit(a, `title.${action}`, `${action} ${n} title(s)`, good.join(","));
  return { affected: n };
}

/** CSV cells starting with = + - @ are prefixed so spreadsheets do not run them as formulas. */
const cell = (v: unknown) => {
  let s = v instanceof Date ? v.toISOString() : String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};
export async function exportCsv(a: Actor, kind: "users" | "payments" | "titles" | "logins") {
  const src = {
    users: { rows: await User.find().sort({ createdAt: -1 }).limit(10000), cols: ["name", "email", "role", "createdAt"] },
    payments: { rows: await Payment.find().sort({ createdAt: -1 }).limit(10000), cols: ["provider", "razorpayOrderId", "stripeCheckoutSessionId", "stripePaymentIntentId", "plan", "amountPaise", "status", "createdAt"] },
    titles: { rows: await Title.find().sort({ createdAt: -1 }).limit(10000), cols: ["slug", "title", "type", "year", "maturity", "published"] },
    logins: { rows: await LoginEvent.find().sort({ createdAt: -1 }).limit(10000), cols: ["email", "success", "suspicious", "reason", "ip", "createdAt"] },
  }[kind];
  await audit(a, "export", `Exported ${kind} as CSV`);
  return [
  src.cols.join(","),
  ...src.rows.map((r) => {
    const row = r as unknown as Record<string, unknown>;
    const isMock =
      kind === "payments" &&
      (row.provider === "mock" ||
        String(row.razorpayOrderId ?? "").startsWith("mock_order_"));

    return src.cols
      .map((c) => {
        if (isMock && c === "razorpayOrderId") return cell("Mock checkout");
        if (isMock && c === "provider") return cell("mock");
        if (isMock && c === "status") return cell("Simulated (Mock)");
        if (c === "provider" && !row.provider) return cell("razorpay_legacy");
        return cell(row[c]);
      })
      .join(",");
  }),
].join("\n");
}
