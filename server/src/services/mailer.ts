import nodemailer, { type Transporter } from "nodemailer";
import { env } from "../config/env";

export type Mail = { to: string; subject: string; text: string };

/** In tests, emails are collected here instead of being sent. */
export const outbox: Mail[] = [];

let transporter: Transporter | undefined;

/** Never throws: a failed email must not break the request that triggered it. */
export async function sendMail(mail: Mail): Promise<void> {
  try {
    if (env.NODE_ENV === "test") {
      outbox.push(mail);
      return;
    }
    if (!env.SMTP_HOST) {
      console.log(`[email not sent: SMTP is not configured] to=${mail.to} subject="${mail.subject}"`);
      return;
    }
    const port = Number(env.SMTP_PORT) || 587;
    transporter ??= nodemailer.createTransport({
      host: env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    });
    let lastError: unknown;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        await transporter.sendMail({ from: env.EMAIL_FROM || "Lumeo <no-reply@lumeo.local>", ...mail });
        return;
      } catch (err) {
        lastError = err;
        if (attempt < 3) {
          await new Promise((resolve) => setTimeout(resolve, attempt * 500));
        }
      }
    }
    console.error("Email failed after 3 attempts:", lastError instanceof Error ? lastError.message : lastError);
  } catch (err) {
    console.error("Email failed:", err instanceof Error ? err.message : err);
  }
}
