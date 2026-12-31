
import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(5000),
  CLIENT_URL: z.string().url(),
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

  // Stripe Test Mode only. Live secret keys are rejected.
  STRIPE_SECRET_KEY: z.string().min(1).optional(),
  STRIPE_WEBHOOK_SECRET: z.string().min(1).optional(),
  STRIPE_ENABLED: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),

  MOCK_PAYMENTS: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),
  BILLING_PURCHASES_ENABLED: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),
  ENFORCE_SUBSCRIPTION: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),
}).superRefine((value, ctx) => {
  if (value.STRIPE_SECRET_KEY && !value.STRIPE_SECRET_KEY.startsWith("sk_test_")) {
    ctx.addIssue({
      code: "custom",
      message: "Only Stripe Test Mode secret keys are allowed. Live keys are blocked.",
      path: ["STRIPE_SECRET_KEY"],
    });
  }

  if (value.STRIPE_ENABLED && !value.STRIPE_SECRET_KEY) {
    ctx.addIssue({
      code: "custom",
      message: "STRIPE_SECRET_KEY is required when Stripe is enabled",
      path: ["STRIPE_SECRET_KEY"],
    });
  }

  if (value.STRIPE_ENABLED && !value.STRIPE_WEBHOOK_SECRET) {
    ctx.addIssue({
      code: "custom",
      message: "STRIPE_WEBHOOK_SECRET is required when Stripe is enabled",
      path: ["STRIPE_WEBHOOK_SECRET"],
    });
  }

  if (value.NODE_ENV === "production" && value.BILLING_PURCHASES_ENABLED) {
    ctx.addIssue({
      code: "custom",
      message: "Production plan purchases must remain disabled",
      path: ["BILLING_PURCHASES_ENABLED"],
    });
  }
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
