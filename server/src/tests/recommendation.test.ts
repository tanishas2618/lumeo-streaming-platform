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

describe("Recommendations", { skip }, () => {
  let server: Server;
  let mongoose: typeof import("mongoose").default;
  let alice: Client, bob: Client;
  let adult = "", kids = "";
  let svc: typeof import("../services/recommendation.service.js");
  const ids: Record<string, string> = {};
  const slugs = (r: { body: { items: { slug: string }[] } }) => r.body.items.map((t) => t.slug);

  before(async () => {
    process.env.NODE_ENV = "test";
    process.env.MONGODB_URI = testUri!;
    mongoose = (await import("mongoose")).default;
    const { connectDB } = await import("../config/db.js");
    await connectDB();
    await mongoose.connection.dropDatabase();
    await mongoose.syncIndexes();
    svc = await import("../services/recommendation.service.js");
    svc.groq.rank = async () => { throw new Error("offline"); };
    const { Title } = await import("../models/Title.js");
    const mk = async (slug: string, genres: string[], maturity: "U" | "U/A 13+" = "U/A 13+") => {
      const doc = (await Title.create({ slug, title: slug, type: "movie", year: 2024, maturity, synopsis: "x", genres })) as unknown as { id: string };
      ids[slug] = doc.id;
    };
    await mk("space-1", ["Sci-Fi"]); await mk("space-2", ["Sci-Fi"]); await mk("space-3", ["Sci-Fi"]);
    await mk("romcom", ["Romance"]); await mk("cartoon", ["Animation"], "U");
    const app = (require("../app") as typeof import("../app.js")).default;
    server = app.listen(0);
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    alice = new Client(base); bob = new Client(base);
    await alice.post("/api/auth/register", { name: "Alice Tester", email: "alice@example.com", password: "Passw0rdOk" });
    await bob.post("/api/auth/register", { name: "Bob Tester", email: "bob@example.com", password: "Passw0rdOk" });
    adult = (await alice.get("/api/profiles")).body.profiles[0].id;
    kids = (await alice.post("/api/profiles", { name: "Kids", isKids: true })).body.profile.id;
  });
  after(async () => {
    server?.close();
    await mongoose?.disconnect();
  });

  const get = (profile: string, extra = "") => alice.get(`/api/recommendations?profileId=${profile}${extra}`);
  const feedback = (titleId: string, type: string, profile = adult) => alice.post("/api/recommendations/feedback", { profileId: profile, titleId, type });

  it("works without any history and never lists a title twice", async () => {
    const r = await get(adult);
    assert.equal(r.status, 200);
    assert.equal(new Set(slugs(r)).size, 5);
  });

  it("uses My List as a taste signal and refreshes recommendations after add and remove", async () => {
    const before = slugs(await get(adult));
    assert.ok(before.includes("space-1"));

    const added = await alice.post("/api/watchlist", {
      profileId: adult,
      titleId: ids["space-1"],
    });

    assert.equal(added.status, 200);
    assert.equal(added.body.added, true);

    const afterAdd = slugs(await get(adult));
    assert.ok(!afterAdd.includes("space-1"));
    assert.ok(afterAdd.indexOf("space-2") < afterAdd.indexOf("romcom"));

    const removed = await alice.delete(
      `/api/watchlist/${ids["space-1"]}?profileId=${adult}`,
    );

    assert.equal(removed.status, 200);
    assert.equal(removed.body.removed, true);

    const afterRemove = slugs(await get(adult));
    assert.ok(afterRemove.includes("space-1"));
  });
  it("ranks titles like the one you liked first (More Like This)", async () => {
    await feedback(ids["space-1"], "more_like_this");
    const s = slugs(await get(adult));
    assert.ok(!s.includes("space-1"));
    assert.ok(s.indexOf("space-2") < s.indexOf("romcom"));
    assert.ok(s.indexOf("space-3") < s.indexOf("romcom"));
  });
  it("hides Not Interested and Already Watched titles", async () => {
    await feedback(ids["romcom"], "not_interested");
    await feedback(ids["space-3"], "already_watched");
    const s = slugs(await get(adult));
    assert.ok(!s.includes("romcom") && !s.includes("space-3"));
  });
  it("paginates without repeating titles", async () => {
    const a = slugs(await get(adult, "&limit=1&page=1"));
    const b = slugs(await get(adult, "&limit=1&page=2"));
    assert.equal(a.length, 1);
    assert.notEqual(a[0], b[0]);
  });
  it("shows only kids-safe titles on a Kids profile", async () => {
    assert.deepEqual(slugs(await get(kids)), ["cartoon"]);
  });
  it("uses the AI order when Groq answers, and says so", async () => {
    svc.groq.rank = async () => [ids["space-2"], ids["space-1"]];
    svc.clearRecommendationCache();
    const r = await get(adult);
    assert.equal(r.body.aiRanked, true);
    assert.equal(slugs(r)[0], "space-2"); // without the AI, the title you liked (space-1) comes first
    svc.groq.rank = async () => { throw new Error("offline"); };
  });
  it("rejects another account's profile and bad feedback", async () => {
    assert.equal((await bob.get(`/api/recommendations?profileId=${adult}`)).status, 404);
    assert.equal((await feedback(ids["romcom"], "love_it")).status, 400);
  });
});
