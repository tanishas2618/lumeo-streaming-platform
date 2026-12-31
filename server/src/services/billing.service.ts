import mongoose from "mongoose";
import crypto from "node:crypto";
import Stripe from "stripe";
import { env } from "../config/env";
import { Payment, Subscription, WebhookEvent } from "../models/Billing";
import { Session } from "../models/Session";
import { User } from "../models/User";
import { AppError } from "../utils/AppError";
import { sendMail } from "./mailer";
import { PERIOD_DAYS, PLANS, type PlanId } from "./plans";

let stripeTestClient: Stripe | null = null;

export function setStripeClientForTests(client: Stripe | null) {
  stripeTestClient = client;
}

function getStripe(): Stripe {
  if (stripeTestClient) return stripeTestClient;
  if (!env.STRIPE_ENABLED || !env.STRIPE_SECRET_KEY) {
    throw new AppError(503, "Stripe Test Mode is not configured");
  }
  if (!env.STRIPE_SECRET_KEY.startsWith("sk_test_")) {
    throw new AppError(503, "Only Stripe Test Mode is permitted");
  }
  return new Stripe(env.STRIPE_SECRET_KEY);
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

  const stripe = getStripe();

  const payment = await Payment.create({
    user: userId,
    plan,
    amountPaise,
    provider: "stripe_test",
  });

  try {
    const checkout = await stripe.checkout.sessions.create({
      mode: "payment",
      client_reference_id: String(payment._id),
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "inr",
            unit_amount: amountPaise,
            product_data: {
              name: `Lumeo ${PLANS[plan].name} Plan`,
            },
          },
        },
      ],
      metadata: {
        paymentId: String(payment._id),
        userId,
        plan,
      },
      success_url: `${env.CLIENT_URL}/billing?checkout=success`,
      cancel_url: `${env.CLIENT_URL}/billing?checkout=cancelled`,
    });

    if (!checkout.url) throw new Error("Stripe did not return a checkout URL");

    await Payment.updateOne(
      { _id: payment._id },
      { stripeCheckoutSessionId: checkout.id },
    );

    return {
      url: checkout.url,
      sessionId: checkout.id,
      amountPaise,
      currency: "INR",
      plan,
      mockMode: false,
    };
  } catch {
    await Payment.updateOne(
      { _id: payment._id, status: "created" },
      { status: "failed" },
    );
    throw new AppError(502, "Could not start Stripe Checkout");
  }
}

async function applyPaid(
  filter: Record<string, unknown>,
  paymentReference: string,
  providerField: "stripePaymentIntentId" | "razorpayPaymentId",
) {
  const session = await mongoose.startSession();
  let result: { payment: any; end: Date; user: any } | null = null;

  try {
    await session.withTransaction(async () => {
      const payment = await Payment.findOneAndUpdate(
        { ...filter, status: { $ne: "paid" } },
        {
          status: "paid",
          [providerField]: paymentReference,
        },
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
    "razorpayPaymentId",
  );

  return getBilling(userId);
}

/** Legacy browser signature verification is intentionally disabled. */
export async function verifyPayment(
  _userId: string,
  _input: { orderId: string; paymentId: string; signature: string },
) {
  throw new AppError(410, "Browser payment verification is no longer supported. Use Stripe Checkout.");
}

export async function handleWebhook(
  raw: Buffer,
  signature: string | undefined,
  _legacyEventId?: string,
) {
  if (!env.STRIPE_WEBHOOK_SECRET) {
    throw new AppError(503, "Stripe webhook is not configured");
  }

  if (!signature) throw new AppError(400, "Missing Stripe signature");

  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(
      raw,
      signature,
      env.STRIPE_WEBHOOK_SECRET,
    );
  } catch {
    throw new AppError(400, "Invalid Stripe webhook signature");
  }

  const sessionObject = event.data.object;
  const session =
    sessionObject.object === "checkout.session"
      ? (sessionObject as Stripe.Checkout.Session)
      : null;

  if (!session) return { duplicate: false, ignored: true };

  const dbSession = await mongoose.startSession();
  let paidResult: { payment: any; end: Date; user: any } | null = null;

  try {
    await dbSession.withTransaction(async () => {
      paidResult = null;

      await WebhookEvent.create([{ eventId: event.id }], {
        session: dbSession,
      });

      if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
        const paymentId = session.metadata?.paymentId;
        const userId = session.metadata?.userId;
        const plan = session.metadata?.plan;

        if (
          session.mode !== "payment" ||
          session.payment_status !== "paid" ||
          !paymentId ||
          !userId ||
          !plan ||
          session.currency !== "inr"
        ) {
          return;
        }

        const payment = await Payment.findOne({
          _id: paymentId,
          user: userId,
          plan,
          provider: "stripe_test",
          stripeCheckoutSessionId: session.id,
          amountPaise: session.amount_total,
          status: { $ne: "paid" },
        }).session(dbSession);

        if (!payment) return;

        const updated = await Payment.findOneAndUpdate(
          { _id: payment._id, status: { $ne: "paid" } },
          {
            status: "paid",
            stripePaymentIntentId:
              typeof session.payment_intent === "string"
                ? session.payment_intent
                : session.payment_intent?.id,
          },
          { returnDocument: "after", session: dbSession },
        );

        if (!updated) return;

        const end = new Date(Date.now() + PERIOD_DAYS * 86_400_000);

        await Subscription.findOneAndUpdate(
          { user: updated.user },
          {
            plan: updated.plan,
            currentPeriodEnd: end,
            cancelAtPeriodEnd: false,
            $unset: { pendingPlan: 1 },
          },
          { upsert: true, session: dbSession },
        );

        const user = await User.findById(updated.user).session(dbSession);
        paidResult = { payment: updated, end, user };
      }

      if (
        event.type === "checkout.session.expired" ||
        event.type === "checkout.session.async_payment_failed"
      ) {
        await Payment.updateOne(
          {
            stripeCheckoutSessionId: session.id,
            provider: "stripe_test",
            status: "created",
          },
          { status: "failed" },
          { session: dbSession },
        );
      }
    });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) {
      return { duplicate: true };
    }
    throw err;
  } finally {
    await dbSession.endSession();
  }

  const completed = paidResult as {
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
