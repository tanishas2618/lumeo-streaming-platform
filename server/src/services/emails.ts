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
