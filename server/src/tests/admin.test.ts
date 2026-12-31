import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import type { Server } from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";

const testUri = process.env.TEST_MONGODB_URI;
const skip = !testUri ? "TEST_MONGODB_URI is not set" : !/_test(\?|$)/.test(testUri) ? "TEST_MONGODB_URI database name must end with _test" : false;

class Client {
  private jar = new Map<string, { value: string; path: string }>();
  constructor(private base: string) {}
  cookieFor(p: string) {
    return [...this.jar].filter(([, c]) => p.startsWith(c.path)).map(([k, c]) => `${k}=${c.value}`).join("; ");
  }
  setCookie = (n: string, v: string, p = "/") => void this.jar.set(n, { value: v, path: p });
  async request(method: string, p: string, body?: unknown) {
    const cookie = this.cookieFor(p);
    const res = await fetch(this.base + p, { method, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const sc of res.headers.getSetCookie()) {
      const [pair, ...attrs] = sc.split("; ");
      const i = pair.indexOf("=");
      const name = pair.slice(0, i), value = pair.slice(i + 1);
      const path2 = attrs.find((a) => a.toLowerCase().startsWith("path="))?.slice(5) ?? "/";
      if (!value) this.jar.delete(name); else this.jar.set(name, { value, path: path2 });
    }
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  }
  /** Raw request for binary responses (video). */
  raw(p: string, headers: Record<string, string> = {}, method = "GET", signal?: AbortSignal) {
    const cookie = this.cookieFor(p);
    return fetch(this.base + p, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...headers }, signal });
  }
  get = (p: string) => this.request("GET", p);
  post = (p: string, b?: unknown) => this.request("POST", p, b ?? {});
  delete = (p: string) => this.request("DELETE", p);
}

describe("Admin API", { skip }, () => {
  let server: Server;
  let mongoose: typeof import("mongoose").default;
  let admin: Client, user: Client, bobId = "", adminId = "";
  const body = { slug: "new-film", type: "movie", title: "New Film", year: 2024, maturity: "U/A 13+", synopsis: "x", genres: ["Drama"] };

  before(async () => {
    process.env.NODE_ENV = "test";
    process.env.MONGODB_URI = testUri!;
    mongoose = (await import("mongoose")).default;
    const { connectDB } = await import("../config/db.js");
    await connectDB();
    await mongoose.connection.dropDatabase();
    await mongoose.syncIndexes();
    const app = (require("../app") as typeof import("../app.js")).default;
    server = app.listen(0);
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    admin = new Client(base); user = new Client(base);
    adminId = (await admin.post("/api/auth/register", { name: "=Admin Boss", email: "admin@example.com", password: "Passw0rdOk" })).body.user.id;
    bobId = (await user.post("/api/auth/register", { name: "Bob Tester", email: "bob@example.com", password: "Passw0rdOk" })).body.user.id;
    const { User } = await import("../models/User.js");
    await User.updateOne({ email: "admin@example.com" }, { role: "admin" });
  });
  after(async () => {
    server?.close();
    await mongoose?.disconnect();
  });

  it("refuses everyone who is not an admin", async () => {
    const anonymous = new Client(`http://127.0.0.1:${(server.address() as { port: number }).port}`);
    const routes: [string, string, unknown?][] = [
      ["GET", "/api/admin/stats"],
      ["GET", "/api/admin/users"],
      ["PATCH", `/api/admin/users/${bobId}/role`, { role: "admin" }],
      ["GET", "/api/admin/titles"],
      ["POST", "/api/admin/titles", body],
      ["PATCH", "/api/admin/titles/000000000000000000000001", { title: "x" }],
      ["POST", "/api/admin/titles/bulk", { ids: ["000000000000000000000001"], action: "delete" }],
      ["POST", "/api/admin/titles/000000000000000000000001/video"],
      ["POST", "/api/admin/titles/000000000000000000000001/poster"],
      ["POST", "/api/admin/titles/000000000000000000000001/backdrop"],
      ["GET", "/api/admin/titles/000000000000000000000001"],
      ["GET", "/api/admin/titles/000000000000000000000001/seasons"],
      ["POST", "/api/admin/titles/000000000000000000000001/seasons", { number: 1 }],
      ["DELETE", "/api/admin/seasons/000000000000000000000001"],
      ["POST", "/api/admin/seasons/000000000000000000000001/episodes", { number: 1, name: "Pilot" }],
      ["PATCH", "/api/admin/episodes/000000000000000000000001", { name: "Pilot" }],
      ["DELETE", "/api/admin/episodes/000000000000000000000001"],
      ["POST", "/api/admin/episodes/000000000000000000000001/video"],
      ["GET", "/api/admin/payments"],
      ["GET", "/api/admin/logins"],
      ["GET", "/api/admin/audit"],
      ["GET", "/api/admin/export/users"],
    ];
    for (const [method, route, requestBody] of routes) {
      assert.equal((await anonymous.request(method, route, requestBody)).status, 401, `anonymous ${method} ${route}`);
      assert.equal((await user.request(method, route, requestBody)).status, 403, `user ${method} ${route}`);
    }
  });
  it("returns dashboard statistics", async () => {
    const r = await admin.get("/api/admin/stats");
    assert.equal(r.status, 200);
    assert.equal(r.body.totals.users, 2);
    assert.equal(r.body.totals.titles, 0);
    assert.equal(r.body.totals.movies, 0);
    assert.equal(r.body.totals.series, 0);
    assert.equal(r.body.totals.publishedTitles, 0);
    assert.equal(r.body.totals.unpublishedTitles, 0);
    assert.equal(r.body.totals.activeSubscriptions, 0);
    assert.equal(r.body.totals.revenuePaise, 0);
    assert.equal(r.body.totals.revenueLast30Paise, 0);
    assert.equal(r.body.totals.paidPayments, 0);
    assert.equal(r.body.totals.failedPayments, 0);
    assert.deepEqual(r.body.viewsByDay, []);
    assert.deepEqual(r.body.revenueByDay, []);
    assert.deepEqual(r.body.popular, []);
    assert.deepEqual(r.body.plans, []);
  });
  it("counts title states and only production payment activity", async () => {
    const [{ Payment, Subscription }, { Title }] = await Promise.all([
      import("../models/Billing.js"),
      import("../models/Title.js"),
    ]);
    const titleIds: string[] = [];
    const paymentIds: string[] = [];
    const subscriptionIds: string[] = [];
    try {
      const statsTitle = { year: 2024, maturity: "U/A 13+" as const, synopsis: "Dashboard stats fixture", genres: ["Drama"] };
      const titles = await Title.create([
        { ...statsTitle, slug: "stats-movie-published", title: "Stats Movie Published", type: "movie" as const, published: true },
        { ...statsTitle, slug: "stats-movie-unpublished", title: "Stats Movie Unpublished", type: "movie" as const, published: false },
        { ...statsTitle, slug: "stats-series-published", title: "Stats Series Published", type: "series" as const, published: true },
        { ...statsTitle, slug: "stats-series-unpublished", title: "Stats Series Unpublished", type: "series" as const, published: false },
      ]);
      titleIds.push(...titles.map((title) => title.id));
      const payments = await Payment.create([
        { user: bobId, plan: "basic", amountPaise: 1000, provider: "razorpay_legacy", status: "paid" },
        { user: bobId, plan: "basic", amountPaise: 5000, provider: "razorpay_legacy", status: "paid", createdAt: new Date(Date.now() - 31 * 86_400_000) },
        { user: bobId, plan: "basic", amountPaise: 2000, provider: "mock", status: "paid" },
        { user: bobId, plan: "basic", amountPaise: 3000, provider: "stripe_test", status: "paid" },
        { user: bobId, plan: "basic", amountPaise: 1000, provider: "razorpay_legacy", status: "failed" },
        { user: bobId, plan: "basic", amountPaise: 1000, provider: "mock", status: "failed" },
        { user: bobId, plan: "basic", amountPaise: 1000, provider: "stripe_test", status: "failed" },
      ]);
      paymentIds.push(...payments.map((payment) => payment.id));
      const oldPaymentDate = new Date(Date.now() - 31 * 86_400_000);
      await Payment.collection.updateOne(
        { _id: payments[1]._id },
        { $set: { createdAt: oldPaymentDate, updatedAt: oldPaymentDate } },
      );
      const subscriptions = await Subscription.create([
        { user: bobId, plan: "standard", currentPeriodEnd: new Date(Date.now() + 86_400_000) },
        { user: adminId, plan: "premium", currentPeriodEnd: new Date(Date.now() - 86_400_000) },
      ]);
      subscriptionIds.push(...subscriptions.map((subscription) => subscription.id));

      const stats = (await admin.get("/api/admin/stats")).body;
      assert.deepEqual(
        [stats.totals.movies, stats.totals.series, stats.totals.publishedTitles, stats.totals.unpublishedTitles],
        [2, 2, 2, 2],
      );
      assert.equal(stats.totals.titles, 4);
      assert.equal(stats.totals.activeSubscriptions, 1);
      assert.deepEqual(stats.plans, [{ plan: "standard", count: 1 }]);
      assert.equal(stats.totals.revenuePaise, 6000);
      assert.equal(stats.totals.revenueLast30Paise, 1000);
      assert.equal(stats.totals.paidPayments, 2);
      assert.equal(stats.totals.failedPayments, 1);
      assert.equal(stats.revenueByDay.reduce((sum: number, row: { paise: number }) => sum + row.paise, 0), 1000);
    } finally {
      await Promise.all([
        Title.deleteMany({ _id: { $in: titleIds } }),
        Payment.deleteMany({ _id: { $in: paymentIds } }),
        Subscription.deleteMany({ _id: { $in: subscriptionIds } }),
      ]);
    }
  });
  it("validates admin list filters and pagination and treats search text literally", async () => {
    for (const route of [
      "/api/admin/users?page=0",
      "/api/admin/users?page=1.5",
      "/api/admin/users?limit=101",
      "/api/admin/users?role=owner",
      "/api/admin/users?sort=passwordHash",
      "/api/admin/titles?type=show",
      "/api/admin/titles?published=yes",
      "/api/admin/payments?status=refunded",
      "/api/admin/logins?success=maybe",
      "/api/admin/logins?suspicious=1",
      `/api/admin/audit?action=${"x".repeat(61)}`,
    ]) {
      assert.equal((await admin.get(route)).status, 400, route);
    }
    const literalRegex = await admin.get("/api/admin/users?q=%2E%2A");
    assert.equal(literalRegex.status, 200);
    assert.equal(literalRegex.body.total, 0);
  });
  it("creates a title, rejects a duplicate slug and validates input", async () => {
    assert.equal((await admin.post("/api/admin/titles", body)).status, 201);
    assert.equal((await admin.post("/api/admin/titles", body)).status, 409);
    assert.equal((await admin.post("/api/admin/titles", { ...body, slug: "Bad Slug!" })).status, 400);
  });
  it("hides unpublished titles from the public catalogue and deletes in bulk", async () => {
    const id = (await admin.get("/api/admin/titles?q=New")).body.items[0].id;
    assert.equal((await admin.post("/api/admin/titles/bulk", { ids: [id], action: "unpublish" })).body.affected, 1);
    assert.equal((await user.get("/api/titles")).body.items.length, 0);
    assert.equal((await admin.post("/api/admin/titles/bulk", { ids: [id], action: "delete" })).body.affected, 1);
  });
  it("lists users with search and pagination, and changes roles", async () => {
    const r = await admin.get("/api/admin/users?q=bob&limit=1");
    assert.equal(r.body.total, 1);
    for (const field of ["passwordHash", "emailVerificationTokenHash", "passwordResetTokenHash", "parentPinHash"]) {
      assert.equal(field in r.body.items[0], false, `${field} must not be exposed`);
    }
    assert.equal((await admin.request("PATCH", `/api/admin/users/${bobId}/role`, { role: "admin" })).status, 200);
    assert.equal((await user.get("/api/admin/stats")).status, 200); // takes effect without signing in again
    assert.equal((await admin.request("PATCH", `/api/admin/users/${adminId}/role`, { role: "user" })).status, 400);
  });
  it("exports CSV with formula protection and records audit entries", async () => {
    const r = await admin.raw("/api/admin/export/users");
    assert.match(await r.text(), /"'=Admin Boss"/);
    const actions = (await admin.get("/api/admin/audit?limit=50")).body.items.map((a: { action: string }) => a.action);
    for (const a of ["title.create", "title.unpublish", "title.delete", "user.role", "export"]) assert.ok(actions.includes(a), a);
  });
  it("lists logins and failed payments", async () => {
    assert.ok((await admin.get("/api/admin/logins")).body.total >= 2);
    assert.equal((await admin.get("/api/admin/payments?status=failed")).body.total, 0);
  });

  it("manages seasons and episodes with validation", async () => {
    const t = (await admin.post("/api/admin/titles", { ...body, slug: "show", type: "series", title: "Show" })).body.title;
    assert.equal((await admin.get(`/api/admin/titles/${t.id}/seasons`)).body.seasons.length, 0);
    const season = (await admin.post(`/api/admin/titles/${t.id}/seasons`, { number: 1 })).body.season;
    assert.equal((await admin.post(`/api/admin/titles/${t.id}/seasons`, { number: 1 })).status, 409);
    const ep = { number: 1, name: "Pilot", introStart: 5, introEnd: 15 };
    const made = await admin.post(`/api/admin/seasons/${season.id}/episodes`, ep);
    assert.equal(made.status, 201);
    assert.equal(made.body.episode.introStart, 5);
    assert.equal(made.body.episode.introEnd, 15);
    assert.equal((await admin.post(`/api/admin/seasons/${season.id}/episodes`, ep)).status, 409);
    assert.equal((await admin.post(`/api/admin/seasons/${season.id}/episodes`, { ...ep, number: 2, introStart: 20, introEnd: 10 })).status, 400);
    assert.equal((await admin.request("PATCH", `/api/admin/episodes/${made.body.episode.id}`, { introStart: 15 })).status, 400);
    assert.equal((await admin.request("PATCH", `/api/admin/episodes/${made.body.episode.id}`, { introEnd: 5 })).status, 400);
    const startUpdate = await admin.request("PATCH", `/api/admin/episodes/${made.body.episode.id}`, { introStart: 6 });
    assert.equal(startUpdate.status, 200);
    assert.equal(startUpdate.body.episode.introStart, 6);
    assert.equal(startUpdate.body.episode.introEnd, 15);
    const endUpdate = await admin.request("PATCH", `/api/admin/episodes/${made.body.episode.id}`, { introEnd: 16 });
    assert.equal(endUpdate.status, 200);
    assert.equal(endUpdate.body.episode.introStart, 6);
    assert.equal(endUpdate.body.episode.introEnd, 16);
    await admin.request("PATCH", `/api/admin/users/${bobId}/role`, { role: "user" }); // Bob was promoted in an earlier test
    assert.equal((await user.post(`/api/admin/seasons/${season.id}/episodes`, { ...ep, number: 3 })).status, 403);
    const listed = (await admin.get(`/api/admin/titles/${t.id}/seasons`)).body.seasons[0];
    assert.equal(listed.episodes[0].name, "Pilot");
    assert.equal((await admin.request("DELETE", `/api/admin/seasons/${season.id}`)).status, 204);
    assert.equal((await admin.get(`/api/admin/titles/${t.id}/seasons`)).body.seasons.length, 0);
  });
  it("bulk-deletes series and movie records without affecting unrelated content", async () => {
    const series = (await admin.post("/api/admin/titles", {
      ...body, slug: "bulk-delete-series", type: "series", title: "Bulk Delete Series",
    })).body.title;
    const season = (await admin.post(`/api/admin/titles/${series.id}/seasons`, { number: 1 })).body.season;
    const episode = (await admin.post(`/api/admin/seasons/${season.id}/episodes`, {
      number: 1, name: "Bulk Delete Episode", introStart: 5, introEnd: 15,
    })).body.episode;
    const movie = (await admin.post("/api/admin/titles", {
      ...body, slug: "bulk-delete-movie", title: "Bulk Delete Movie",
    })).body.title;
    const unrelatedSeries = (await admin.post("/api/admin/titles", {
      ...body, slug: "unrelated-series", type: "series", title: "Unrelated Series",
    })).body.title;
    const unrelatedSeason = (await admin.post(`/api/admin/titles/${unrelatedSeries.id}/seasons`, { number: 1 })).body.season;
    const unrelatedEpisode = (await admin.post(`/api/admin/seasons/${unrelatedSeason.id}/episodes`, {
      number: 1, name: "Unrelated Episode",
    })).body.episode;
    const unrelatedMovie = (await admin.post("/api/admin/titles", {
      ...body, slug: "unrelated-movie", title: "Unrelated Movie",
    })).body.title;

    const [{ Episode }, { Feedback }, { PlaybackLease }, { Profile }, { Season }, { Session }, { Title }, { Watchlist }, { WatchProgress }] = await Promise.all([
      import("../models/Episode.js"),
      import("../models/Feedback.js"),
      import("../models/PlaybackLease.js"),
      import("../models/Profile.js"),
      import("../models/Season.js"),
      import("../models/Session.js"),
      import("../models/Title.js"),
      import("../models/Watchlist.js"),
      import("../models/WatchProgress.js"),
    ]);
    const profile = await Profile.findOne({ user: bobId });
    assert.ok(profile, "registered user profile should exist");
    const session = await Session.create({
      user: bobId,
      activeProfile: profile._id,
      refreshTokenHash: crypto.randomBytes(32).toString("hex"),
      expiresAt: new Date(Date.now() + 60_000),
    });
    await Promise.all([
      WatchProgress.create([
        { profile: profile._id, user: bobId, title: series.id, episode: episode.id, kind: "episode", contentKey: `e:${episode.id}`, positionSec: 30, durationSec: 120 },
        { profile: profile._id, user: bobId, title: unrelatedMovie.id, kind: "movie", contentKey: `m:${unrelatedMovie.id}`, positionSec: 30, durationSec: 120 },
      ]),
      Feedback.create([
        { profile: profile._id, user: bobId, title: series.id, type: "more_like_this" },
        { profile: profile._id, user: bobId, title: unrelatedMovie.id, type: "already_watched" },
      ]),
      Watchlist.create([
        { profile: profile._id, user: bobId, title: series.id },
        { profile: profile._id, user: bobId, title: unrelatedMovie.id },
      ]),
      PlaybackLease.create([
        { user: bobId, slot: 1, profile: profile._id, session: session._id, tokenHash: crypto.randomBytes(32).toString("hex"), contentKind: "episode", contentId: episode.id, heartbeatAt: new Date(), expiresAt: new Date(Date.now() + 60_000) },
        { user: bobId, slot: 2, profile: profile._id, session: session._id, tokenHash: crypto.randomBytes(32).toString("hex"), contentKind: "movie", contentId: movie.id, heartbeatAt: new Date(), expiresAt: new Date(Date.now() + 60_000) },
        { user: bobId, slot: 3, profile: profile._id, session: session._id, tokenHash: crypto.randomBytes(32).toString("hex"), contentKind: "movie", contentId: unrelatedMovie.id, heartbeatAt: new Date(), expiresAt: new Date(Date.now() + 60_000) },
      ]),
    ]);

    const removed = await admin.post("/api/admin/titles/bulk", { ids: [series.id, movie.id], action: "delete" });
    assert.equal(removed.status, 200);
    assert.equal(removed.body.affected, 2);
    assert.equal(await Title.countDocuments({ _id: { $in: [series.id, movie.id] } }), 0);
    assert.equal(await Season.countDocuments({ _id: season.id }), 0);
    assert.equal(await Episode.countDocuments({ _id: episode.id }), 0);
    assert.equal(await WatchProgress.countDocuments({ title: series.id }), 0);
    assert.equal(await Feedback.countDocuments({ title: series.id }), 0);
    assert.equal(await Watchlist.countDocuments({ title: series.id }), 0);
    assert.equal(await PlaybackLease.countDocuments({ contentId: { $in: [episode.id, movie.id] } }), 0);
    assert.equal(await Title.countDocuments({ _id: unrelatedMovie.id }), 1);
    assert.equal(await Season.countDocuments({ _id: unrelatedSeason.id }), 1);
    assert.equal(await Episode.countDocuments({ _id: unrelatedEpisode.id }), 1);
    assert.equal(await WatchProgress.countDocuments({ title: unrelatedMovie.id }), 1);
    assert.equal(await Feedback.countDocuments({ title: unrelatedMovie.id }), 1);
    assert.equal(await Watchlist.countDocuments({ title: unrelatedMovie.id }), 1);
    assert.equal(await PlaybackLease.countDocuments({ contentId: unrelatedMovie.id }), 1);
  });
  it("refuses movies with seasons and uploads without a file", async () => {
    const m = (await admin.post("/api/admin/titles", { ...body, slug: "film-2" })).body.title;
    assert.equal((await admin.post(`/api/admin/titles/${m.id}/seasons`, { number: 1 })).status, 400);
    const res = await fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}/api/admin/titles/${m.id}/poster`, { method: "POST" });
    assert.equal(res.status, 401);
  });
});
