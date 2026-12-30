import assert from "node:assert/strict";
import type { Server } from "node:http";
import { after, before, describe, it } from "node:test";

const testUri = process.env.TEST_MONGODB_URI;
const skip = !testUri
  ? "TEST_MONGODB_URI is not set"
  : !/_test(\?|$)/.test(testUri)
    ? "TEST_MONGODB_URI database name must end with _test"
    : false;

class Client {
  private jar = new Map<string, { value: string; path: string }>();

  constructor(private base: string) {}

  async request(method: string, p: string, body?: unknown) {
    const cookie = [...this.jar]
      .filter(([, c]) => p.startsWith(c.path))
      .map(([k, c]) => `${k}=${c.value}`)
      .join("; ");

    const res = await fetch(this.base + p, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    for (const sc of res.headers.getSetCookie()) {
      const [pair, ...attrs] = sc.split("; ");
      const i = pair.indexOf("=");
      const name = pair.slice(0, i);
      const value = pair.slice(i + 1);
      const cookiePath =
        attrs.find((a) => a.toLowerCase().startsWith("path="))?.slice(5) ?? "/";

      if (!value) this.jar.delete(name);
      else this.jar.set(name, { value, path: cookiePath });
    }

    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  }

  get = (p: string) => this.request("GET", p);
  post = (p: string, b?: unknown) => this.request("POST", p, b ?? {});
  delete = (p: string) => this.request("DELETE", p);
}

describe("Watchlist", { skip }, () => {
  let server: Server;
  let mongoose: typeof import("mongoose").default;
  let alice: Client;
  let bob: Client;

  let adultProfile = "";
  let kidsProfile = "";

  const ids: Record<string, string> = {};

  const list = (client: Client, profileId: string) =>
    client.get(`/api/watchlist?profileId=${profileId}`);

  const add = (client: Client, profileId: string, titleId: string) =>
    client.post("/api/watchlist", { profileId, titleId });

  const remove = (client: Client, profileId: string, titleId: string) =>
    client.delete(`/api/watchlist/${titleId}?profileId=${profileId}`);

  before(async () => {
    process.env.NODE_ENV = "test";
    process.env.MONGODB_URI = testUri!;

    mongoose = (await import("mongoose")).default;

    const { connectDB } = await import("../config/db.js");
    await connectDB();
    await mongoose.connection.dropDatabase();

    const app = (require("../app") as typeof import("../app.js")).default;

    await mongoose.syncIndexes();

    const { Title } = await import("../models/Title.js");

    for (const item of [
      { slug: "watchlist-safe", maturity: "U" },
      { slug: "watchlist-teen", maturity: "U/A 13+" },
      { slug: "watchlist-second", maturity: "U/A 7+" },
    ] as const) {
      const title = await Title.create({
        slug: item.slug,
        title: item.slug,
        type: "movie",
        year: 2024,
        maturity: item.maturity,
        synopsis: "Watchlist test title",
        genres: ["Drama"],
        published: true,
      });

      ids[item.slug] = String(title._id);
    }

    server = app.listen(0);

    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

    alice = new Client(base);
    bob = new Client(base);

    await alice.post("/api/auth/register", {
      name: "Alice Watchlist",
      email: "alice-watchlist@example.com",
      password: "Passw0rdOk",
    });

    await bob.post("/api/auth/register", {
      name: "Bob Watchlist",
      email: "bob-watchlist@example.com",
      password: "Passw0rdOk",
    });

    adultProfile = (await alice.get("/api/profiles")).body.profiles[0].id;

    kidsProfile = (
      await alice.post("/api/profiles", {
        name: "Kids Watchlist",
        isKids: true,
      })
    ).body.profile.id;
  });

  after(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }

    await mongoose?.disconnect();
  });

  it("adds a published title to My List", async () => {
    const result = await add(alice, adultProfile, ids["watchlist-safe"]);

    assert.equal(result.status, 200);
    assert.equal(result.body.added, true);

    const response = await list(alice, adultProfile);

    assert.equal(response.status, 200);
    assert.ok(
      response.body.items.some(
        (title: { slug: string }) => title.slug === "watchlist-safe",
      ),
    );
  });

  it("does not create duplicate entries", async () => {
    await add(alice, adultProfile, ids["watchlist-second"]);
    const duplicate = await add(alice, adultProfile, ids["watchlist-second"]);

    assert.equal(duplicate.status, 200);

    const response = await list(alice, adultProfile);
    const matches = response.body.items.filter(
      (title: { slug: string }) => title.slug === "watchlist-second",
    );

    assert.equal(matches.length, 1);
  });

  it("removes a title from My List", async () => {
    await add(alice, adultProfile, ids["watchlist-teen"]);

    const result = await remove(
      alice,
      adultProfile,
      ids["watchlist-teen"],
    );

    assert.equal(result.status, 200);
    assert.equal(result.body.removed, true);

    const response = await list(alice, adultProfile);

    assert.ok(
      !response.body.items.some(
        (title: { slug: string }) => title.slug === "watchlist-teen",
      ),
    );
  });

  it("returns false when removing a title that is not in My List", async () => {
    const result = await remove(
      alice,
      adultProfile,
      ids["watchlist-teen"],
    );

    assert.equal(result.status, 200);
    assert.equal(result.body.removed, false);
  });

  it("keeps watchlists separate between profiles", async () => {
    await add(alice, adultProfile, ids["watchlist-teen"]);

    const adultList = await list(alice, adultProfile);
    const kidsList = await list(alice, kidsProfile);

    assert.ok(
      adultList.body.items.some(
        (title: { slug: string }) => title.slug === "watchlist-teen",
      ),
    );

    assert.ok(
      !kidsList.body.items.some(
        (title: { slug: string }) => title.slug === "watchlist-teen",
      ),
    );
  });

  it("blocks age-inappropriate titles on Kids profiles", async () => {
    const safe = await add(alice, kidsProfile, ids["watchlist-safe"]);
    const restricted = await add(alice, kidsProfile, ids["watchlist-teen"]);

    assert.equal(safe.status, 200);
    assert.equal(restricted.status, 403);
  });

  it("prevents another account from accessing or modifying a profile", async () => {
    assert.equal((await list(bob, adultProfile)).status, 404);

    assert.equal(
      (await add(bob, adultProfile, ids["watchlist-safe"])).status,
      404,
    );

    assert.equal(
      (await remove(bob, adultProfile, ids["watchlist-safe"])).status,
      404,
    );
  });
});
