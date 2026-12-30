import nodemailer, { type Transporter } from "nodemailer";
import { env } from "../config/env";

export type Mail = { to: string; subject: string; text: string };

/** In tests, emails are collected here instead of being sent. */
export const outbox: Mail[] = [];

let transporter: Transporter | undefined;

function parseSender(value: string) {
  const match = value.match(/^(.*?)\s*<([^<>]+)>$/);
  if (match) {
    return {
      address: match[2].trim(),
      display_name: match[1].trim().replace(/^["']|["']$/g, ""),
    };
  }
  return { address: value.trim() };
}

/** Never throws: a failed email must not break the request that triggered it. */
export async function sendMail(mail: Mail): Promise<void> {
  try {
    if (env.NODE_ENV === "test") {
      outbox.push(mail);
      return;
    }

    // Prefer Maileroo's HTTPS API on hosted environments.
    if (env.MAILEROO_SENDING_KEY) {
      if (!env.EMAIL_FROM) {
        console.error("Maileroo email not sent: EMAIL_FROM is not configured.");
        return;
      }

      const response = await fetch("https://smtp.maileroo.com/api/v2/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.MAILEROO_SENDING_KEY}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          from: parseSender(env.EMAIL_FROM),
          to: [{ address: mail.to }],
          subject: mail.subject,
          plain: mail.text,
        }),
      });

      const result = await response.text();

      if (!response.ok) {
        console.error("Maileroo email request failed:", response.status, result);
        return;
      }

      console.log("Maileroo accepted email request:", response.status);
      return;
    }

    // SMTP fallback for environments without a Maileroo sending key.
    if (!env.SMTP_HOST) {
      console.log(`[email not sent: no email provider configured] to=${mail.to} subject="${mail.subject}"`);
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
        await transporter.sendMail({
          from: env.EMAIL_FROM || "Lumeo <no-reply@lumeo.local>",
          ...mail,
        });
        return;
      } catch (err) {
        lastError = err;
        if (attempt < 3) {
          await new Promise((resolve) => setTimeout(resolve, attempt * 500));
        }
      }
    }

    console.error(
      "Email failed after 3 attempts:",
      lastError instanceof Error ? lastError.message : lastError,
    );
  } catch (err) {
    console.error("Email failed:", err instanceof Error ? err.message : err);
  }
}
