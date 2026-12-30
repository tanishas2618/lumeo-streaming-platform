import mongoose from "mongoose";
import crypto from "node:crypto";
import { env } from "../config/env";
import { Payment, Subscription, WebhookEvent } from "../models/Billing";
import { Session } from "../models/Session";
import { User } from "../models/User";
import { AppError } from "../utils/AppError";
import { sendMail } from "./mailer";
import { PERIOD_DAYS, PLANS, type PlanId } from "./plans";

/** Replaceable in tests so no real Razorpay call is made. */
export const razorpay = {
  async createOrder(amountPaise: number, receipt: string): Promise<{ id: string }> {
    if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) throw new AppError(503, "Payments are not configured");
    const res = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Basic ${Buffer.from(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`).toString("base64")}` },
      body: JSON.stringify({ amount: amountPaise, currency: "INR", receipt }),
    });
    if (!res.ok) throw new AppError(502, "Could not start the payment");
    return (await res.json()) as { id: string };
  },
};

const hmac = (secret: string, data: string | Buffer) => crypto.createHmac("sha256", secret).update(data).digest("hex");
function safeEqual(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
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

export async function createCheckout(userId: string, plan: PlanId) {
  if (!env.BILLING_PURCHASES_ENABLED) {
    throw new AppError(403, "New plan purchases are currently unavailable");
  }

  const current = await getBilling(userId);
  if (current.status === "active" && PLANS[current.plan as PlanId].pricePaise > PLANS[plan].pricePaise)
    throw new AppError(409, "To move to a cheaper plan, schedule a downgrade instead");
  const amountPaise = PLANS[plan].pricePaise;

  if (env.NODE_ENV === "development" && env.MOCK_PAYMENTS) {
    const orderId = `mock_order_${crypto.randomUUID()}`;
    await Payment.create({ user: userId, plan, amountPaise, razorpayOrderId: orderId });
    return { orderId, amountPaise, currency: "INR", keyId: "mock", plan, mockMode: true };
  }

  const order = await razorpay.createOrder(amountPaise, `u${userId.slice(-6)}-${Date.now()}`);
  await Payment.create({ user: userId, plan, amountPaise, razorpayOrderId: order.id });
  return { orderId: order.id, amountPaise, currency: "INR", keyId: env.RAZORPAY_KEY_ID, plan, mockMode: false };
}

/** Marks the payment paid and starts the subscription. Safe to call twice: only the first call acts. */
async function applyPaid(orderId: string, paymentId: string) {
  const session = await mongoose.startSession();
  let result: {
    payment: any;
    end: Date;
    user: any;
  } | null = null;

  try {
    await session.withTransaction(async () => {
      const payment = await Payment.findOneAndUpdate(
        { razorpayOrderId: orderId, status: { $ne: "paid" } },
        { status: "paid", razorpayPaymentId: paymentId },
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

We received \u20B9${completed.payment.amountPaise / 100} for the ${PLANS[completed.payment.plan as PlanId].name} plan. It is active until ${completed.end.toDateString()}.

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

  const payment = await Payment.findOne({ razorpayOrderId: orderId, user: userId });
  if (!payment) throw new AppError(404, "Order not found");

  if (payment.status === "paid") return getBilling(userId);

  if (outcome === "failure") {
    await Payment.updateOne(
      { _id: payment._id, status: "created" },
      { status: "failed", razorpayPaymentId: `mock_failed_${crypto.randomUUID()}` },
    );
    return getBilling(userId);
  }

  await applyPaid(orderId, `mock_pay_${crypto.randomUUID()}`);
  return getBilling(userId);
}
export async function verifyPayment(userId: string, i: { orderId: string; paymentId: string; signature: string }) {
  if (!env.RAZORPAY_KEY_SECRET) throw new AppError(503, "Payments are not configured");
  if (!safeEqual(hmac(env.RAZORPAY_KEY_SECRET, `${i.orderId}|${i.paymentId}`), i.signature)) throw new AppError(400, "Payment signature is invalid");
  if (!(await Payment.exists({ razorpayOrderId: i.orderId, user: userId }))) throw new AppError(404, "Order not found");
  await applyPaid(i.orderId, i.paymentId);
  return getBilling(userId);
}

export async function handleWebhook(raw: Buffer, signature: string | undefined, eventId: string | undefined) {
  if (!env.RAZORPAY_WEBHOOK_SECRET) throw new AppError(503, "Webhook is not configured");
  if (!signature || !safeEqual(hmac(env.RAZORPAY_WEBHOOK_SECRET, raw), signature)) throw new AppError(400, "Invalid signature");
  if (!eventId) throw new AppError(400, "Missing event id");

  let event: { event: string; payload?: { payment?: { entity?: { id: string; order_id: string } } } };
  try {
    event = JSON.parse(raw.toString("utf8"));
  } catch {
    throw new AppError(400, "Invalid webhook JSON");
  }

  const p = event.payload?.payment?.entity;
  const session = await mongoose.startSession();
  let paidResult: { payment: any; end: Date; user: any } | null = null;
  let failedUser: { email: string; name: string } | null = null;

  try {
    await session.withTransaction(async () => {
      paidResult = null;
      failedUser = null;

      await WebhookEvent.create([{ eventId }], { session });

      if (p && event.event === "payment.captured") {
        const payment = await Payment.findOneAndUpdate(
          { razorpayOrderId: p.order_id, status: { $ne: "paid" } },
          { status: "paid", razorpayPaymentId: p.id },
          { returnDocument: "after", session },
        );

        if (payment) {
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
          paidResult = { payment, end, user };
        }
      }

      if (p && event.event === "payment.failed") {
        const failed = await Payment.findOneAndUpdate(
          { razorpayOrderId: p.order_id, status: "created" },
          { status: "failed", razorpayPaymentId: p.id },
          { session },
        );

        if (failed) {
          const user = await User.findById(failed.user).session(session);
          if (user) failedUser = { email: user.email, name: user.name };
        }
      }
    });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) {
      return { duplicate: true };
    }
    throw err;
  } finally {
    await session.endSession();
  }

  const completedPaid = paidResult as { payment: any; end: Date; user: any } | null;
  const completedFailed = failedUser as { email: string; name: string } | null;

  if (completedPaid?.user) {
    await sendMail({
      to: completedPaid.user.email,
      subject: "Your Lumeo payment was received",
      text: `Hi ${completedPaid.user.name},

We received \u20B9${completedPaid.payment.amountPaise / 100} for the ${PLANS[completedPaid.payment.plan as PlanId].name} plan. It is active until ${completedPaid.end.toDateString()}.

The Lumeo team`,
    });
  }

  if (completedFailed) {
    await sendMail({
      to: completedFailed.email,
      subject: "Your Lumeo payment failed",
      text: `Hi ${completedFailed.name},

Your payment did not go through and you were not charged. You can try again from the Billing page.

The Lumeo team`,
    });
  }

  return { duplicate: false };
}

export async function scheduleDowngrade(userId: string, plan: PlanId) {
  const sub = await Subscription.findOne({ user: userId });
  if (!sub || sub.currentPeriodEnd <= new Date()) throw new AppError(409, "You have no active plan");
  if (PLANS[plan].pricePaise >= PLANS[sub.plan as PlanId].pricePaise) throw new AppError(400, "Choose a cheaper plan to downgrade");
  sub.pendingPlan = plan;
  await sub.save();
  return getBilling(userId);
}

export async function cancel(userId: string) {
  const sub = await Subscription.findOne({ user: userId });
  if (!sub || sub.currentPeriodEnd <= new Date()) throw new AppError(409, "You have no active plan");
  sub.cancelAtPeriodEnd = true;
  sub.pendingPlan = undefined;
  await sub.save();
  return getBilling(userId);
}

export const history = (userId: string) => Payment.find({ user: userId }).sort({ createdAt: -1 }).limit(50);

/** Streaming gate. Only enforced when ENFORCE_SUBSCRIPTION=true. */
export async function assertCanStream(userId: string, role: string) {
  if (!env.ENFORCE_SUBSCRIPTION || role === "admin") return;
  const b = await getBilling(userId);
  if (b.status !== "active") throw new AppError(402, "An active plan is required to watch");
  const devices = await Session.countDocuments({ user: userId, revokedAt: { $exists: false }, expiresAt: { $gt: new Date() } });
  if (devices > b.limits!.maxDevices) throw new AppError(403, `Your ${b.limits!.name} plan allows ${b.limits!.maxDevices} signed-in device(s). Sign out of another device in Account.`);
}
export function isSubscriptionEnforced(): boolean {
  return env.ENFORCE_SUBSCRIPTION;
}

export async function getPlaybackLimit(userId: string, role: string): Promise<number> {
  if (role === "admin" || !env.ENFORCE_SUBSCRIPTION) return 1;

  const billing = await getBilling(userId);

  if (billing.status !== "active" || !billing.limits) {
    throw new AppError(402, "An active plan is required to watch");
  }

  return billing.limits.maxStreams;
}