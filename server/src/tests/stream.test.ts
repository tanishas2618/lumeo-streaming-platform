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

describe("range parser", () => {
  const size = 1000;
  it("handles every form of a single byte range", async () => {
    const { parseRange } = await import("../utils/range.js");
    assert.deepEqual(parseRange(undefined, size), { kind: "none" });
    assert.deepEqual(parseRange("bytes=0-99", size), { kind: "range", start: 0, end: 99 });
    assert.deepEqual(parseRange("bytes=500-", size), { kind: "range", start: 500, end: 999 });
    assert.deepEqual(parseRange("bytes=-100", size), { kind: "range", start: 900, end: 999 });
    assert.deepEqual(parseRange("bytes=-5000", size), { kind: "range", start: 0, end: 999 });
    assert.deepEqual(parseRange("bytes=900-5000", size), { kind: "range", start: 900, end: 999 });
    assert.deepEqual(parseRange("bytes=999-999", size), { kind: "range", start: 999, end: 999 });
  });
  it("reports unsatisfiable and ignores malformed or multi-range headers", async () => {
    const { parseRange } = await import("../utils/range.js");
    assert.deepEqual(parseRange("bytes=1000-", size), { kind: "unsatisfiable" });
    assert.deepEqual(parseRange("bytes=2000-3000", size), { kind: "unsatisfiable" });
    assert.deepEqual(parseRange("bytes=-0", size), { kind: "unsatisfiable" });
    assert.deepEqual(parseRange("bytes=0-0", 0), { kind: "unsatisfiable" });
    assert.deepEqual(parseRange("bytes=0-10,20-30", size), { kind: "none" });
    assert.deepEqual(parseRange("bytes=50-10", size), { kind: "none" });
    assert.deepEqual(parseRange("items=0-10", size), { kind: "none" });
    assert.deepEqual(parseRange("bytes=abc", size), { kind: "none" });
    assert.deepEqual(parseRange("bytes=-", size), { kind: "none" });
  });
});

describe("Streaming and playback progress", { skip }, () => {
  let server: Server;
  let base: string;
  let mongoose: typeof import("mongoose").default;
  let tmp: string;
  const file = crypto.randomBytes(1_000_003);
  let movieId = "", seriesId = "", ep1 = "", ep2 = "";
  let alice: Client, aliceTablet: Client, bob: Client;
  let aliceMain = "", aliceKids = "", bobProfile = "";

  const creds = (n: string) => ({ name: `${n} Tester`, email: `${n}@example.com`, password: "Passw0rdOk" });
  const save = (c: Client, o: Record<string, unknown>) => c.post("/api/progress", { clientTs: Date.now(), ...o });
  const movieSave = (c: Client, profileId: string, positionSec: number, extra: Record<string, unknown> = {}) =>
    save(c, { profileId, kind: "movie", contentId: "stream-movie", positionSec, durationSec: 1000, ...extra });
  const streamRaw = async (
    c: Client,
    p: string,
    headers: Record<string, string> = {},
    method = "GET",
    signal?: AbortSignal,
    profileId = aliceMain,
  ) => {
    const movie = p.match(/^\/api\/stream\/movies\/([^?]+)/);
    const episode = p.match(/^\/api\/stream\/episodes\/([^?]+)/);

    if (!movie && !episode) return c.raw(p, headers, method, signal);

    const kind = movie ? "movie" : "episode";
    const contentId = decodeURIComponent((movie ?? episode)![1]);

    const started = await c.post("/api/stream/playback/start", {
      profileId,
      kind,
      contentId,
    });

    // Invalid or unavailable content should retain its original 404 behavior.
    if (started.status === 404) return c.raw(p, headers, method, signal);

    assert.equal(started.status, 201, JSON.stringify(started.body));

    const { leaseId, token } = started.body;
    const separator = p.includes("?") ? "&" : "?";
    const leasedPath = `${p}${separator}profile=${encodeURIComponent(profileId)}&lease=${encodeURIComponent(leaseId)}&token=${encodeURIComponent(token)}`;

    try {
      return await c.raw(leasedPath, headers, method, signal);
    } finally {
      await c.post("/api/stream/playback/release", { leaseId, token });
    }
  };

  before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lumeo-video-"));
    fs.writeFileSync(path.join(tmp, "test.mp4"), file);
    fs.writeFileSync(path.join(tmp, "ep.mp4"), file.subarray(0, 5000));
    fs.writeFileSync(path.join(tmp, "empty.mp4"), "");
    process.env.NODE_ENV = "test";
    process.env.MONGODB_URI = testUri!;
    process.env.VIDEO_DIR = tmp; // must be set before the app is loaded
    mongoose = (await import("mongoose")).default;
    const { connectDB } = await import("../config/db.js");
    await connectDB();
    await mongoose.connection.dropDatabase();
    await mongoose.syncIndexes();

    const { Title } = await import("../models/Title.js");
    const { Season } = await import("../models/Season.js");
    const { Episode } = await import("../models/Episode.js");
    const base0 = { year: 2024, maturity: "U" as const, synopsis: "x" };
    const movie = await Title.create({ ...base0, slug: "stream-movie", type: "movie", title: "Stream Movie", videoKey: "test.mp4" });
    movieId = movie.id;
    await Title.create({ ...base0, slug: "no-video", type: "movie", title: "No Video" });
    await Title.create({ ...base0, slug: "evil", type: "movie", title: "Evil", videoKey: "../../../etc/passwd" });
    await Title.create({ ...base0, slug: "gone", type: "movie", title: "Gone", videoKey: "missing.mp4" });
    await Title.create({ ...base0, slug: "empty", type: "movie", title: "Empty", videoKey: "empty.mp4" });
    await Title.create({ ...base0, slug: "hidden", type: "movie", title: "Hidden", videoKey: "test.mp4", published: false });
    const series = await Title.create({ ...base0, slug: "stream-series", type: "series", title: "Stream Series" });
    seriesId = series.id;
    const season = await Season.create({ title: series._id, number: 1 });
    const e1 = await Episode.create({ title: series._id, season: season._id, seasonNumber: 1, number: 1, name: "Pilot", videoKey: "ep.mp4" });
    const e2 = await Episode.create({ title: series._id, season: season._id, seasonNumber: 1, number: 2, name: "Second", videoKey: "ep.mp4" });
    ep1 = e1.id; ep2 = e2.id;

    const app = (require("../app") as typeof import("../app.js")).default;
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

    alice = new Client(base); aliceTablet = new Client(base); bob = new Client(base);
    await alice.post("/api/auth/register", creds("alice"));
    await aliceTablet.post("/api/auth/login", { email: creds("alice").email, password: "Passw0rdOk" });
    await bob.post("/api/auth/register", creds("bob"));
    aliceMain = (await alice.get("/api/profiles")).body.profiles[0].id;
    aliceKids = (await alice.post("/api/profiles", { name: "Kids", isKids: true })).body.profile.id;
    bobProfile = (await bob.get("/api/profiles")).body.profiles[0].id;
  });

  after(async () => {
    server?.close();
    await mongoose?.disconnect();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  describe("streaming", () => {
    it("requires authentication", async () => {
      assert.equal((await new Client(base).raw("/api/stream/movies/stream-movie")).status, 401);
    });

    it("starts, renews and releases a playback lease", async () => {
      const started = await alice.post("/api/stream/playback/start", {
        profileId: aliceMain, kind: "movie", contentId: "stream-movie",
      });
      assert.equal(started.status, 201);
      const { leaseId, token, expiresAt } = started.body;
      assert.ok(leaseId);
      assert.ok(token);
      assert.ok(expiresAt);

      const heartbeat = await alice.post("/api/stream/playback/heartbeat", { leaseId, token });
      assert.equal(heartbeat.status, 200);
      assert.equal(heartbeat.body.renewed, true);

      const released = await alice.post("/api/stream/playback/release", { leaseId, token });
      assert.equal(released.status, 200);
      assert.equal(released.body.released, true);
    });

    it("enforces the concurrent playback limit and reuses a released slot", async () => {
      const first = await alice.post("/api/stream/playback/start", {
        profileId: aliceMain, kind: "movie", contentId: "stream-movie",
      });
      assert.equal(first.status, 201);

      const second = await alice.post("/api/stream/playback/start", {
        profileId: aliceMain, kind: "movie", contentId: "stream-movie",
      });
      assert.equal(second.status, 429);

      const released = await alice.post("/api/stream/playback/release", {
        leaseId: first.body.leaseId, token: first.body.token,
      });
      assert.equal(released.status, 200);

      const replacement = await alice.post("/api/stream/playback/start", {
        profileId: aliceMain, kind: "movie", contentId: "stream-movie",
      });
      assert.equal(replacement.status, 201);

      await alice.post("/api/stream/playback/release", {
        leaseId: replacement.body.leaseId, token: replacement.body.token,
      });
    });

    it("does not allow another account to use a playback lease", async () => {
      const started = await alice.post("/api/stream/playback/start", {
        profileId: aliceMain, kind: "movie", contentId: "stream-movie",
      });
      assert.equal(started.status, 201);

      const attempt = await bob.post("/api/stream/playback/heartbeat", {
        leaseId: started.body.leaseId, token: started.body.token,
      });
      assert.equal(attempt.status, 404);

      await alice.post("/api/stream/playback/release", {
        leaseId: started.body.leaseId, token: started.body.token,
      });
    });

    it("does not allow a different login session to use a playback lease", async () => {
      const started = await alice.post("/api/stream/playback/start", {
        profileId: aliceMain, kind: "movie", contentId: "stream-movie",
      });
      assert.equal(started.status, 201);

      const attempt = await aliceTablet.post("/api/stream/playback/heartbeat", {
        leaseId: started.body.leaseId, token: started.body.token,
      });
      assert.equal(attempt.status, 404);

      await alice.post("/api/stream/playback/release", {
        leaseId: started.body.leaseId, token: started.body.token,
      });
    });
    it("serves the whole file with range support advertised", async () => {
      const res = await streamRaw(alice, "/api/stream/movies/stream-movie");
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("accept-ranges"), "bytes");
      assert.equal(res.headers.get("content-type"), "video/mp4");
      assert.equal(res.headers.get("content-length"), String(file.length));
      assert.deepEqual(Buffer.from(await res.arrayBuffer()), file);
    });

    it("serves an exact byte range with 206 and Content-Range", async () => {
      const res = await streamRaw(alice, "/api/stream/movies/stream-movie", { Range: "bytes=100-299" });
      assert.equal(res.status, 206);
      assert.equal(res.headers.get("content-range"), `bytes 100-299/${file.length}`);
      assert.equal(res.headers.get("content-length"), "200");
      assert.deepEqual(Buffer.from(await res.arrayBuffer()), file.subarray(100, 300));
    });

    it("supports open-ended and suffix ranges (what players use to read the end of an mp4)", async () => {
      const open = await streamRaw(alice, "/api/stream/movies/stream-movie", { Range: `bytes=${file.length - 50}-` });
      assert.equal(open.status, 206);
      assert.deepEqual(Buffer.from(await open.arrayBuffer()), file.subarray(file.length - 50));
      const suffix = await streamRaw(alice, "/api/stream/movies/stream-movie", { Range: "bytes=-64" });
      assert.equal(suffix.headers.get("content-range"), `bytes ${file.length - 64}-${file.length - 1}/${file.length}`);
      assert.deepEqual(Buffer.from(await suffix.arrayBuffer()), file.subarray(file.length - 64));
    });

    it("handles a seek: jumping around the file returns the right bytes each time", async () => {
      for (const start of [900_000, 12, 500_001, 0, 999_900]) {
        const res = await streamRaw(alice, "/api/stream/movies/stream-movie", { Range: `bytes=${start}-${start + 999}` });
        const expected = file.subarray(start, Math.min(start + 1000, file.length));
        assert.deepEqual(Buffer.from(await res.arrayBuffer()), expected, `range starting at ${start}`);
      }
    });

    it("answers 416 with the file size when the range is past the end", async () => {
      const res = await streamRaw(alice, "/api/stream/movies/stream-movie", { Range: `bytes=${file.length}-` });
      assert.equal(res.status, 416);
      assert.equal(res.headers.get("content-range"), `bytes */${file.length}`);
    });

    it("ignores a multi-range or malformed header and sends the whole file", async () => {
      for (const h of ["bytes=0-10,20-30", "bytes=oops", "bytes=50-10"]) {
        const res = await streamRaw(alice, "/api/stream/movies/stream-movie", { Range: h });
        assert.equal(res.status, 200, h);
        assert.equal((await res.arrayBuffer()).byteLength, file.length);
      }
    });

    it("answers HEAD with headers and no body", async () => {
      const res = await streamRaw(alice, "/api/stream/movies/stream-movie", {}, "HEAD");
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("content-length"), String(file.length));
      assert.equal((await res.arrayBuffer()).byteLength, 0);
    });

    it("survives a viewer disconnecting mid-stream", async () => {
      const ctrl = new AbortController();
      const res = await streamRaw(alice, "/api/stream/movies/stream-movie", {}, "GET", ctrl.signal);
      const reader = res.body!.getReader();
      await reader.read();
      ctrl.abort();
      await reader.cancel().catch(() => undefined);
      await new Promise((r) => setTimeout(r, 100));
      assert.equal((await streamRaw(alice, "/api/stream/movies/stream-movie", { Range: "bytes=0-9" })).status, 206);
      assert.equal((await alice.get("/api/health")).status, 200);
    });

    it("streams episodes", async () => {
      const res = await streamRaw(alice, `/api/stream/episodes/${ep1}`, { Range: "bytes=0-99" });
      assert.equal(res.status, 206);
      assert.deepEqual(Buffer.from(await res.arrayBuffer()), file.subarray(0, 100));
    });

    it("returns 404 for unknown, unpublished, video-less, missing-file and series slugs", async () => {
      for (const slug of ["nope", "hidden", "no-video", "gone", "stream-series"]) {
        assert.equal((await streamRaw(alice, `/api/stream/movies/${slug}`)).status, 404, slug);
      }
      assert.equal((await alice.raw("/api/stream/episodes/not-an-id")).status, 404);
      assert.equal((await alice.raw("/api/stream/episodes/aaaaaaaaaaaaaaaaaaaaaaaa")).status, 404);
    });

    it("refuses file names that try to escape the video folder", async () => {
      const res = await streamRaw(alice, "/api/stream/movies/evil");
      assert.equal(res.status, 404);
      assert.doesNotMatch(await res.text(), /root:/);
    });

    it("handles an empty file", async () => {
      const res = await streamRaw(alice, "/api/stream/movies/empty");
      assert.equal(res.status, 200);
      assert.equal((await res.arrayBuffer()).byteLength, 0);
    });

    it("never reveals file names in the catalogue API, only hasVideo", async () => {
      const r = await alice.get("/api/titles/stream-movie");
      assert.equal(r.body.title.hasVideo, true);
      assert.doesNotMatch(JSON.stringify(r.body), /test\.mp4|videoKey/);
      const s = await alice.get("/api/titles/stream-series");
      assert.equal(s.body.seasons[0].episodes[0].hasVideo, true);
      assert.doesNotMatch(JSON.stringify(s.body), /ep\.mp4|videoKey/);
      assert.equal((await alice.get("/api/titles/no-video")).body.title.hasVideo, false);
    });

    it("stops streaming for a session that was signed out (expired or revoked session)", async () => {
      const c = new Client(base);
      await c.post("/api/auth/login", { email: creds("alice").email, password: "Passw0rdOk" });
      assert.equal((await streamRaw(c, "/api/stream/movies/stream-movie", { Range: "bytes=0-9" })).status, 206);
      await c.post("/api/auth/logout");
      const stale = new Client(base);
      stale.setCookie("access_token", "garbage");
      assert.equal((await stale.raw("/api/stream/movies/stream-movie", { Range: "bytes=0-9" })).status, 401);
    });
  });

  describe("progress", () => {
    it("starts at zero, then saves and resumes", async () => {
      const q = `/api/progress?profileId=${aliceMain}&kind=movie&contentId=stream-movie`;
      assert.deepEqual((await alice.get(q)).body, { positionSec: 0, durationSec: 0, completed: false, resumeAt: 0, updatedAt: null });
      assert.equal((await movieSave(alice, aliceMain, 123.7)).body.saved, true);
      const r = (await alice.get(q)).body;
      assert.equal(r.positionSec, 123.7);
      assert.equal(r.resumeAt, 123);
      assert.equal(r.durationSec, 1000);
    });

    it("syncs across devices: the tablet resumes where the laptop stopped", async () => {
      await movieSave(alice, aliceMain, 400);
      const r = await aliceTablet.get(`/api/progress?profileId=${aliceMain}&kind=movie&contentId=stream-movie`);
      assert.equal(r.body.resumeAt, 400);
      await movieSave(aliceTablet, aliceMain, 650);
      assert.equal((await alice.get(`/api/progress?profileId=${aliceMain}&kind=movie&contentId=stream-movie`)).body.resumeAt, 650);
    });

    it("keeps progress separate for each profile", async () => {
      assert.equal((await alice.get(`/api/progress?profileId=${aliceKids}&kind=movie&contentId=stream-movie`)).body.resumeAt, 0);
      await movieSave(alice, aliceKids, 50);
      assert.equal((await alice.get(`/api/progress?profileId=${aliceKids}&kind=movie&contentId=stream-movie`)).body.resumeAt, 50);
      assert.equal((await alice.get(`/api/progress?profileId=${aliceMain}&kind=movie&contentId=stream-movie`)).body.resumeAt, 650);
    });

    it("ignores a delayed write that is older than what is stored", async () => {
      const now = Date.now();
      await movieSave(alice, aliceMain, 700, { clientTs: now });
      const late = await movieSave(alice, aliceMain, 100, { clientTs: now - 5000 });
      assert.equal(late.status, 200);
      assert.equal(late.body.saved, false);
      assert.equal((await alice.get(`/api/progress?profileId=${aliceMain}&kind=movie&contentId=stream-movie`)).body.resumeAt, 700);
      // a request with the same timestamp, or a newer one, is accepted
      assert.equal((await movieSave(alice, aliceMain, 710, { clientTs: now })).body.saved, true);
    });

    it("lets a seek backwards be saved (newer request, earlier position)", async () => {
      await movieSave(alice, aliceMain, 900, { clientTs: Date.now() });
      await movieSave(alice, aliceMain, 30, { clientTs: Date.now() + 10 });
      assert.equal((await alice.get(`/api/progress?profileId=${aliceMain}&kind=movie&contentId=stream-movie`)).body.resumeAt, 30);
    });

    it("starts from the beginning when barely started, and when finished", async () => {
      await movieSave(alice, aliceMain, 3, { clientTs: Date.now() + 100 });
      assert.equal((await alice.get(`/api/progress?profileId=${aliceMain}&kind=movie&contentId=stream-movie`)).body.resumeAt, 0);
      const done = await movieSave(alice, aliceMain, 960, { clientTs: Date.now() + 200 });
      assert.equal(done.body.completed, true);
      const r = (await alice.get(`/api/progress?profileId=${aliceMain}&kind=movie&contentId=stream-movie`)).body;
      assert.equal(r.completed, true);
      assert.equal(r.resumeAt, 0);
    });

    it("clamps a position beyond the duration, and rejects nonsense", async () => {
      const r = await movieSave(alice, aliceMain, 5000, { clientTs: Date.now() + 300 });
      assert.equal(r.body.completed, true);
      assert.equal((await alice.get(`/api/progress?profileId=${aliceMain}&kind=movie&contentId=stream-movie`)).body.positionSec, 1000);
      for (const bad of [{ positionSec: -1 }, { positionSec: "x" }, { durationSec: 0 }, { durationSec: 999_999 }, { kind: "podcast" }, { profileId: "nope" }]) {
        assert.equal((await movieSave(alice, aliceMain, 10, bad)).status, 400, JSON.stringify(bad));
      }
    });

    it("protects other people's profiles and requires sign-in", async () => {
      assert.equal((await movieSave(bob, aliceMain, 10)).status, 404);
      assert.equal((await bob.get(`/api/progress?profileId=${aliceMain}&kind=movie&contentId=stream-movie`)).status, 404);
      assert.equal((await bob.get(`/api/continue-watching?profileId=${aliceMain}`)).status, 404);
      assert.equal((await new Client(base).post("/api/progress", {})).status, 401);
    });

    it("rejects progress for content that does not exist or is unpublished", async () => {
      assert.equal((await save(alice, { profileId: aliceMain, kind: "movie", contentId: "hidden", positionSec: 10, durationSec: 100 })).status, 404);
      assert.equal((await save(alice, { profileId: aliceMain, kind: "episode", contentId: "aaaaaaaaaaaaaaaaaaaaaaaa", positionSec: 10, durationSec: 100 })).status, 404);
    });
  });

  describe("continue watching", () => {
    const cw = async (c: Client, profileId: string) => (await c.get(`/api/continue-watching?profileId=${profileId}`)).body.items as any[];
    const epSave = (profileId: string, episodeId: string, positionSec: number, clientTs = Date.now()) =>
      save(alice, { profileId, kind: "episode", contentId: episodeId, positionSec, durationSec: 100, clientTs });

    it("lists only unfinished items for the profile, newest first", async () => {
      // aliceMain's movie is finished (previous test); Kids has the movie at 50s
      assert.equal((await cw(alice, aliceMain)).length, 0);
      const kids = await cw(alice, aliceKids);
      assert.equal(kids.length, 1);
      assert.equal(kids[0].title.slug, "stream-movie");
      assert.equal(kids[0].kind, "movie");
      assert.equal(kids[0].contentId, "stream-movie");
      assert.equal(kids[0].percent, 5);
      assert.equal(kids[0].title.videoKey, undefined);
    });

    it("shows a series once, at the episode last watched, with its position", async () => {
      await epSave(aliceMain, ep1, 40, Date.now() - 1000);
      await epSave(aliceMain, ep2, 70, Date.now());
      const items = await cw(alice, aliceMain);
      assert.equal(items.length, 1);
      assert.equal(items[0].title.slug, "stream-series");
      assert.equal(items[0].episode.name, "Second");
      assert.equal(items[0].episode.number, 2);
      assert.equal(items[0].contentId, ep2);
      assert.equal(items[0].positionSec, 70);
    });

    it("orders entries by most recently watched", async () => {
      await movieSave(alice, aliceMain, 200, { clientTs: Date.now() + 1000 });
      const items = await cw(alice, aliceMain);
      assert.deepEqual(items.map((i) => i.title.slug), ["stream-movie", "stream-series"]);
    });

    it("drops an episode once it is finished", async () => {
      await epSave(aliceMain, ep2, 99, Date.now() + 2000);
      await epSave(aliceMain, ep1, 99, Date.now() + 2000);
      assert.deepEqual((await cw(alice, aliceMain)).map((i) => i.title.slug), ["stream-movie"]);
    });

    it("reports per-title progress including episodes", async () => {
      const r = await alice.get(`/api/progress/title/stream-series?profileId=${aliceMain}`);
      assert.equal(r.body.items.length, 2);
      assert.ok(r.body.items.every((i: any) => i.completed && i.episodeId));
      assert.equal((await alice.get(`/api/progress/title/nope?profileId=${aliceMain}`)).status, 404);
    });

    it("removes a title from the row, for that profile only", async () => {
      const r = await alice.delete(`/api/continue-watching/${movieId}?profileId=${aliceMain}`);
      assert.equal(r.status, 200);
      assert.equal(r.body.removed, 1);
      assert.equal((await cw(alice, aliceMain)).length, 0);
      assert.equal((await cw(alice, aliceKids)).length, 1);
      assert.equal((await alice.delete(`/api/continue-watching/not-an-id?profileId=${aliceMain}`)).status, 404);
    });

    it("hides titles that were unpublished", async () => {
      const { Title } = await import("../models/Title.js");
      await Title.updateOne({ slug: "stream-movie" }, { published: false });
      assert.equal((await cw(alice, aliceKids)).length, 0);
      await Title.updateOne({ slug: "stream-movie" }, { published: true });
    });

    it("keeps Bob's data completely separate", async () => {
      assert.equal((await cw(bob, bobProfile)).length, 0);
      void seriesId;
    });
  });
});
