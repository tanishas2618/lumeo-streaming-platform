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

describe("Kids restrictions", { skip }, () => {
  let server: Server;
  let tmp: string;
  let mongoose: typeof import("mongoose").default;
  let alice: Client, bob: Client;
  let adult = "", kids = "", bobProfile = "";

  before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lumeo-kids-"));
    fs.writeFileSync(path.join(tmp, "v.mp4"), crypto.randomBytes(2000));
    process.env.NODE_ENV = "test";
    process.env.MONGODB_URI = testUri!;
    process.env.VIDEO_DIR = tmp;
    mongoose = (await import("mongoose")).default;
    const { connectDB } = await import("../config/db.js");
    await connectDB();
    await mongoose.connection.dropDatabase();
    await mongoose.syncIndexes();
    const { Title } = await import("../models/Title.js");
    const b = { year: 2024, synopsis: "x", type: "movie" as const, videoKey: "v.mp4" };
    await Title.create({ ...b, slug: "kid-movie", title: "Kid Movie", maturity: "U/A 7+" });
    await Title.create({ ...b, slug: "adult-movie", title: "Adult Movie", maturity: "U/A 16+" });
    const app = (require("../app") as typeof import("../app.js")).default;
    server = app.listen(0);
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    alice = new Client(base);
    bob = new Client(base);
    const c = (n: string) => ({ name: `${n} Tester`, email: `${n}@example.com`, password: "Passw0rdOk" });
    await alice.post("/api/auth/register", c("alice"));
    await bob.post("/api/auth/register", c("bob"));
    adult = (await alice.get("/api/profiles")).body.profiles[0].id;
    kids = (await alice.post("/api/profiles", { name: "Kids", isKids: true })).body.profile.id;
    bobProfile = (await bob.get("/api/profiles")).body.profiles[0].id;
  });

  after(async () => {
    server?.close();
    await mongoose?.disconnect();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  const status = async (p: string) => {
    const url = new URL(p, "http://localhost");
    const profileId = url.searchParams.get("profile");

    if (!profileId) {
      return (await alice.raw(p, { Range: "bytes=0-9" })).status;
    }

    const started = await alice.post("/api/stream/playback/start", {
      profileId, kind: "movie", contentId: url.pathname.split("/").pop(),
    });

    if (started.status !== 201) return started.status;

    const { leaseId, token } = started.body;
    url.searchParams.set("lease", leaseId);
    url.searchParams.set("token", token);

    try {
      return (await alice.raw(url.pathname + url.search, { Range: "bytes=0-9" })).status;
    } finally {
      await alice.post("/api/stream/playback/release", { leaseId, token });
    }
  };

  it("blocks mature streams for Kids profiles", async () => {
    assert.equal(await status(`/api/stream/movies/adult-movie?profile=${kids}`), 403);
    assert.equal(await status(`/api/stream/movies/kid-movie?profile=${kids}`), 206);
  });
  it("lets adult profiles watch mature titles", async () => {
    assert.equal(await status(`/api/stream/movies/adult-movie?profile=${adult}`), 206);
  });
  it("treats a missing profile like a Kids profile", async () => {
    assert.equal(await status("/api/stream/movies/adult-movie"), 403);
    assert.equal(await status("/api/stream/movies/kid-movie"), 400);
  });
  it("rejects another account's profile", async () => {
    assert.equal(await status(`/api/stream/movies/kid-movie?profile=${bobProfile}`), 404);
  });
  it("refuses to save or read progress for mature titles on a Kids profile", async () => {
    const body = { profileId: kids, kind: "movie", contentId: "adult-movie", positionSec: 10, durationSec: 100, clientTs: Date.now() };
    assert.equal((await alice.post("/api/progress", body)).status, 403);
    assert.equal((await alice.post("/api/progress", { ...body, profileId: adult })).status, 200);
  });
  it("filters the catalogue when kids=1", async () => {
    const all = (await alice.get("/api/titles")).body.items.map((t: { slug: string }) => t.slug);
    const safe = (await alice.get("/api/titles?kids=1")).body.items.map((t: { slug: string }) => t.slug);
    assert.deepEqual(all.sort(), ["adult-movie", "kid-movie"]);
    assert.deepEqual(safe, ["kid-movie"]);
    assert.equal((await alice.get("/api/titles/adult-movie?kids=1")).status, 404);
    assert.equal((await alice.get("/api/titles/adult-movie")).status, 200);
    assert.equal((await alice.get("/api/titles/featured?kids=1")).body.title.slug, "kid-movie");
  });
});
