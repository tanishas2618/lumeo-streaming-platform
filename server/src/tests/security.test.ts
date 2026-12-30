import assert from "node:assert/strict";
import type { Server } from "node:http";
import { after, before, describe, it } from "node:test";

const testUri = process.env.TEST_MONGODB_URI;
const skip = !testUri ? "TEST_MONGODB_URI is not set" : !/_test(\?|$)/.test(testUri) ? "TEST_MONGODB_URI database name must end with _test" : false;

const CHROME_WIN = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const SAFARI_IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const FIREFOX_LINUX = "Mozilla/5.0 (X11; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0";

type Res = { status: number; body: any };

class Client {
  private jar = new Map<string, { value: string; path: string }>();
  constructor(private base: string, private ua: string) {}
  cookie = (n: string) => this.jar.get(n)?.value;
  setCookie = (n: string, value: string, path = "/") => void this.jar.set(n, { value, path });
  async request(method: string, path: string, body?: unknown): Promise<Res> {
    const cookie = [...this.jar].filter(([, c]) => path.startsWith(c.path)).map(([k, c]) => `${k}=${c.value}`).join("; ");
    const res = await fetch(this.base + path, {
      method,
      headers: { "Content-Type": "application/json", "User-Agent": this.ua, ...(cookie ? { Cookie: cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const sc of res.headers.getSetCookie()) {
      const [pair, ...attrs] = sc.split("; ");
      const i = pair.indexOf("=");
      const name = pair.slice(0, i), value = pair.slice(i + 1);
      const path2 = attrs.find((a) => a.toLowerCase().startsWith("path="))?.slice(5) ?? "/";
      if (!value) this.jar.delete(name);
      else this.jar.set(name, { value, path: path2 });
    }
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  }
  get = (p: string) => this.request("GET", p);
  post = (p: string, b?: unknown) => this.request("POST", p, b ?? {});
  delete = (p: string) => this.request("DELETE", p);
}

describe("device parsing", () => {
  it("recognises common browsers and systems", async () => {
    const { parseDevice } = await import("../utils/device.js");
    assert.equal(parseDevice(CHROME_WIN).label, "Chrome on Windows");
    assert.equal(parseDevice(SAFARI_IPHONE).label, "Safari on iOS");
    assert.equal(parseDevice(FIREFOX_LINUX).label, "Firefox on Linux");
    assert.equal(parseDevice("Mozilla/5.0 (Windows NT 10.0) Chrome/120 Safari/537 Edg/120").label, "Edge on Windows");
    assert.equal(parseDevice(undefined).label, "Unknown browser on Unknown system");
  });
});

describe("Account security", { skip }, () => {
  let server: Server;
  let base: string;
  let mongoose: typeof import("mongoose").default;
  let outbox: Array<{ to: string; subject: string; text: string }>;
  const creds = { name: "Sec User", email: "sec@example.com", password: "Passw0rdOk" };
  const mk = (ua = CHROME_WIN) => new Client(base, ua);
  const login = async (c: Client, password = creds.password) => c.post("/api/auth/login", { email: creds.email, password });

  before(async () => {
    process.env.NODE_ENV = "test";
    process.env.MONGODB_URI = testUri!;
    mongoose = (await import("mongoose")).default;
    const { connectDB } = await import("../config/db.js");
    await connectDB();
    await mongoose.connection.dropDatabase();
    await mongoose.syncIndexes();
    outbox = (await import("../services/mailer.js")).outbox;
    const app = (require("../app") as typeof import("../app.js")).default;
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });
  after(async () => {
    server?.close();
    await mongoose?.disconnect();
  });

  const mailsTo = (email: string, subject?: RegExp) => outbox.filter((m) => m.to === email && (!subject || subject.test(m.subject)));

  const extractToken = (mail: { text: string }) => {
    const match = mail.text.match(/[?&]token=([^\s]+)/);
    assert.ok(match, "Expected an email containing a token link");
    return decodeURIComponent(match[1]);
  };


  describe("emails and suspicious sign-in detection", () => {
    it("sends a welcome email on registration and does not flag the first sign-in", async () => {
      const r = await mk().post("/api/auth/register", creds);
      assert.equal(r.status, 201);
      assert.equal(mailsTo(creds.email, /welcome/i).length, 1);
      assert.equal(mailsTo(creds.email, /new sign-in/i).length, 0);
    });

    it("does not flag a sign-in from a device that was used before", async () => {
      await login(mk(CHROME_WIN));
      assert.equal(mailsTo(creds.email, /new sign-in/i).length, 0);
    });

    it("flags and emails a sign-in from a new device, once", async () => {
      const phone = mk(SAFARI_IPHONE);
      assert.equal((await login(phone)).status, 200);
      const mails = mailsTo(creds.email, /new sign-in/i);
      assert.equal(mails.length, 1);
      assert.match(mails[0].text, /Safari on iOS/);
      assert.match(mails[0].text, /device we have not seen before/);
      // the same phone again is now a known device
      await login(mk(SAFARI_IPHONE));
      assert.equal(mailsTo(creds.email, /new sign-in/i).length, 1);
    });

    it("flags a sign-in that follows 5 failed attempts", async () => {
      const c = mk(CHROME_WIN);
      for (let i = 0; i < 5; i++) assert.equal((await login(c, "WrongPass1")).status, 401);
      assert.equal((await login(c)).status, 200);
      const mails = mailsTo(creds.email, /new sign-in/i);
      assert.equal(mails.length, 2);
      assert.match(mails[1].text, /several failed attempts/);
    });

    it("records every attempt, with the flag, in login history", async () => {
      const events = await mongoose.connection.db!.collection("loginevents").find({ email: creds.email }).toArray();
      assert.ok(events.filter((e) => !e.success).length >= 5);
      assert.ok(events.some((e) => e.suspicious && e.reason === "new_device"));
      assert.ok(events.some((e) => e.suspicious && e.reason === "after_failed_attempts"));
    });

    it("never puts tokens or passwords in an email", () => {
      for (const m of outbox) assert.doesNotMatch(m.text, /Passw0rd|access_token|refresh_token|eyJ/);
    });
  });

  describe("device and session management", () => {
    it("lists active sessions with readable devices and marks the current one", async () => {
      const laptop = mk(CHROME_WIN);
      const phone = mk(SAFARI_IPHONE);
      await login(laptop);
      await login(phone);
      const r = await laptop.get("/api/sessions");
      assert.equal(r.status, 200);
      assert.equal(r.body.sessions.filter((s: any) => s.current).length, 1);
      assert.ok(r.body.sessions.some((s: any) => s.device === "Safari on iOS"));
      const serialized = JSON.stringify(r.body);
      assert.doesNotMatch(serialized, /refreshTokenHash|userAgent|Mozilla/);
    });

    it("requires authentication", async () => {
      assert.equal((await mk().get("/api/sessions")).status, 401);
    });

    it("terminates one other device without affecting this one", async () => {
      const laptop = mk(CHROME_WIN);
      const tablet = mk(FIREFOX_LINUX);
      await login(laptop);
      await login(tablet);
      const sessions = (await laptop.get("/api/sessions")).body.sessions;
      const tabletId = sessions.find((s: any) => s.device === "Firefox on Linux" && !s.current).id;
      assert.equal((await laptop.delete(`/api/sessions/${tabletId}`)).status, 204);
      assert.equal((await tablet.get("/api/auth/me")).status, 401);
      assert.equal((await laptop.get("/api/auth/me")).status, 200);
    });

    it("signs out everywhere else but keeps the current device", async () => {
      const laptop = mk(CHROME_WIN);
      const phone = mk(SAFARI_IPHONE);
      await login(laptop);
      await login(phone);
      const r = await laptop.post("/api/sessions/revoke-others");
      assert.equal(r.status, 200);
      assert.ok(r.body.revoked >= 1);
      assert.equal((await phone.get("/api/auth/me")).status, 401);
      assert.equal((await laptop.get("/api/auth/me")).status, 200);
      assert.equal((await laptop.get("/api/sessions")).body.sessions.length, 1);
    });

    it("signs out of ALL devices, including this one, and sends an email", async () => {
      const laptop = mk(CHROME_WIN);
      const phone = mk(SAFARI_IPHONE);
      await login(laptop);
      await login(phone);
      const before = mailsTo(creds.email, /signed out of all/i).length;
      assert.equal((await laptop.post("/api/sessions/revoke-all")).status, 200);
      assert.equal((await laptop.get("/api/auth/me")).status, 401);
      assert.equal((await phone.get("/api/auth/me")).status, 401);
      assert.equal(mailsTo(creds.email, /signed out of all/i).length, before + 1);
    });

    it("cannot terminate someone else's session, and rejects malformed ids", async () => {
      const other = mk();
      await other.post("/api/auth/register", { name: "Other Person", email: "other2@example.com", password: "Passw0rdOk" });
      const otherId = (await other.get("/api/sessions")).body.sessions[0].id;
      const me = mk();
      await login(me);
      assert.equal((await me.delete(`/api/sessions/${otherId}`)).status, 404);
      assert.equal((await other.get("/api/auth/me")).status, 200);
      assert.equal((await me.delete("/api/sessions/not-an-id")).status, 404);
    });

    it("a terminated device cannot get back in through its refresh token", async () => {
      const laptop = mk(CHROME_WIN);
      const phone = mk(SAFARI_IPHONE);
      await login(laptop);
      await login(phone);
      const id = (await laptop.get("/api/sessions")).body.sessions.find((s: any) => !s.current && s.device === "Safari on iOS").id;
      await laptop.delete(`/api/sessions/${id}`);
      assert.equal((await phone.post("/api/auth/refresh")).status, 401);
    });
  });

  describe("change password", () => {
    const newPassword = "BrandNew123";
    it("requires authentication and a correct current password", async () => {
      assert.equal((await mk().post("/api/auth/change-password", { currentPassword: creds.password, newPassword })).status, 401);
      const c = mk();
      await login(c);
      const bad = await c.post("/api/auth/change-password", { currentPassword: "WrongPass1", newPassword });
      assert.equal(bad.status, 400);
      assert.ok(bad.body.details.currentPassword);
    });

    it("validates the new password and rejects reusing the same one", async () => {
      const c = mk();
      await login(c);
      assert.ok((await c.post("/api/auth/change-password", { currentPassword: creds.password, newPassword: "short" })).body.details.newPassword);
      assert.ok((await c.post("/api/auth/change-password", { currentPassword: creds.password, newPassword: creds.password })).body.details.newPassword);
    });

    it("changes the password, keeps this device, signs out others, and sends an email", async () => {
      const laptop = mk(CHROME_WIN);
      const phone = mk(SAFARI_IPHONE);
      await login(laptop);
      await login(phone);
      assert.equal((await laptop.post("/api/auth/change-password", { currentPassword: creds.password, newPassword })).status, 204);
      assert.equal((await laptop.get("/api/auth/me")).status, 200);
      assert.equal((await phone.get("/api/auth/me")).status, 401);
      assert.equal(mailsTo(creds.email, /password was changed/i).length, 1);
      assert.equal((await login(mk(), creds.password)).status, 401);
      assert.equal((await login(mk(), newPassword)).status, 200);
    });
  });

  describe("password reset", () => {
    const email = "reset-security@example.com";
    const password = "Original123";
    const replacement = "Replacement456";

    it("sends a reset link without revealing whether an account exists", async () => {
      await mk().post("/api/auth/register", { name: "Reset User", email, password });

      const known = await mk().post("/api/auth/forgot-password", { email });
      const unknown = await mk().post("/api/auth/forgot-password", {
        email: "unknown-security@example.com",
      });

      assert.equal(known.status, 200);
      assert.equal(unknown.status, 200);
      assert.deepEqual(known.body, unknown.body);
      assert.equal(mailsTo(email, /reset your lumeo password/i).length, 1);
    });

    it("stores only a token hash, resets once and revokes all sessions", async () => {
      const laptop = mk();
      await laptop.post("/api/auth/register", { name: "Reset User", email, password });

      const phone = mk(SAFARI_IPHONE);
      assert.equal((await phone.post("/api/auth/login", { email, password })).status, 200);

      await mk().post("/api/auth/forgot-password", { email });
      const mail = mailsTo(email, /reset your lumeo password/i).at(-1)!;
      const token = extractToken(mail);

      const stored = await mongoose.connection.db!.collection("users").findOne({ email });
      assert.ok(stored?.passwordResetTokenHash);
      assert.notEqual(stored.passwordResetTokenHash, token);

      const resetResult = await mk().post("/api/auth/reset-password", { token, newPassword: replacement });
      assert.equal(resetResult.status, 200);

      assert.equal((await laptop.get("/api/auth/me")).status, 401);
      assert.equal((await phone.get("/api/auth/me")).status, 401);

      assert.equal((await mk().post("/api/auth/reset-password", {
        token, newPassword: "AnotherPassword789",
      })).status, 400);

      assert.equal((await mk().post("/api/auth/login", {
        email, password: replacement,
      })).status, 200);
    });

    it("rejects an expired reset token", async () => {
      const email = "expired-reset@example.com";
      await mk().post("/api/auth/register", {
        name: "Expired Reset", email, password,
      });
      await mk().post("/api/auth/forgot-password", { email });

      const token = extractToken(mailsTo(email, /reset your lumeo password/i).at(-1)!);
      await mongoose.connection.db!.collection("users").updateOne(
        { email },
        { $set: { passwordResetExpiresAt: new Date(Date.now() - 1000) } },
      );

      assert.equal((await mk().post("/api/auth/reset-password", {
        token, newPassword: replacement,
      })).status, 400);
    });
  });

  describe("email verification", () => {
    it("verifies an email and rejects token reuse", async () => {
      const email = "verify-security@example.com";
      await mk().post("/api/auth/register", {
        name: "Verify User", email, password: "VerifyPass123",
      });

      const token = extractToken(mailsTo(email, /verify your lumeo email/i)[0]);
      const stored = await mongoose.connection.db!.collection("users").findOne({ email });
      assert.equal(stored?.emailVerified, false);
      assert.ok(stored?.emailVerificationTokenHash);
      assert.notEqual(stored.emailVerificationTokenHash, token);

      const verifyResult = await mk().post("/api/auth/verify-email", { token });
      assert.equal(verifyResult.status, 200);
      const verified = await mongoose.connection.db!.collection("users").findOne({ email });
      assert.equal(verified?.emailVerified, true);
      assert.equal((await mk().post("/api/auth/verify-email", { token })).status, 400);
    });

    it("rejects an expired verification token", async () => {
      const email = "expired-verify@example.com";
      await mk().post("/api/auth/register", {
        name: "Expired Verify", email, password: "VerifyPass123",
      });

      const token = extractToken(mailsTo(email, /verify your lumeo email/i)[0]);
      await mongoose.connection.db!.collection("users").updateOne(
        { email },
        { $set: { emailVerificationExpiresAt: new Date(Date.now() - 1000) } },
      );

      assert.equal((await mk().post("/api/auth/verify-email", { token })).status, 400);
    });

    it("resends verification, invalidates the old link and ignores verified accounts", async () => {
      const email = "resend-verify@example.com";
      await mk().post("/api/auth/register", {
        name: "Resend Verify", email, password: "VerifyPass123",
      });

      const oldToken = extractToken(mailsTo(email, /verify your lumeo email/i)[0]);
      assert.equal((await mk().post("/api/auth/resend-verification", { email })).status, 200);

      const mails = mailsTo(email, /verify your lumeo email/i);
      assert.equal(mails.length, 2);
      const newToken = extractToken(mails[1]);
      assert.notEqual(oldToken, newToken);

      assert.equal((await mk().post("/api/auth/verify-email", { token: oldToken })).status, 400);
      assert.equal((await mk().post("/api/auth/verify-email", { token: newToken })).status, 200);

      await mk().post("/api/auth/resend-verification", { email });
      assert.equal(mailsTo(email, /verify your lumeo email/i).length, 2);
    });
  });

});
