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
  // Folder (relative to the server folder) that holds video files.
  VIDEO_DIR: z.string().default("storage/videos"),
  // Optional. Without SMTP_HOST, emails are logged to the console instead of sent.
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.string().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  IMAGE_DIR: z.string().default("storage/images"),
  // Optional Cloudflare R2 storage configuration.
  R2_ACCOUNT_ID: z.string().optional(),
  R2_ACCESS_KEY_ID: z.string().optional(),
  R2_SECRET_ACCESS_KEY: z.string().optional(),
  R2_VIDEO_BUCKET_NAME: z.string().optional(),
  R2_IMAGE_BUCKET_NAME: z.string().optional(),
  R2_PUBLIC_URL: z.string().url().optional(),
  PUBLIC_API_URL: z.string().url().optional(),
  MAX_VIDEO_MB: z.coerce.number().int().positive().default(500),
  // Number of reverse proxies in front of the API (1 on most hosts). Needed for correct client IPs and rate limits.
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  GROQ_API_KEY: z.string().optional(),
  GROQ_MODEL: z.string().default("llama-3.3-70b-versatile"),
  RAZORPAY_KEY_ID: z.string().min(1).optional(),
  RAZORPAY_KEY_SECRET: z.string().min(1).optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
  MOCK_PAYMENTS: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),
  BILLING_PURCHASES_ENABLED: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),
  // When "true", watching needs an active plan and respects its device limit.
  ENFORCE_SUBSCRIPTION: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),
    EMAIL_FROM: z.string().optional(),
}).superRefine((value, ctx) => {
  const hasKeyId = Boolean(value.RAZORPAY_KEY_ID);
  const hasSecret = Boolean(value.RAZORPAY_KEY_SECRET);

  if (hasKeyId !== hasSecret) {
    ctx.addIssue({
      code: "custom",
      message: "Both Razorpay Test API keys must be provided together",
      path: ["RAZORPAY_KEY_SECRET"],
    });
  }

  if (hasKeyId && !value.RAZORPAY_KEY_ID!.startsWith("rzp_test_")) {
    ctx.addIssue({
      code: "custom",
      message: "Only Razorpay Test Mode keys are allowed. Live keys are blocked.",
      path: ["RAZORPAY_KEY_ID"],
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
