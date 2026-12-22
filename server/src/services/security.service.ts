import { LoginEvent } from "../models/LoginEvent";
import type { DeviceInfo } from "../utils/device";

const FAILED_ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const FAILED_ATTEMPT_LIMIT = 5;

export type Risk = { suspicious: boolean; reason?: "new_device" | "after_failed_attempts" };

/**
 * Decides whether a successful sign-in looks unusual:
 *  - new_device: the user has signed in before, but never from this browser/OS combination.
 *    (A user's very first sign-in is never flagged.)
 *  - after_failed_attempts: 5 or more failed attempts for this email in the last 15 minutes.
 */
export async function assessLogin(userId: string, email: string, device: DeviceInfo): Promise<Risk> {
  const [anyPrevious, knownDevice, recentFailures] = await Promise.all([
    LoginEvent.exists({ user: userId, success: true }),
    LoginEvent.exists({ user: userId, success: true, deviceKey: device.key }),
    LoginEvent.countDocuments({ email, success: false, createdAt: { $gt: new Date(Date.now() - FAILED_ATTEMPT_WINDOW_MS) } }),
  ]);
  if (anyPrevious && !knownDevice) return { suspicious: true, reason: "new_device" };
  if (recentFailures >= FAILED_ATTEMPT_LIMIT) return { suspicious: true, reason: "after_failed_attempts" };
  return { suspicious: false };
}

type EventInput = { email: string; userId?: string; ip?: string; userAgent?: string; device: DeviceInfo };

export const recordSuccess = (e: EventInput, risk: Risk) =>
  LoginEvent.create({ user: e.userId, email: e.email, success: true, suspicious: risk.suspicious, reason: risk.reason, ip: e.ip, userAgent: e.userAgent?.slice(0, 300), deviceKey: e.device.key });

export const recordFailure = (e: EventInput) =>
  LoginEvent.create({ user: e.userId, email: e.email, success: false, reason: "bad_credentials", ip: e.ip, userAgent: e.userAgent?.slice(0, 300), deviceKey: e.device.key });
