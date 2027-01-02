import { Schema, model } from "mongoose";
import { cleanJSON } from "./plugins";

const planEnum = ["basic", "standard", "premium"];

const subscriptionSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    plan: { type: String, enum: planEnum, required: true },
    currentPeriodEnd: { type: Date, required: true },
    cancelAtPeriodEnd: { type: Boolean, default: false },
    pendingPlan: { type: String, enum: planEnum },
  },
  { timestamps: true },
);

export const Subscription = model("Subscription", subscriptionSchema);

const paymentSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    plan: { type: String, enum: planEnum, required: true },
    amountPaise: { type: Number, required: true },

    // Razorpay order and payment references (also used by older records).
    razorpayOrderId: { type: String, sparse: true, unique: true },
    razorpayPaymentId: { type: String },

    // Stripe fields, kept so earlier Stripe test payments stay readable.
    provider: {
      type: String,
      enum: ["mock", "stripe_test", "razorpay_test", "razorpay_legacy"],
      default: "razorpay_legacy",
    },
    stripeCheckoutSessionId: { type: String, sparse: true, unique: true },
    stripePaymentIntentId: { type: String },

    status: {
      type: String,
      enum: ["created", "paid", "failed"],
      default: "created",
    },
  },
  { timestamps: true },
);

paymentSchema.index({ user: 1, createdAt: -1 });
paymentSchema.index({ status: 1, createdAt: -1 });

cleanJSON(paymentSchema);

export const Payment = model("Payment", paymentSchema);

/** One row per processed webhook event; unique ID makes processing idempotent. */
const webhookEventSchema = new Schema({
  eventId: { type: String, required: true, unique: true },
  createdAt: {
    type: Date,
    default: Date.now,
    expires: 60 * 60 * 24 * 30,
  },
});

export const WebhookEvent = model("WebhookEvent", webhookEventSchema);
