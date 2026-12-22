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
    assert.equal((await user.get("/api/admin/stats")).status, 403);
    assert.equal((await user.post("/api/admin/titles", body)).status, 403);
    assert.equal((await new Client(`http://127.0.0.1:${(server.address() as { port: number }).port}`).get("/api/admin/stats")).status, 401);
  });
  it("returns dashboard statistics", async () => {
    const r = await admin.get("/api/admin/stats");
    assert.equal(r.status, 200);
    assert.equal(r.body.totals.users, 2);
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
    assert.equal((await admin.post(`/api/admin/seasons/${season.id}/episodes`, ep)).status, 409);
    assert.equal((await admin.post(`/api/admin/seasons/${season.id}/episodes`, { ...ep, number: 2, introStart: 20, introEnd: 10 })).status, 400);
    await admin.request("PATCH", `/api/admin/users/${bobId}/role`, { role: "user" }); // Bob was promoted in an earlier test
    assert.equal((await user.post(`/api/admin/seasons/${season.id}/episodes`, { ...ep, number: 3 })).status, 403);
    const listed = (await admin.get(`/api/admin/titles/${t.id}/seasons`)).body.seasons[0];
    assert.equal(listed.episodes[0].name, "Pilot");
    assert.equal((await admin.request("DELETE", `/api/admin/seasons/${season.id}`)).status, 204);
    assert.equal((await admin.get(`/api/admin/titles/${t.id}/seasons`)).body.seasons.length, 0);
  });
  it("refuses movies with seasons and uploads without a file", async () => {
    const m = (await admin.post("/api/admin/titles", { ...body, slug: "film-2" })).body.title;
    assert.equal((await admin.post(`/api/admin/titles/${m.id}/seasons`, { number: 1 })).status, 400);
    const res = await fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}/api/admin/titles/${m.id}/poster`, { method: "POST" });
    assert.equal(res.status, 401);
  });
});
