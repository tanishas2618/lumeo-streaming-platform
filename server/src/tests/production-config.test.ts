import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, it } from "node:test";

// Boots the real env module in a child process, exactly as the server does. No database needed.
const envModule = pathToFileURL(path.resolve("src/config/env.ts")).href;
const tsx = pathToFileURL(path.resolve("node_modules/tsx/dist/loader.mjs")).href;

const valid: Record<string, string> = {
  NODE_ENV: "production",
  CLIENT_URL: "https://lumeo.example.com",
  MONGODB_URI: "mongodb://127.0.0.1/unused",
  ACCESS_TOKEN_SECRET: "x".repeat(48),
  RAZORPAY_KEY_ID: "rzp_test_unit",
  RAZORPAY_KEY_SECRET: "key-secret-unit",
  RAZORPAY_WEBHOOK_SECRET: "webhook-secret-unit",
  BILLING_PURCHASES_ENABLED: "true",
  ENFORCE_SUBSCRIPTION: "true",
  MOCK_PAYMENTS: "false",
};

function boot(over: Record<string, string | undefined> = {}) {
  // Only PATH is inherited, and cwd has no .env, so local settings cannot leak in.
  const vars: NodeJS.ProcessEnv = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot };
  for (const [k, v] of Object.entries({ ...valid, ...over })) if (v !== undefined) vars[k] = v;
  const code = `import(${JSON.stringify(envModule)}).then((m) => { const e = m.env ?? m.default.env; console.log(JSON.stringify(e)); })`;
  return spawnSync(process.execPath, ["--import", tsx, "-e", code], { cwd: os.tmpdir(), env: vars, encoding: "utf8" });
}

function accepted(over: Record<string, string | undefined> = {}) {
  const r = boot(over);
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

function rejected(over: Record<string, string | undefined>, variable: string) {
  const r = boot(over);
  assert.equal(r.status, 1, `expected startup to fail for ${JSON.stringify(over)}`);
  assert.match(r.stderr, new RegExp(`- ${variable}: `));
  for (const value of [over.RAZORPAY_KEY_ID, over.RAZORPAY_KEY_SECRET, over.RAZORPAY_WEBHOOK_SECRET]) {
    if (value?.trim()) assert.ok(!r.stderr.includes(value), "secret values must never be printed");
  }
}

describe("Production configuration", () => {
  it("accepts Razorpay Test Mode with purchases explicitly enabled", () => {
    const env = accepted();
    assert.equal(env.BILLING_PURCHASES_ENABLED, true);
    assert.equal(env.ENFORCE_SUBSCRIPTION, true);
  });

  it("keeps purchases off unless explicitly enabled, and enforcement on", () => {
    const env = accepted({ BILLING_PURCHASES_ENABLED: undefined, ENFORCE_SUBSCRIPTION: undefined, RAZORPAY_KEY_ID: undefined, RAZORPAY_KEY_SECRET: undefined, RAZORPAY_WEBHOOK_SECRET: undefined });
    assert.equal(env.BILLING_PURCHASES_ENABLED, false);
    assert.equal(env.ENFORCE_SUBSCRIPTION, true);
  });

  it("rejects live or malformed key IDs, even with purchases off", () => {
    for (const key of ["rzp_live_abc123", "rzp_abc123", "rzp_test_bad-key"]) {
      rejected({ RAZORPAY_KEY_ID: key }, "RAZORPAY_KEY_ID");
      rejected({ RAZORPAY_KEY_ID: key, BILLING_PURCHASES_ENABLED: "false" }, "RAZORPAY_KEY_ID");
      rejected({ RAZORPAY_KEY_ID: key, NODE_ENV: "development" }, "RAZORPAY_KEY_ID");
    }
  });

  it("rejects mock payments", () => rejected({ MOCK_PAYMENTS: "true" }, "MOCK_PAYMENTS"));

  it("cannot have subscription enforcement turned off", () => {
    for (const value of ["false", "", "0", "FALSE"]) rejected({ ENFORCE_SUBSCRIPTION: value }, "ENFORCE_SUBSCRIPTION");
  });

  it("rejects missing settings, and a webhook secret equal to the key secret", () => {
    for (const name of ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET"]) {
      for (const value of [undefined, "", "   "]) rejected({ [name]: value }, name);
    }
    rejected({ RAZORPAY_WEBHOOK_SECRET: "key-secret-unit" }, "RAZORPAY_WEBHOOK_SECRET");
  });

  it("removes a trailing slash from CLIENT_URL", () => {
    assert.equal(accepted({ CLIENT_URL: "https://lumeo.example.com/" }).CLIENT_URL, "https://lumeo.example.com");
  });
});
