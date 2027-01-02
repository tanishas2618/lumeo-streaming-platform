
import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(5000),
  // Used for CORS and email links, so a trailing slash is removed.
  CLIENT_URL: z.string().url().transform((v) => v.replace(/\/+$/, "")),
  MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
  ACCESS_TOKEN_SECRET: z.string().min(32, "ACCESS_TOKEN_SECRET must be at least 32 characters"),
  ACCESS_TOKEN_TTL_MIN: z.coerce.number().int().positive().default(15),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  VIDEO_DIR: z.string().default("storage/videos"),

  MAILEROO_SENDING_KEY: z.string().optional(),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.string().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  EMAIL_FROM: z.string().optional(),

  IMAGE_DIR: z.string().default("storage/images"),

  R2_ACCOUNT_ID: z.string().optional(),
  R2_ACCESS_KEY_ID: z.string().optional(),
  R2_SECRET_ACCESS_KEY: z.string().optional(),
  R2_VIDEO_BUCKET_NAME: z.string().optional(),
  R2_IMAGE_BUCKET_NAME: z.string().optional(),
  R2_PUBLIC_URL: z.string().url().optional(),
  PUBLIC_API_URL: z.string().url().optional(),

  MAX_VIDEO_MB: z.coerce.number().int().positive().default(500),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),

  GROQ_API_KEY: z.string().optional(),
  GROQ_MODEL: z.string().default("llama-3.3-70b-versatile"),

  // Razorpay Test Mode only. Empty values count as missing.
  RAZORPAY_KEY_ID: z.string().trim().transform((v) => v || undefined).optional(),
  RAZORPAY_KEY_SECRET: z.string().trim().transform((v) => v || undefined).optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().trim().transform((v) => v || undefined).optional(),

  MOCK_PAYMENTS: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),
  // In production, purchases stay off until this is explicitly "true".
  BILLING_PURCHASES_ENABLED: z.enum(["true", "false"]).default(process.env.NODE_ENV === "production" ? "false" : "true").transform((v) => v === "true"),
  // On by default. Tests turn it off unless they are testing access control.
  ENFORCE_SUBSCRIPTION: z.enum(["true", "false"]).default(process.env.NODE_ENV === "test" ? "false" : "true").transform((v) => v === "true"),
}).superRefine((value, ctx) => {
  const check = (ok: unknown, path: string, message: string) => {
    if (!ok) ctx.addIssue({ code: "custom", message, path: [path] });
  };
  const production = value.NODE_ENV === "production";

  check(!value.RAZORPAY_KEY_ID || /^rzp_test_[A-Za-z0-9]+$/.test(value.RAZORPAY_KEY_ID), "RAZORPAY_KEY_ID", "Only Razorpay Test Mode keys (rzp_test_...) are allowed. Live keys are blocked.");
  check(!value.RAZORPAY_WEBHOOK_SECRET || value.RAZORPAY_WEBHOOK_SECRET !== value.RAZORPAY_KEY_SECRET, "RAZORPAY_WEBHOOK_SECRET", "RAZORPAY_WEBHOOK_SECRET must be different from RAZORPAY_KEY_SECRET");

  if (!production) return;

  if (value.BILLING_PURCHASES_ENABLED) {
    for (const name of ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET"] as const) {
      check(value[name], name, `${name} is required while plan purchases are enabled`);
    }
  }
  check(value.ENFORCE_SUBSCRIPTION, "ENFORCE_SUBSCRIPTION", "ENFORCE_SUBSCRIPTION must be true in production");
  check(!value.MOCK_PAYMENTS, "MOCK_PAYMENTS", "MOCK_PAYMENTS must not be true in production");
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid environment variables:");
  for (const issue of parsed.error.issues) {
    console.error(`  - ${issue.path.join(".")}: ${issue.message}`);
  }
  process.exit(1);
}

export const env = parsed.data;
