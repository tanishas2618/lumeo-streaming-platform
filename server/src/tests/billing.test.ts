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

describe("Billing", { skip }, () => {
  let server: Server;
  let mongoose: typeof import("mongoose").default;
  let alice: Client;
  let bob: Client;
  let svc: typeof import("../services/billing.service.js");
  let env: typeof import("../config/env.js").env;
  let n = 0;
  const sig = (secret: string, d: string | Buffer) => crypto.createHmac("sha256", secret).update(d).digest("hex");

  before(async () => {
    process.env.NODE_ENV = "test";
    process.env.BILLING_PURCHASES_ENABLED = "true";
    process.env.MONGODB_URI = testUri!;
    process.env.RAZORPAY_KEY_ID = "rzp_test_x";
    process.env.RAZORPAY_KEY_SECRET = "key_secret";
    process.env.RAZORPAY_WEBHOOK_SECRET = "hook_secret";
    mongoose = (await import("mongoose")).default;
    const { connectDB } = await import("../config/db.js");
    await connectDB();
    await mongoose.connection.dropDatabase();
    await mongoose.syncIndexes();
    svc = await import("../services/billing.service.js");
    env = (await import("../config/env.js")).env;
    svc.razorpay.createOrder = async () => ({ id: `order_${++n}` });
    const app = (require("../app") as typeof import("../app.js")).default;
    server = app.listen(0);
    alice = new Client(`http://127.0.0.1:${(server.address() as { port: number }).port}`);
    await alice.post("/api/auth/register", { name: "Alice Tester", email: "alice@example.com", password: "Passw0rdOk" });
    bob = new Client(`http://127.0.0.1:${(server.address() as { port: number }).port}`);
    await bob.post("/api/auth/register", { name: "Bob Tester", email: "bob@example.com", password: "Passw0rdOk" });
  });
  after(async () => {
    server?.close();
    await mongoose?.disconnect();
  });

  const buy = async (plan: string) => (await alice.post("/api/billing/checkout", { plan })).body.orderId as string;
  const pay = (orderId: string, paymentId = `pay_${orderId}`) => alice.post("/api/billing/verify", { orderId, paymentId, signature: sig("key_secret", `${orderId}|${paymentId}`) });
  const hook = (event: string, orderId: string, id: string, signature?: string) => {
    const raw = JSON.stringify({ event, payload: { payment: { entity: { id: `pay_${orderId}`, order_id: orderId } } } });
    return fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}/api/billing/webhook`, {
      method: "POST", headers: { "Content-Type": "application/json", "x-razorpay-event-id": id, "x-razorpay-signature": signature ?? sig("hook_secret", raw) }, body: raw,
    });
  };

  it("starts with no plan and lists three plans", async () => {
    assert.equal((await alice.get("/api/billing")).body.status, "none");
    assert.equal((await alice.get("/api/billing/plans")).body.plans.length, 3);
  });
  it("blocks checkout when new purchases are disabled", async () => {
    env.BILLING_PURCHASES_ENABLED = false;

    try {
      const result = await alice.post("/api/billing/checkout", {
        plan: "standard",
      });

      assert.equal(result.status, 403);
      assert.match(result.body.message, /purchases are currently unavailable/i);
    } finally {
      env.BILLING_PURCHASES_ENABLED = true;
    }
  });
  it("prevents another user from verifying Alice payment", async () => {
    const id = await buy("standard");
    const paymentId = "pay_" + id;
    const result = await bob.post("/api/billing/verify", {
      orderId: id,
      paymentId,
      signature: sig("key_secret", id + "|" + paymentId),
    });
    assert.equal(result.status, 404);
    assert.equal((await alice.get("/api/billing")).body.status, "none");

    const { Payment } = await import("../models/Billing.js");
    await Payment.deleteOne({ razorpayOrderId: id });
  });
  it("rejects a bad payment signature and activates on a good one", async () => {
    const id = await buy("standard");
    assert.equal((await alice.post("/api/billing/verify", { orderId: id, paymentId: "p", signature: "bad" })).status, 400);
    const ok = await pay(id);
    assert.equal(ok.body.plan, "standard");
    assert.equal(ok.body.status, "active");
    assert.equal((await pay(id)).status, 200); // verifying twice changes nothing
  });
  it("refuses a cheaper plan at checkout, schedules a downgrade, then cancels", async () => {
    assert.equal((await alice.post("/api/billing/checkout", { plan: "basic" })).status, 409);
    assert.equal((await alice.post("/api/billing/downgrade", { plan: "basic" })).body.pendingPlan, "basic");
    assert.equal((await alice.post("/api/billing/cancel")).body.cancelAtPeriodEnd, true);
  });
  it("upgrades with a new payment", async () => {
    const r = await pay(await buy("premium"));
    assert.equal(r.body.plan, "premium");
    assert.equal(r.body.pendingPlan, null);
  });
  it("lists billing history", async () => {
    assert.equal((await alice.get("/api/billing/payments")).body.items.length, 2);
  });
  it("rejects webhooks with a wrong signature", async () => {
    assert.equal((await hook("payment.captured", "order_x", "evt_bad", "nope")).status, 400);
  });
  it("processes a webhook once and ignores a repeat of the same event", async () => {
    const { Subscription } = await import("../models/Billing.js");
    await Subscription.updateMany({}, { currentPeriodEnd: new Date(Date.now() - 1000) }); // let the plan lapse so a cheaper plan can be bought
    const id = await buy("basic");
    assert.equal((await (await hook("payment.captured", id, "evt_1")).json()).duplicate, false);
    assert.equal((await (await hook("payment.captured", id, "evt_1")).json()).duplicate, true);
    assert.equal((await alice.get("/api/billing")).body.plan, "basic");
  });
  it("handles simultaneous duplicate webhook deliveries safely", async () => {
    const id = await buy("standard");
    const results = await Promise.all([
      hook("payment.captured", id, "evt_concurrent"),
      hook("payment.captured", id, "evt_concurrent"),
    ]);

    const statuses = results.map((r) => r.status);
    assert.ok(statuses.every((status) => status === 200), JSON.stringify(statuses));

    const bodies = await Promise.all(results.map((r) => r.json()));
    assert.equal(bodies.filter((body) => body.duplicate === false).length, 1);
    assert.equal(bodies.filter((body) => body.duplicate === true).length, 1);

    const { Payment, Subscription } = await import("../models/Billing.js");
    assert.equal((await Payment.findOne({ razorpayOrderId: id }))!.status, "paid");
    assert.equal((await Subscription.findOne({ user: (await Payment.findOne({ razorpayOrderId: id }))!.user }))!.plan, "standard");
  });

  it("rejects malformed webhook JSON without recording an event", async () => {
    const raw = "{invalid-json";
    const response = await fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}/api/billing/webhook`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-razorpay-event-id": "evt_malformed",
        "x-razorpay-signature": sig("hook_secret", raw),
      },
      body: raw,
    });

    assert.equal(response.status, 400);
    const { WebhookEvent } = await import("../models/Billing.js");
    assert.equal(await WebhookEvent.exists({ eventId: "evt_malformed" }), null);
  });

  it("marks failed payments", async () => {
    const id = await buy("standard");
    await hook("payment.failed", id, "evt_2");
    const { Payment } = await import("../models/Billing.js");
    assert.equal((await Payment.findOne({ razorpayOrderId: id }))!.status, "failed");
  });
  it("gates streaming by plan when enforcement is on", async () => {
    env.ENFORCE_SUBSCRIPTION = true;
    try {
      const { Subscription } = await import("../models/Billing.js");
      await Subscription.updateMany({}, { currentPeriodEnd: new Date(Date.now() - 1000) });
      const { Title } = await import("../models/Title.js");
      await Title.create({ slug: "gate", type: "movie", title: "Gate", year: 2024, maturity: "U", synopsis: "x", videoKey: "v.mp4" });
      assert.equal((await alice.raw("/api/stream/movies/gate")).status, 402);
    } finally {
      env.ENFORCE_SUBSCRIPTION = false;
    }
  });
});

