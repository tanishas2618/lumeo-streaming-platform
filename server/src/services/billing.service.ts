import mongoose from "mongoose";
import crypto from "node:crypto";
import Razorpay from "razorpay";
import { env } from "../config/env";
import { Payment, Subscription, WebhookEvent } from "../models/Billing";
import { Session } from "../models/Session";
import { User } from "../models/User";
import { AppError } from "../utils/AppError";
import { sendMail } from "./mailer";
import { PERIOD_DAYS, PLANS, type PlanId } from "./plans";

/** The only two Razorpay calls the app makes. Tests replace them. */
export type RazorpayClient = {
  orders: { create(input: { amount: number; currency: string; receipt: string; notes: Record<string, string> }): Promise<{ id: string }> };
  payments: { fetch(paymentId: string): Promise<{ id: string; order_id?: string | null; status: string; amount: number | string; currency: string }> };
};

let razorpayTestClient: RazorpayClient | null = null;

export function setRazorpayClientForTests(client: RazorpayClient | null) {
  razorpayTestClient = client;
}

function razorpayKeys() {
  const { RAZORPAY_KEY_ID: keyId, RAZORPAY_KEY_SECRET: keySecret } = env;
  if (!keyId || !keySecret) throw new AppError(503, "Razorpay Test Mode is not configured");
  if (!keyId.startsWith("rzp_test_")) throw new AppError(503, "Only Razorpay Test Mode is permitted");
  return { keyId, keySecret };
}

function getRazorpay(): RazorpayClient {
  const { keyId, keySecret } = razorpayKeys();
  return razorpayTestClient ?? (new Razorpay({ key_id: keyId, key_secret: keySecret }) as unknown as RazorpayClient);
}

/** Constant-time check of a hex HMAC-SHA256 signature. */
function validSignature(data: string | Buffer, signature: string, secret: string) {
  const expected = Buffer.from(crypto.createHmac("sha256", secret).update(data).digest("hex"));
  const received = Buffer.from(signature);
  return received.length === expected.length && crypto.timingSafeEqual(received, expected);
}

/** Error code only: provider errors can carry request details that must not be logged. */
function logProviderError(action: string, err: unknown) {
  const e = err as { statusCode?: number; error?: { code?: string } };
  console.error(`Razorpay ${action} failed:`, e?.statusCode ?? "", e?.error?.code ?? "unknown");
}

export async function getBilling(userId: string) {
  const sub = await Subscription.findOne({ user: userId });
  if (!sub) return { status: "none" as const, plan: null };

  const active = sub.currentPeriodEnd > new Date();
  return {
    status: active ? ("active" as const) : ("expired" as const),
    plan: sub.plan,
    currentPeriodEnd: sub.currentPeriodEnd,
    cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
    pendingPlan: sub.pendingPlan ?? null,
    limits: PLANS[sub.plan as PlanId],
  };
}

/**
 * What the success page asks. The answer comes only from our database, which changes
 * only after the server has verified the payment with Razorpay.
 */
export async function checkoutStatus(userId: string, orderId: string) {
  const payment = await Payment.findOne({ user: userId, razorpayOrderId: orderId, provider: "razorpay_test" });
  if (!payment) throw new AppError(404, "Checkout not found");
  const billing = await getBilling(userId);
  const plan = payment.plan;
  if (payment.status === "failed") return { state: "failed" as const, plan };
  if (payment.status === "paid" && billing.status === "active") return { state: "active" as const, plan, currentPeriodEnd: billing.currentPeriodEnd };
  return { state: "pending" as const, plan };
}

export async function createCheckout(userId: string, plan: PlanId) {
  if (!env.BILLING_PURCHASES_ENABLED) {
    throw new AppError(403, "New plan purchases are currently unavailable");
  }

  const current = await getBilling(userId);
  if (
    current.status === "active" &&
    PLANS[current.plan as PlanId].pricePaise > PLANS[plan].pricePaise
  ) {
    throw new AppError(409, "To move to a cheaper plan, schedule a downgrade instead");
  }

  const amountPaise = PLANS[plan].pricePaise;

  if (env.NODE_ENV === "development" && env.MOCK_PAYMENTS) {
    const orderId = `mock_order_${crypto.randomUUID()}`;
    await Payment.create({
      user: userId,
      plan,
      amountPaise,
      razorpayOrderId: orderId,
      provider: "mock",
    });

    return {
      orderId,
      amountPaise,
      currency: "INR",
      plan,
      mockMode: true,
    };
  }

  const razorpay = getRazorpay();
  const { keyId } = razorpayKeys();

  const payment = await Payment.create({
    user: userId,
    plan,
    amountPaise,
    provider: "razorpay_test",
  });

  try {
    const order = await razorpay.orders.create({
      amount: amountPaise,
      currency: "INR",
      receipt: String(payment._id),
      notes: { userId, plan },
    });

    await Payment.updateOne({ _id: payment._id }, { razorpayOrderId: order.id });

    // The key ID is public by design; the key secret never leaves the server.
    return { orderId: order.id, keyId, amountPaise, currency: "INR", plan, mockMode: false };
  } catch (err) {
    logProviderError("order creation", err);
    await Payment.updateOne({ _id: payment._id, status: "created" }, { status: "failed" });
    throw new AppError(502, "Could not start Razorpay Checkout");
  }
}

async function applyPaid(
  filter: Record<string, unknown>,
  paymentReference: string,
  /** Recorded in the same transaction, so an event is marked handled only if its work commits. */
  eventId?: string,
) {
  const session = await mongoose.startSession();
  let result: { payment: any; end: Date; user: any } | null = null;

  try {
    await session.withTransaction(async () => {
      result = null;
      if (eventId) await WebhookEvent.create([{ eventId }], { session });

      const payment = await Payment.findOneAndUpdate(
        { ...filter, status: { $ne: "paid" } },
        { status: "paid", razorpayPaymentId: paymentReference },
        { returnDocument: "after", session },
      );

      if (!payment) {
        result = null;
        return;
      }

      const end = new Date(Date.now() + PERIOD_DAYS * 86_400_000);

      await Subscription.findOneAndUpdate(
        { user: payment.user },
        {
          plan: payment.plan,
          currentPeriodEnd: end,
          cancelAtPeriodEnd: false,
          $unset: { pendingPlan: 1 },
        },
        { upsert: true, session },
      );

      const user = await User.findById(payment.user).session(session);
      result = { payment, end, user };
    });
  } finally {
    await session.endSession();
  }

  const completed = result as {
    payment: any;
    end: Date;
    user: any;
  } | null;

  if (completed?.user) {
    await sendMail({
      to: completed.user.email,
      subject: "Your Lumeo payment was received",
      text: `Hi ${completed.user.name},

We received ₹${completed.payment.amountPaise / 100} for the ${PLANS[completed.payment.plan as PlanId].name} plan. It is active until ${completed.end.toDateString()}.

The Lumeo team`,
    });
  }

  return Boolean(completed);
}

export async function completeMockPayment(
  userId: string,
  orderId: string,
  outcome: "success" | "failure",
) {
  if (env.NODE_ENV !== "development" || !env.MOCK_PAYMENTS) {
    throw new AppError(403, "Mock payments are disabled");
  }

  const payment = await Payment.findOne({
    razorpayOrderId: orderId,
    user: userId,
    provider: "mock",
  });

  if (!payment) throw new AppError(404, "Order not found");
  if (payment.status === "paid") return getBilling(userId);

  if (outcome === "failure") {
    await Payment.updateOne(
      { _id: payment._id, status: "created" },
      { status: "failed" },
    );
    return getBilling(userId);
  }

  await applyPaid(
    { _id: payment._id, user: userId, provider: "mock" },
    `mock_pay_${crypto.randomUUID()}`,
  );

  return getBilling(userId);
}

/**
 * The single route to activation for Razorpay. A signature alone is not enough: the
 * payment is read back with the Test Mode key (which cannot see live payments) and must
 * be captured for exactly this order, amount and currency.
 */
async function confirmPayment(
  payment: { _id: unknown; amountPaise: number; razorpayOrderId?: string | null },
  paymentId: string,
  eventId?: string,
) {
  let remote;
  try {
    remote = await getRazorpay().payments.fetch(paymentId);
  } catch (err) {
    logProviderError("payment lookup", err);
    throw new AppError(502, "Could not confirm the payment with Razorpay yet");
  }

  if (
    remote.id !== paymentId ||
    remote.order_id !== payment.razorpayOrderId ||
    Number(remote.amount) !== payment.amountPaise ||
    remote.currency !== "INR"
  ) {
    throw new AppError(400, "Payment does not match this order");
  }

  // "authorized" means not captured yet: wait for the payment.captured webhook.
  if (remote.status !== "captured") return false;

  await applyPaid({ _id: payment._id, provider: "razorpay_test" }, paymentId, eventId);
  return true;
}

/** Called by the browser after Razorpay Checkout closes successfully. */
export async function verifyPayment(
  userId: string,
  input: { orderId: string; paymentId: string; signature: string },
) {
  const { keySecret } = razorpayKeys();
  const payment = await Payment.findOne({ user: userId, razorpayOrderId: input.orderId, provider: "razorpay_test" });
  if (!payment) throw new AppError(404, "Checkout not found");

  if (!validSignature(`${payment.razorpayOrderId}|${input.paymentId}`, input.signature, keySecret)) {
    throw new AppError(400, "Invalid payment signature");
  }

  if (payment.status !== "paid") await confirmPayment(payment, input.paymentId);
  return checkoutStatus(userId, input.orderId);
}

type WebhookBody = {
  event?: string;
  payload?: { payment?: { entity?: { id?: string; order_id?: string } } };
};

export async function handleWebhook(raw: Buffer, signature: string | undefined, eventHeader?: string) {
  if (!env.RAZORPAY_WEBHOOK_SECRET) throw new AppError(503, "Razorpay webhook is not configured");
  if (!signature) throw new AppError(400, "Missing Razorpay signature");
  if (!Buffer.isBuffer(raw) || !validSignature(raw, signature, env.RAZORPAY_WEBHOOK_SECRET)) {
    throw new AppError(400, "Invalid Razorpay webhook signature");
  }

  let body: WebhookBody;
  try {
    body = JSON.parse(raw.toString("utf8"));
  } catch {
    throw new AppError(400, "Invalid webhook body");
  }

  const entity = body?.payload?.payment?.entity;
  const paid = body?.event === "payment.captured" || body?.event === "order.paid";
  const failed = body?.event === "payment.failed";
  if ((!paid && !failed) || !entity?.id || typeof entity.order_id !== "string") return { duplicate: false, ignored: true };

  // Only orders this server created with a test key are ever touched.
  const payment = await Payment.findOne({ razorpayOrderId: entity.order_id, provider: "razorpay_test" });
  if (!payment) return { duplicate: false, ignored: true };

  const eventId = `rzp:${eventHeader || crypto.createHash("sha256").update(raw).digest("hex")}`;
  if (await WebhookEvent.exists({ eventId })) return { duplicate: true };

  try {
    // A failed attempt can be followed by a successful retry on the same order,
    // so "failed" never blocks a later capture, and never overrides "paid".
    if (failed) {
      await Payment.updateOne({ _id: payment._id, status: "created" }, { status: "failed" });
      await WebhookEvent.create({ eventId });
    } else if (payment.status === "paid") {
      await WebhookEvent.create({ eventId });
    } else if (!(await confirmPayment(payment, entity.id, eventId))) {
      // Not recorded, so Razorpay's retry is processed.
      throw new AppError(409, "Payment is not captured yet");
    }
  } catch (err) {
    const e = err as { code?: number; keyPattern?: { eventId?: number } };
    if (e.code === 11000 && e.keyPattern?.eventId) return { duplicate: true };
    throw err;
  }

  return { duplicate: false };
}

export async function scheduleDowngrade(userId: string, plan: PlanId) {
  const sub = await Subscription.findOne({ user: userId });
  if (!sub || sub.currentPeriodEnd <= new Date()) {
    throw new AppError(409, "You have no active plan");
  }
  if (PLANS[plan].pricePaise >= PLANS[sub.plan as PlanId].pricePaise) {
    throw new AppError(400, "Choose a cheaper plan to downgrade");
  }

  sub.pendingPlan = plan;
  await sub.save();
  return getBilling(userId);
}

export async function cancel(userId: string) {
  const sub = await Subscription.findOne({ user: userId });
  if (!sub || sub.currentPeriodEnd <= new Date()) {
    throw new AppError(409, "You have no active plan");
  }

  sub.cancelAtPeriodEnd = true;
  sub.pendingPlan = undefined;
  await sub.save();
  return getBilling(userId);
}

export const history = (userId: string) =>
  Payment.find({ user: userId }).sort({ createdAt: -1 }).limit(50);

/** Streaming gate. Only enforced when ENFORCE_SUBSCRIPTION=true. */
export async function assertCanStream(userId: string, role: string) {
  if (!env.ENFORCE_SUBSCRIPTION || role === "admin") return;

  const billing = await getBilling(userId);
  if (billing.status !== "active") {
    throw new AppError(402, "An active plan is required to watch");
  }

  const devices = await Session.countDocuments({
    user: userId,
    revokedAt: { $exists: false },
    expiresAt: { $gt: new Date() },
  });

  if (devices > billing.limits!.maxDevices) {
    throw new AppError(
      403,
      `Your ${billing.limits!.name} plan allows ${billing.limits!.maxDevices} signed-in device(s). Sign out of another device in Account.`,
    );
  }
}

export function isSubscriptionEnforced(): boolean {
  return env.ENFORCE_SUBSCRIPTION;
}

export async function getPlaybackLimit(
  userId: string,
  role: string,
): Promise<number> {
  if (role === "admin" || !env.ENFORCE_SUBSCRIPTION) return 1;

  const billing = await getBilling(userId);
  if (billing.status !== "active" || !billing.limits) {
    throw new AppError(402, "An active plan is required to watch");
  }

  return billing.limits.maxStreams;
}
