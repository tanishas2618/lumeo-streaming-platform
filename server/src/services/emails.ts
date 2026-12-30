import { sendMail } from "./mailer";

type To = { name: string; email: string };

const footer = "\n\nIf this was not you, sign in to Lumeo, open Account, and sign out of all devices. Then change your password.\n\nThe Lumeo team";

export function sendWelcome(user: To) {
  return sendMail({
    to: user.email,
    subject: "Welcome to Lumeo",
    text: `Hi ${user.name},\n\nYour Lumeo account is ready. Pick a profile and start watching.\n\nThe Lumeo team`,
  });
}

export function sendNewSignIn(user: To, info: { device: string; ip?: string; at: Date; reason: string }) {
  const why = info.reason === "new_device" ? "from a device we have not seen before" : "after several failed attempts";
  return sendMail({
    to: user.email,
    subject: "New sign-in to your Lumeo account",
    text: `Hi ${user.name},\n\nYour account was just signed in to ${why}.\n\nDevice: ${info.device}\nIP address: ${info.ip ?? "unknown"}\nTime: ${info.at.toUTCString()}${footer}`,
  });
}

export function sendPasswordChanged(user: To) {
  return sendMail({
    to: user.email,
    subject: "Your Lumeo password was changed",
    text: `Hi ${user.name},\n\nThe password for your Lumeo account was just changed, and your other devices were signed out.${footer}`,
  });
}

export function sendSignedOutEverywhere(user: To) {
  return sendMail({
    to: user.email,
    subject: "You were signed out of all Lumeo devices",
    text: `Hi ${user.name},\n\nAll devices were signed out of your Lumeo account.${footer}`,
  });
}

export function sendEmailVerification(user: To, token: string) {
  const link = `${process.env.CLIENT_URL || "http://localhost:3000"}/verify-email?token=${encodeURIComponent(token)}`;

  return sendMail({
    to: user.email,
    subject: "Verify your Lumeo email",
    text: `Hi ${user.name},

Please verify your email address by opening this link:

${link}

This link expires in 24 hours. If you did not create a Lumeo account, you can ignore this email.

The Lumeo team`,
  });
}

export function sendPasswordReset(user: To, token: string) {
  const link = `${process.env.CLIENT_URL || "http://localhost:3000"}/reset-password?token=${encodeURIComponent(token)}`;

  return sendMail({
    to: user.email,
    subject: "Reset your Lumeo password",
    text: `Hi ${user.name},

A password reset was requested for your Lumeo account.

To choose a new password, open this link:

${link}

This link expires in 30 minutes and can only be used once. If you did not request this, ignore this email. Your current password will remain unchanged.

The Lumeo team`,
  });
}
