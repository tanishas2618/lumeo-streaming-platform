import assert from "node:assert/strict";
import type { Server } from "node:http";
import { after, before, describe, it } from "node:test";

/**
 * Integration tests. They run against a SEPARATE database (TEST_MONGODB_URI) and
 * wipe it first, so the URI's database name must end with "_test".
 */
const testUri = process.env.TEST_MONGODB_URI;
const skip = !testUri ? "TEST_MONGODB_URI is not set" : !/_test(\?|$)/.test(testUri) ? "TEST_MONGODB_URI database name must end with _test" : false;

type Res = { status: number; body: any; cookies: string[] };

class Client {
  private jar = new Map<string, { value: string; path: string }>();
  constructor(private base: string) {}

  cookie(name: string) {
    return this.jar.get(name)?.value;
  }
  setCookie(name: string, value: string, path = "/") {
    this.jar.set(name, { value, path });
  }

  async request(method: string, path: string, body?: unknown): Promise<Res> {
    const cookie = [...this.jar.entries()]
      .filter(([, c]) => path.startsWith(c.path))
      .map(([k, c]) => `${k}=${c.value}`)
      .join("; ");
    const res = await fetch(this.base + path, {
      method,
      headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookies = res.headers.getSetCookie();
    for (const sc of setCookies) {
      const [pair, ...attrs] = sc.split("; ");
      const [name, value] = [pair.slice(0, pair.indexOf("=")), pair.slice(pair.indexOf("=") + 1)];
      const pathAttr = attrs.find((a) => a.toLowerCase().startsWith("path="))?.slice(5) ?? "/";
      if (value === "" || /expires=thu, 01 jan 1970/i.test(sc)) this.jar.delete(name);
      else this.jar.set(name, { value, path: pathAttr });
    }
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null, cookies: setCookies };
  }
  get = (p: string) => this.request("GET", p);
  post = (p: string, b?: unknown) => this.request("POST", p, b ?? {});
  patch = (p: string, b: unknown) => this.request("PATCH", p, b);
  delete = (p: string) => this.request("DELETE", p);
}

describe("Lumeo API", { skip }, () => {
  let server: Server;
  let base: string;
  let mongoose: typeof import("mongoose").default;
  const user = { name: "Test User", email: "Test.User@Example.com", password: "Passw0rdOk" };

  before(async () => {
    process.env.NODE_ENV = "test";
    process.env.MONGODB_URI = testUri!;
    mongoose = (await import("mongoose")).default;
    const { connectDB } = await import("../config/db.js");
    await connectDB();
    await mongoose.connection.dropDatabase();
    await mongoose.syncIndexes();
    const { seedCatalog } = await import("../scripts/seed.js");
    await seedCatalog();
    const app = (require("../app") as typeof import("../app.js")).default;
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });

  after(async () => {
    server?.close();
    await mongoose?.disconnect();
  });

  describe("health", () => {
    it("reports a connected database", async () => {
      const r = await new Client(base).get("/api/health");
      assert.equal(r.status, 200);
      assert.equal(r.body.database, "connected");
    });
  });

  describe("registration and login", () => {
    const c = new Client("");
    let client: Client;
    before(() => {
      client = new Client(base);
      void c;
    });

    it("rejects invalid input with field messages", async () => {
      const r = await client.post("/api/auth/register", { name: "A", email: "nope", password: "short" });
      assert.equal(r.status, 400);
      assert.ok(r.body.details.name && r.body.details.email && r.body.details.password);
    });

    it("registers, sets httpOnly cookies and never returns the password hash", async () => {
      const r = await client.post("/api/auth/register", user);
      assert.equal(r.status, 201);
      assert.equal(r.body.user.email, "test.user@example.com");
      assert.equal(r.body.user.role, "user");
      assert.equal(r.body.user.passwordHash, undefined);
      assert.ok(r.cookies.length === 2 && r.cookies.every((x) => /HttpOnly/i.test(x)));
      assert.ok(r.cookies.find((x) => x.startsWith("refresh_token="))!.includes("Path=/api/auth"));
    });

    it("stores the password hashed and the refresh token hashed", async () => {
      const raw = await mongoose.connection.db!.collection("users").findOne({ email: "test.user@example.com" });
      assert.ok(raw!.passwordHash.startsWith("$2"));
      assert.notEqual(raw!.passwordHash, user.password);
      const session = await mongoose.connection.db!.collection("sessions").findOne({});
      assert.notEqual(session!.refreshTokenHash, client.cookie("refresh_token"));
    });

    it("creates a default profile", async () => {
      const r = await client.get("/api/profiles");
      assert.equal(r.status, 200);
      assert.equal(r.body.profiles.length, 1);
      assert.equal(r.body.profiles[0].name, "Test");
    });

    it("rejects a duplicate email, case-insensitively", async () => {
      const r = await new Client(base).post("/api/auth/register", { ...user, email: "TEST.USER@EXAMPLE.COM" });
      assert.equal(r.status, 409);
    });

    it("returns the current user, and 401 without a cookie", async () => {
      assert.equal((await client.get("/api/auth/me")).body.user.name, "Test User");
      assert.equal((await new Client(base).get("/api/auth/me")).status, 401);
    });

    it("gives the same error for wrong password and unknown email", async () => {
      const wrong = await new Client(base).post("/api/auth/login", { email: user.email, password: "WrongPass1" });
      const unknown = await new Client(base).post("/api/auth/login", { email: "ghost@example.com", password: "WrongPass1" });
      assert.equal(wrong.status, 401);
      assert.equal(unknown.status, 401);
      assert.equal(wrong.body.message, unknown.body.message);
    });

    it("logs in with correct credentials", async () => {
      const r = await new Client(base).post("/api/auth/login", { email: user.email, password: user.password });
      assert.equal(r.status, 200);
      assert.equal(r.body.user.name, "Test User");
    });

    it("rejects a tampered access token", async () => {
      const bad = new Client(base);
      bad.setCookie("access_token", client.cookie("access_token")! + "x");
      assert.equal((await bad.get("/api/auth/me")).status, 401);
    });
  });

  describe("sessions", () => {
    it("rotates refresh tokens and revokes the session if an old one is replayed", async () => {
      const c = new Client(base);
      await c.post("/api/auth/login", { email: user.email, password: user.password });
      const oldRefresh = c.cookie("refresh_token")!;

      const r = await c.post("/api/auth/refresh");
      assert.equal(r.status, 200);
      assert.notEqual(c.cookie("refresh_token"), oldRefresh);
      assert.equal((await c.get("/api/auth/me")).status, 200);

      const thief = new Client(base);
      thief.setCookie("refresh_token", oldRefresh, "/api/auth");
      assert.equal((await thief.post("/api/auth/refresh")).status, 401);
      // the legitimate session is now revoked too
      assert.equal((await c.get("/api/auth/me")).status, 401);
    });

    it("logout ends the session immediately, even for a still-valid access token", async () => {
      const c = new Client(base);
      await c.post("/api/auth/login", { email: user.email, password: user.password });
      const access = c.cookie("access_token")!;
      assert.equal((await c.post("/api/auth/logout")).status, 204);

      const replay = new Client(base);
      replay.setCookie("access_token", access);
      assert.equal((await replay.get("/api/auth/me")).status, 401);
    });

    it("refresh without a cookie is 401", async () => {
      assert.equal((await new Client(base).post("/api/auth/refresh")).status, 401);
    });
  });

  describe("profiles", () => {
    let c: Client;
    before(async () => {
      c = new Client(base);
      await c.post("/api/auth/login", { email: user.email, password: user.password });
    });

    it("requires authentication", async () => {
      assert.equal((await new Client(base).get("/api/profiles")).status, 401);
    });

    it("creates, updates and deletes a profile", async () => {
      const created = await c.post("/api/profiles", { name: "Kids", isKids: true });
      assert.equal(created.status, 201);
      assert.equal(created.body.profile.isKids, true);
      const id = created.body.profile.id;

      const updated = await c.patch(`/api/profiles/${id}`, { name: "Little ones" });
      assert.equal(updated.body.profile.name, "Little ones");
      assert.equal(updated.body.profile.isKids, true, "renaming must not reset isKids");
      assert.equal((await c.patch(`/api/profiles/${id}`, {})).status, 400);

      assert.equal((await c.delete(`/api/profiles/${id}`)).status, 204);
      assert.equal((await c.get("/api/profiles")).body.profiles.length, 1);
    });

    it("enforces a maximum of 5 profiles", async () => {
      for (let i = 0; i < 4; i++) assert.equal((await c.post("/api/profiles", { name: `P${i}` })).status, 201);
      assert.equal((await c.post("/api/profiles", { name: "Too many" })).status, 409);
    });

    it("never lets a user touch someone else's profile", async () => {
      const other = new Client(base);
      await other.post("/api/auth/register", { name: "Other Person", email: "other@example.com", password: "Passw0rdOk" });
      const mine = (await c.get("/api/profiles")).body.profiles[0].id;
      assert.equal((await other.patch(`/api/profiles/${mine}`, { name: "Hacked" })).status, 404);
      assert.equal((await other.delete(`/api/profiles/${mine}`)).status, 404);
    });

    it("keeps at least one profile", async () => {
      const solo = new Client(base);
      await solo.post("/api/auth/register", { name: "Solo", email: "solo@example.com", password: "Passw0rdOk" });
      const only = (await solo.get("/api/profiles")).body.profiles[0].id;
      assert.equal((await solo.delete(`/api/profiles/${only}`)).status, 409);
    });

    it("returns 404 for a malformed id", async () => {
      assert.equal((await c.delete("/api/profiles/not-an-id")).status, 404);
    });
  });

  describe("catalogue", () => {
    const c = () => new Client(base);

    it("lists titles with pagination metadata", async () => {
      const r = await c().get("/api/titles?limit=5&page=2");
      assert.equal(r.status, 200);
      assert.equal(r.body.items.length, 5);
      assert.equal(r.body.total, 12);
      assert.equal(r.body.totalPages, 3);
      assert.ok(r.body.items[0].slug && r.body.items[0].id && r.body.items[0]._id === undefined);
    });

    it("returns the last partial page without duplicates across pages", async () => {
      const seen = new Set<string>();
      for (const p of [1, 2, 3]) for (const t of (await c().get(`/api/titles?limit=5&page=${p}`)).body.items) seen.add(t.slug);
      assert.equal(seen.size, 12);
    });

    it("filters by type and genre", async () => {
      const series = await c().get("/api/titles?type=series");
      assert.equal(series.body.total, 3);
      assert.ok(series.body.items.every((t: any) => t.type === "series"));
      const action = await c().get("/api/titles?genre=Action");
      assert.ok(action.body.items.length >= 2 && action.body.items.every((t: any) => t.genres.includes("Action")));
    });

    it("searches title and cast, case-insensitively, and escapes regex characters", async () => {
      assert.equal((await c().get("/api/titles?q=lighthouse")).body.items[0].slug, "the-last-lighthouse");
      assert.ok((await c().get("/api/titles?q=MIRA")).body.items.length >= 1);
      const weird = await c().get("/api/titles?q=" + encodeURIComponent(".*"));
      assert.equal(weird.status, 200);
      assert.equal(weird.body.total, 0);
    });

    it("validates query parameters", async () => {
      assert.equal((await c().get("/api/titles?limit=500")).status, 400);
      assert.equal((await c().get("/api/titles?type=podcast")).status, 400);
    });

    it("returns featured title and genre list", async () => {
      assert.equal((await c().get("/api/titles/featured")).body.title.slug, "the-last-lighthouse");
      const g = (await c().get("/api/titles/genres")).body.genres;
      assert.ok(g.includes("Drama") && g.includes("Thriller"));
    });

    it("returns a series with seasons and ordered episodes", async () => {
      const r = await c().get("/api/titles/hollow-ridge");
      assert.equal(r.status, 200);
      assert.equal(r.body.seasons.length, 2);
      assert.deepEqual(r.body.seasons[0].episodes.map((e: any) => e.number), [1, 2, 3]);
      assert.equal(r.body.seasons[1].episodes.length, 2);
    });

    it("returns a movie without seasons, and 404 for an unknown slug", async () => {
      assert.equal((await c().get("/api/titles/paper-moons")).body.seasons, undefined);
      assert.equal((await c().get("/api/titles/does-not-exist")).status, 404);
    });

    it("hides unpublished titles everywhere", async () => {
      const { Title } = await import("../models/Title.js");
      await Title.create({ slug: "secret", type: "movie", title: "Secret", year: 2025, maturity: "U", synopsis: "Hidden", published: false });
      assert.equal((await c().get("/api/titles/secret")).status, 404);
      assert.equal((await c().get("/api/titles?q=secret")).body.total, 0);
      assert.equal((await c().get("/api/titles")).body.total, 12);
    });

    it("seeding twice does not create duplicates", async () => {
      const { seedCatalog } = await import("../scripts/seed.js");
      await seedCatalog();
      assert.equal((await c().get("/api/titles")).body.total, 12);
    });
  });

  describe("errors", () => {
    it("returns JSON 404 for unknown routes and 400 for malformed JSON", async () => {
      assert.equal((await new Client(base).get("/api/nope")).status, 404);
      const res = await fetch(base + "/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{bad" });
      assert.equal(res.status, 400);
    });
  });
});
