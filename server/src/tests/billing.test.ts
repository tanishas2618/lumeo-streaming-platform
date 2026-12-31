import assert from "node:assert/strict";
import crypto from "node:crypto";
import type { Server } from "node:http";
import { after, before, beforeEach, describe, it } from "node:test";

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
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  }
  get = (p: string) => this.request("GET", p);
  post = (p: string, b?: unknown) => this.request("POST", p, b ?? {});
  async status(p: string) {
    const cookie = [...this.jar].filter(([, c]) => p.startsWith(c.path)).map(([k, c]) => `${k}=${c.value}`).join("; ");
    const res = await fetch(this.base + p, { headers: cookie ? { Cookie: cookie } : {} });
    return res.status;
  }
}

describe("Billing", { skip }, () => {
  let server: Server;
  let mongoose: typeof import("mongoose").default;
  let alice: Client;
  let bob: Client;
  let svc: typeof import("../services/billing.service.js");
  let env: typeof import("../config/env.js").env;
  let n = 0;
  let accountN = 0;
  let base: string;
  const secret = "whsec_test";
  const sign = (raw: string) => crypto.createHmac("sha256", secret).update(raw).digest("hex");

  const fakeStripe = {
    checkout: {
      sessions: {
        create: async () => {
          const id = `cs_test_${++n}`;
          return { id, url: `https://checkout.stripe.test/${id}` };
        },
      },
    },
    webhooks: {
      constructEvent: (raw: Buffer, signature: string) => {
        if (signature !== sign(raw.toString("utf8"))) throw new Error("Bad signature");
        return JSON.parse(raw.toString("utf8"));
      },
    },
  };

  before(async () => {
    process.env.NODE_ENV = "test";
    process.env.BILLING_PURCHASES_ENABLED = "true";
    process.env.STRIPE_ENABLED = "true";
    process.env.STRIPE_SECRET_KEY = "sk_test_unit";
    process.env.STRIPE_WEBHOOK_SECRET = secret;
    process.env.MONGODB_URI = testUri!;
    mongoose = (await import("mongoose")).default;
    const { connectDB } = await import("../config/db.js");
    await connectDB();
    await mongoose.connection.dropDatabase();
    await mongoose.syncIndexes();
    svc = await import("../services/billing.service.js");
    env = (await import("../config/env.js")).env;
    env.STRIPE_ENABLED = true;
    env.STRIPE_SECRET_KEY = "sk_test_unit";
    env.STRIPE_WEBHOOK_SECRET = secret;
    env.BILLING_PURCHASES_ENABLED = true;
    svc.setStripeClientForTests(fakeStripe as never);
    const app = (require("../app.js") as typeof import("../app.js")).default;
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });

  beforeEach(async () => {
    accountN++;
    alice = new Client(base);
    const aliceResult = await alice.post("/api/auth/register", { name: "Alice Tester", email: `alice${accountN}@example.com`, password: "Passw0rdOk" });
    assert.equal(aliceResult.status, 201);
    bob = new Client(base);
    const bobResult = await bob.post("/api/auth/register", { name: "Bob Tester", email: `bob${accountN}@example.com`, password: "Passw0rdOk" });
    assert.equal(bobResult.status, 201);
  });

  after(async () => {
    svc?.setStripeClientForTests(null);
    server?.close();
    await mongoose?.disconnect();
  });

  const buy = async (plan: string) => {
    const result = await alice.post("/api/billing/checkout", { plan });
    assert.equal(result.status, 200);
    assert.equal(result.body.mockMode, false);
    assert.match(result.body.url, /^https:\/\/checkout\.stripe\.test\//);
    return result.body.sessionId as string;
  };

  const makeEvent = async (sessionId: string, eventId: string, type = "checkout.session.completed", overrides: Record<string, unknown> = {}) => {
    const { Payment } = await import("../models/Billing.js");
    const payment = await Payment.findOne({ stripeCheckoutSessionId: sessionId });
    assert.ok(payment);
    return {
      id: eventId,
      type,
      data: {
        object: {
          object: "checkout.session",
          id: sessionId,
          mode: "payment",
          payment_status: type === "checkout.session.completed" || type === "checkout.session.async_payment_succeeded" ? "paid" : "unpaid",
          currency: "inr",
          amount_total: payment.amountPaise,
          payment_intent: `pi_${sessionId}`,
          metadata: { paymentId: String(payment._id), userId: String(payment.user), plan: payment.plan },
          ...overrides,
        },
      },
    };
  };

  const hook = async (event: unknown, signatureOverride?: string) => {
    const raw = JSON.stringify(event);
    return fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}/api/billing/webhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "stripe-signature": signatureOverride ?? sign(raw) },
      body: raw,
    });
  };

  it("starts with no plan and lists three plans", async () => {
    assert.equal((await alice.get("/api/billing")).body.status, "none");
    assert.equal((await alice.get("/api/billing/plans")).body.plans.length, 3);
  });

  it("blocks checkout when new purchases are disabled", async () => {
    env.BILLING_PURCHASES_ENABLED = false;
    try {
      const result = await alice.post("/api/billing/checkout", { plan: "standard" });
      assert.equal(result.status, 403);
      assert.match(result.body.message, /purchases are currently unavailable/i);
    } finally {
      env.BILLING_PURCHASES_ENABLED = true;
    }
  });

  it("creates a Stripe Test Mode Checkout session", async () => {
    const id = await buy("standard");
    const { Payment } = await import("../models/Billing.js");
    const payment = await Payment.findOne({ stripeCheckoutSessionId: id });
    assert.equal(payment?.provider, "stripe_test");
    assert.equal(payment?.status, "created");
  });

  it("rejects the retired browser verification endpoint", async () => {
    const result = await bob.post("/api/billing/verify", { orderId: "x", paymentId: "y", signature: "z" });
    assert.equal(result.status, 410);
  });

  it("activates a plan from a valid Stripe webhook and ignores repeats", async () => {
    const id = await buy("standard");
    const event = await makeEvent(id, "evt_standard");
    const first = await hook(event);
    assert.equal(first.status, 200);
    assert.equal((await first.json()).duplicate, false);
    const second = await hook(event);
    assert.equal(second.status, 200);
    assert.equal((await second.json()).duplicate, true);
    assert.equal((await alice.get("/api/billing")).body.plan, "standard");
  });

  it("activates a plan after an asynchronous Stripe payment succeeds", async () => {
    const id = await buy("standard");
    const event = await makeEvent(id, "evt_async_success", "checkout.session.async_payment_succeeded");
    const response = await hook(event);
    assert.equal(response.status, 200);
    assert.equal((await alice.get("/api/billing")).body.plan, "standard");
  });
  it("rejects a webhook with a bad signature", async () => {
    const id = await buy("basic");
    const event = await makeEvent(id, "evt_bad_sig");
    assert.equal((await hook(event, "bad-signature")).status, 400);
  });

  it("does not activate a payment when webhook metadata has the wrong owner", async () => {
    const id = await buy("standard");
    const event = await makeEvent(id, "evt_wrong_owner", "checkout.session.completed", { metadata: { userId: "000000000000000000000000" } });
    assert.equal((await hook(event)).status, 200);
    assert.equal((await alice.get("/api/billing")).body.status, "none");
  });

  it("refuses a cheaper plan at checkout, schedules a downgrade, then cancels", async () => {
    const id = await buy("standard");
    assert.equal((await hook(await makeEvent(id, "evt_downgrade_setup"))).status, 200);
    assert.equal((await alice.post("/api/billing/checkout", { plan: "basic" })).status, 409);
    assert.equal((await alice.post("/api/billing/downgrade", { plan: "basic" })).body.pendingPlan, "basic");
    assert.equal((await alice.post("/api/billing/cancel")).body.cancelAtPeriodEnd, true);
  });

  it("upgrades with a new Stripe payment", async () => {
    const id = await buy("premium");
    const response = await hook(await makeEvent(id, "evt_premium"));
    assert.equal(response.status, 200);
    const billing = (await alice.get("/api/billing")).body;
    assert.equal(billing.plan, "premium");
    assert.equal(billing.pendingPlan, null);
  });

  it("lists billing history", async () => {
    await buy("basic");
    await buy("standard");
    assert.ok((await alice.get("/api/billing/payments")).body.items.length >= 2);
  });

  it("handles simultaneous duplicate webhook deliveries safely", async () => {
    const id = await buy("standard");
    const event = await makeEvent(id, "evt_concurrent");
    const results = await Promise.all([hook(event), hook(event)]);
    const statuses = results.map((r) => r.status);
    assert.ok(statuses.every((status) => status === 200), JSON.stringify(statuses));
    const bodies = await Promise.all(results.map((r) => r.json()));
    assert.equal(bodies.filter((body) => body.duplicate === false).length, 1);
    assert.equal(bodies.filter((body) => body.duplicate === true).length, 1);
  });

  it("marks expired Stripe Checkout sessions as failed", async () => {
    const id = await buy("basic");
    const event = await makeEvent(id, "evt_expired", "checkout.session.expired");
    assert.equal((await hook(event)).status, 200);
    const { Payment } = await import("../models/Billing.js");
    assert.equal((await Payment.findOne({ stripeCheckoutSessionId: id }))?.status, "failed");
  });

  it("rejects malformed webhook JSON", async () => {
    const raw = "{invalid-json";
    const response = await fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}/api/billing/webhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "stripe-signature": sign(raw) },
      body: raw,
    });
    assert.equal(response.status, 400);
  });

  it("gates streaming by plan when enforcement is on", async () => {
    env.ENFORCE_SUBSCRIPTION = true;
    try {
      const { Subscription } = await import("../models/Billing.js");
      await Subscription.updateMany({}, { currentPeriodEnd: new Date(Date.now() - 1000) });
      const { Title } = await import("../models/Title.js");
      await Title.create({ slug: "gate", type: "movie", title: "Gate", year: 2024, maturity: "U", synopsis: "x", videoKey: "v.mp4" });
      assert.equal(await alice.status("/api/stream/movies/gate"), 402);
    } finally {
      env.ENFORCE_SUBSCRIPTION = false;
    }
  });
});
