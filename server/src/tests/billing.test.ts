import assert from "node:assert/strict";
import type { Server } from "node:http";
import { after, before, beforeEach, describe, it } from "node:test";
import { browserResult, fakeRazorpay, hmac, keys, orders, pay } from "./razorpay-fake";

const testUri = process.env.TEST_MONGODB_URI;
const skip = !testUri ? "TEST_MONGODB_URI is not set" : !/_test(\?|$)/.test(testUri) ? "TEST_MONGODB_URI database name must end with _test" : false;

class Client {
  private jar = new Map<string, { value: string; path: string }>();
  constructor(private base: string) {}
  async request(method: string, p: string, body?: unknown) {
    const cookie = [...this.jar].filter(([, c]) => p.startsWith(c.path)).map(([k, c]) => `${k}=${c.value}`).join("; ");
    const res = await fetch(this.base + p, { method, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const sc of res.headers.getSetCookie()) {
      const [pair, ...attrs] = sc.split("; ");
      const i = pair.indexOf("=");
      const name = pair.slice(0, i), value = pair.slice(i + 1);
      const path = attrs.find((a) => a.toLowerCase().startsWith("path="))?.slice(5) ?? "/";
      if (!value) this.jar.delete(name); else this.jar.set(name, { value, path });
    }
    const type = res.headers.get("content-type") ?? "";
    return { status: res.status, body: type.includes("json") ? await res.json() : null };
  }
  get = (p: string) => this.request("GET", p);
  post = (p: string, b?: unknown) => this.request("POST", p, b ?? {});
}

describe("Billing (Razorpay Test Mode)", { skip }, () => {
  let server: Server;
  let base: string;
  let mongoose: typeof import("mongoose").default;
  let svc: typeof import("../services/billing.service.js");
  let env: typeof import("../config/env.js").env;
  let models: typeof import("../models/Billing.js");
  let alice: Client;
  let bob: Client;
  let k = 0;
  let e = 0;

  before(async () => {
    Object.assign(process.env, { NODE_ENV: "test", MONGODB_URI: testUri!, BILLING_PURCHASES_ENABLED: "true", ...keys });
    mongoose = (await import("mongoose")).default;
    const { connectDB } = await import("../config/db.js");
    await connectDB();
    await mongoose.connection.dropDatabase();
    await mongoose.syncIndexes();
    svc = await import("../services/billing.service.js");
    models = await import("../models/Billing.js");
    env = (await import("../config/env.js")).env;
    Object.assign(env, keys, { BILLING_PURCHASES_ENABLED: true, ENFORCE_SUBSCRIPTION: true });
    svc.setRazorpayClientForTests(fakeRazorpay);
    server = (require("../app.js") as typeof import("../app.js")).default.listen(0);
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });

  beforeEach(async () => {
    k++;
    alice = new Client(base);
    bob = new Client(base);
    assert.equal((await alice.post("/api/auth/register", { name: "Alice Tester", email: `a${k}@example.com`, password: "Passw0rdOk" })).status, 201);
    assert.equal((await bob.post("/api/auth/register", { name: "Bob Tester", email: `b${k}@example.com`, password: "Passw0rdOk" })).status, 201);
  });

  after(async () => {
    svc?.setRazorpayClientForTests(null);
    if (env) env.ENFORCE_SUBSCRIPTION = false;
    server?.close();
    await mongoose?.disconnect();
  });

  const buy = async (plan = "standard", who = alice) => {
    const r = await who.post("/api/billing/checkout", { plan, amountPaise: 1 });
    assert.equal(r.status, 200);
    return r.body.orderId as string;
  };
  const eventBody = (p: { id: string; order_id: string }, event = "payment.captured") => JSON.stringify({ entity: "event", event, payload: { payment: { entity: { id: p.id, order_id: p.order_id } } } });
  const hook = (raw: string, eventId = `evt_${++e}`, signature = hmac(raw, keys.RAZORPAY_WEBHOOK_SECRET)) =>
    fetch(`${base}/api/billing/webhook`, { method: "POST", headers: { "Content-Type": "application/json", "x-razorpay-signature": signature, "x-razorpay-event-id": eventId }, body: raw });
  const status = async (who = alice) => (await who.get("/api/billing")).body.status;
  const subscriptions = async () => models.Subscription.countDocuments({ user: (await alice.get("/api/auth/me")).body.user.id });

  it("starts with no plan, lists three plans and keeps the app closed", async () => {
    assert.equal(await status(), "none");
    assert.equal((await alice.get("/api/billing/plans")).body.plans.length, 3);
    for (const closed of ["/api/profiles", "/api/watchlist", "/api/continue-watching", "/api/recommendations?profileId=x"]) assert.equal((await alice.get(closed)).status, 402, closed);
    for (const open of ["/api/auth/me", "/api/sessions", "/api/billing/payments"]) assert.equal((await alice.get(open)).status, 200, open);
    assert.equal((await new Client(base).post("/api/billing/checkout", { plan: "basic" })).status, 401);
  });

  it("blocks checkout when new purchases are disabled", async () => {
    env.BILLING_PURCHASES_ENABLED = false;
    try {
      assert.equal((await alice.post("/api/billing/checkout", { plan: "standard" })).status, 403);
    } finally {
      env.BILLING_PURCHASES_ENABLED = true;
    }
  });

  it("creates a server-priced Razorpay order and never returns a secret", async () => {
    const r = await alice.post("/api/billing/checkout", { plan: "premium", amountPaise: 1 });
    assert.equal(r.status, 200);
    assert.equal(r.body.keyId, keys.RAZORPAY_KEY_ID);
    assert.equal(orders.get(r.body.orderId)!.amount, 49900);
    assert.equal(orders.get(r.body.orderId)!.currency, "INR");
    assert.ok(!JSON.stringify(r.body).includes(keys.RAZORPAY_KEY_SECRET));
    const payment = await models.Payment.findOne({ razorpayOrderId: r.body.orderId });
    assert.equal(payment?.provider, "razorpay_test");
    assert.equal(payment?.status, "created");
  });

  it("refuses to run with a live key or without configuration", async () => {
    for (const RAZORPAY_KEY_ID of ["rzp_live_abc", undefined]) {
      Object.assign(env, { RAZORPAY_KEY_ID });
      try {
        assert.equal((await alice.post("/api/billing/checkout", { plan: "basic" })).status, 503);
      } finally {
        Object.assign(env, keys);
      }
    }
  });

  it("activates once from a correctly signed browser result", async () => {
    const result = browserResult(pay(await buy()));
    for (let i = 0; i < 2; i++) {
      const r = await alice.post("/api/billing/verify", result);
      assert.equal(r.status, 200);
      assert.equal(r.body.state, "active");
    }
    assert.equal(await subscriptions(), 1);
    assert.equal((await alice.get("/api/profiles")).status, 200);
  });

  it("rejects an invalid payment signature", async () => {
    const result = browserResult(pay(await buy()));
    for (const signature of ["0".repeat(64), "bad", hmac(`${result.orderId}|${result.paymentId}`, "wrong-secret")]) {
      assert.equal((await alice.post("/api/billing/verify", { ...result, signature })).status, 400);
    }
    assert.equal(await status(), "none");
  });

  it("does not let another user verify or view a payment", async () => {
    const result = browserResult(pay(await buy()));
    assert.equal((await bob.post("/api/billing/verify", result)).status, 404);
    assert.equal((await bob.get(`/api/billing/checkout-status?orderId=${result.orderId}`)).status, 404);
    assert.equal(await status(), "none");
    assert.equal(await status(bob), "none");
  });

  it("does not activate on a valid signature alone", async () => {
    const order = await buy();
    const cases = [{ status: "authorized", expected: 200 }, { status: "failed", expected: 200 }, { amount: 100, expected: 400 }, { currency: "USD", expected: 400 }];
    for (const { expected, ...over } of cases) {
      assert.equal((await alice.post("/api/billing/verify", browserResult(pay(order, over)))).status, expected, JSON.stringify(over));
    }
    const unknown = { id: "pay_live_unknown", order_id: order, status: "captured", amount: 29900, currency: "INR" };
    assert.equal((await alice.post("/api/billing/verify", browserResult(unknown))).status, 502);
    assert.equal((await hook(eventBody(unknown))).status, 502);
    assert.equal(await status(), "none");
  });

  it("activates from a captured payment webhook and ignores repeats", async () => {
    const raw = eventBody(pay(await buy()));
    assert.equal((await (await hook(raw, "evt_repeat")).json()).duplicate, false);
    assert.equal((await (await hook(raw, "evt_repeat")).json()).duplicate, true);
    assert.equal(await status(), "active");
    assert.equal(await subscriptions(), 1);
  });

  it("activates from order.paid, and a replay cannot revive an expired plan", async () => {
    const raw = eventBody(pay(await buy()), "order.paid");
    assert.equal((await hook(raw)).status, 200);
    assert.equal(await status(), "active");
    const userId = (await alice.get("/api/auth/me")).body.user.id;
    await models.Subscription.updateOne({ user: userId }, { currentPeriodEnd: new Date(Date.now() - 1000) });
    assert.equal((await hook(raw, "evt_replayed_with_new_id")).status, 200);
    assert.equal(await status(), "expired");
    assert.equal((await alice.get("/api/profiles")).status, 402);
  });

  it("retries an event that arrived before capture", async () => {
    const payment = pay(await buy(), { status: "authorized" });
    assert.equal((await hook(eventBody(payment), "evt_early")).status, 409);
    payment.status = "captured";
    assert.equal((await hook(eventBody(payment), "evt_early")).status, 200);
    assert.equal(await status(), "active");
  });

  it("rejects bad webhook signatures and malformed bodies", async () => {
    const raw = eventBody(pay(await buy()));
    for (const signature of ["bad", hmac(raw, keys.RAZORPAY_KEY_SECRET), hmac(`${raw} `, keys.RAZORPAY_WEBHOOK_SECRET)]) {
      assert.equal((await hook(raw, "evt_sig", signature)).status, 400);
    }
    assert.equal((await hook("{invalid-json")).status, 400);
    assert.equal(await status(), "none");
  });

  it("marks a failed payment, then accepts a successful retry on the same order", async () => {
    const order = await buy();
    assert.equal((await hook(eventBody(pay(order, { status: "failed" }), "payment.failed"))).status, 200);
    assert.equal((await alice.get(`/api/billing/checkout-status?orderId=${order}`)).body.state, "failed");
    assert.equal((await alice.get("/api/profiles")).status, 402);
    const retry = pay(order);
    assert.equal((await hook(eventBody(retry))).status, 200);
    assert.equal(await status(), "active");
    assert.equal((await hook(eventBody(retry, "payment.failed"))).status, 200);
    assert.equal((await models.Payment.findOne({ razorpayOrderId: order }))?.status, "paid");
  });

  it("handles simultaneous duplicate webhook deliveries safely", async () => {
    const raw = eventBody(pay(await buy()));
    const results = await Promise.all([1, 2, 3, 4].map(() => hook(raw, "evt_concurrent")));
    assert.ok(results.every((r) => r.status === 200), results.map((r) => r.status).join());
    const bodies = await Promise.all(results.map((r) => r.json()));
    assert.equal(bodies.filter((b) => b.duplicate === false).length, 1);
    assert.equal(await subscriptions(), 1);
  });

  it("handles the browser result and both webhooks arriving together", async () => {
    const payment = pay(await buy());
    const [verified, captured, paid] = await Promise.all([
      alice.post("/api/billing/verify", browserResult(payment)),
      hook(eventBody(payment)),
      hook(eventBody(payment, "order.paid")),
    ]);
    assert.deepEqual([verified.status, captured.status, paid.status], [200, 200, 200]);
    assert.equal(await subscriptions(), 1);
  });

  it("upgrades, refuses a cheaper checkout, schedules a downgrade and cancels", async () => {
    await alice.post("/api/billing/verify", browserResult(pay(await buy("standard"))));
    assert.equal((await alice.post("/api/billing/checkout", { plan: "basic" })).status, 409);
    assert.equal((await alice.post("/api/billing/downgrade", { plan: "basic" })).body.pendingPlan, "basic");
    assert.equal((await alice.post("/api/billing/cancel")).body.cancelAtPeriodEnd, true);
    await alice.post("/api/billing/verify", browserResult(pay(await buy("premium"))));
    const billing = (await alice.get("/api/billing")).body;
    assert.equal(billing.plan, "premium");
    assert.equal(billing.pendingPlan, null);
    assert.equal((await alice.get("/api/billing/payments")).body.items.length, 2);
  });

  it("keeps existing Stripe subscribers and history, and excludes test payments from revenue", async () => {
    const userId = (await alice.get("/api/auth/me")).body.user.id;
    const old = await models.Payment.create({ user: userId, plan: "basic", amountPaise: 14900, provider: "stripe_test", status: "paid", stripeCheckoutSessionId: "cs_test_old", stripePaymentIntentId: "pi_old" });
    await models.Subscription.create({ user: userId, plan: "basic", currentPeriodEnd: new Date(Date.now() + 86_400_000) });
    assert.equal(await status(), "active");
    assert.equal((await alice.get("/api/profiles")).status, 200);
    await alice.post("/api/billing/verify", browserResult(pay(await buy("standard"))));
    const items = (await alice.get("/api/billing/payments")).body.items as { provider: string }[];
    assert.deepEqual(items.map((i) => i.provider).sort(), ["razorpay_test", "stripe_test"]);
    const kept = await models.Payment.findById(old._id);
    assert.equal(kept?.stripeCheckoutSessionId, "cs_test_old");
    assert.equal(kept?.status, "paid");
    const { stats } = await import("../services/admin.service.js");
    assert.equal((await stats()).totals.revenuePaise, 0);
  });

  it("gates streaming by plan", async () => {
    const { Title } = await import("../models/Title.js");
    await Title.create({ slug: "gate", type: "movie", title: "Gate", year: 2024, maturity: "U", synopsis: "x", videoKey: "v.mp4" });
    assert.equal((await alice.get("/api/stream/movies/gate")).status, 402);
  });
});
