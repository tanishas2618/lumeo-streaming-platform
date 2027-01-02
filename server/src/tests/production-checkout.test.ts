import assert from "node:assert/strict";
import type { Server } from "node:http";
import { after, before, describe, it } from "node:test";
import { browserResult, fakeRazorpay, keys, pay } from "./razorpay-fake";

// Runs the app with the production configuration loaded through real env validation.
const testUri = process.env.TEST_MONGODB_URI;
const skip = !testUri ? "TEST_MONGODB_URI is not set" : !/_test(\?|$)/.test(testUri) ? "TEST_MONGODB_URI database name must end with _test" : false;

describe("Checkout with production configuration", { skip }, () => {
  let server: Server;
  let base: string;
  let mongoose: typeof import("mongoose").default;
  let svc: typeof import("../services/billing.service.js");
  let cookie = "";
  const call = (method: string, p: string, body?: unknown) =>
    fetch(base + p, { method, headers: { "Content-Type": "application/json", Cookie: cookie }, body: body ? JSON.stringify(body) : undefined });

  before(async () => {
    Object.assign(process.env, {
      NODE_ENV: "production", MONGODB_URI: testUri!, CLIENT_URL: "https://lumeo.example.com",
      BILLING_PURCHASES_ENABLED: "true", ENFORCE_SUBSCRIPTION: "true", MOCK_PAYMENTS: "false", ...keys,
      // No real email may leave a test run.
      MAILEROO_SENDING_KEY: "", SMTP_HOST: "",
    });
    mongoose = (await import("mongoose")).default;
    const { connectDB } = await import("../config/db.js");
    await connectDB();
    await mongoose.connection.dropDatabase();
    await mongoose.syncIndexes();
    svc = await import("../services/billing.service.js");
    svc.setRazorpayClientForTests(fakeRazorpay);
    server = (require("../app.js") as typeof import("../app.js")).default.listen(0);
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const res = await call("POST", "/api/auth/register", { name: "Prod Tester", email: "prod@example.com", password: "Passw0rdOk" });
    assert.equal(res.status, 201);
    cookie = res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  });

  after(async () => {
    svc?.setRazorpayClientForTests(null);
    server?.close();
    await mongoose?.disconnect();
  });

  it("creates an order and activates only after verification", async () => {
    assert.equal((await call("GET", "/api/profiles")).status, 402);
    const checkout = await call("POST", "/api/billing/checkout", { plan: "standard" });
    assert.equal(checkout.status, 200);
    const { orderId } = await checkout.json();
    assert.equal((await call("GET", "/api/profiles")).status, 402);
    assert.equal((await call("POST", "/api/billing/verify", browserResult(pay(orderId)))).status, 200);
    assert.equal((await call("GET", "/api/profiles")).status, 200);
  });
});
