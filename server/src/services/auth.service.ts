import bcrypt from "bcryptjs";
import { env } from "../config/env";
import { Profile } from "../models/Profile";
import { Session } from "../models/Session";
import { User } from "../models/User";
import { AppError } from "../utils/AppError";
import { parseDevice } from "../utils/device";
import { hashToken, newRefreshToken, signAccessToken } from "../utils/token";
import * as emails from "./emails";
import * as security from "./security.service";

export type RequestMeta = { userAgent?: string; ip?: string };
type AuthUser = { id: string; role: "user" | "admin" };

const BCRYPT_COST = 12;
let dummyHash: Promise<string> | undefined;

async function startSession(user: AuthUser, meta: RequestMeta) {
  const refresh = newRefreshToken();
  const device = parseDevice(meta.userAgent);
  const session = await Session.create({
    user: user.id,
    refreshTokenHash: hashToken(refresh),
    userAgent: meta.userAgent?.slice(0, 300),
    deviceLabel: device.label,
    deviceKey: device.key,
    ip: meta.ip,
    expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86_400_000),
  });
  const access = signAccessToken({ sub: user.id, sid: session.id, role: user.role });
  return { access, refresh };
}

export async function register(input: { name: string; email: string; password: string }, meta: RequestMeta) {
  const email = input.email.toLowerCase();
  if (await User.exists({ email })) throw new AppError(409, "An account with this email already exists");

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_COST);
  const user = await User.create({ name: input.name, email, passwordHash });
  await Profile.create({ user: user._id, name: input.name.split(/\s+/)[0].slice(0, 30) });

  const verificationToken = newRefreshToken();
  user.emailVerificationTokenHash = hashToken(verificationToken);
  user.emailVerificationExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  await user.save();
  void emails.sendEmailVerification(user, verificationToken);

  await security.recordSuccess({ email, userId: user.id, ip: meta.ip, userAgent: meta.userAgent, device: parseDevice(meta.userAgent) }, { suspicious: false });
  void emails.sendWelcome(user);
  return { user, tokens: await startSession(user, meta) };
}

export async function login(input: { email: string; password: string }, meta: RequestMeta) {
  const email = input.email.toLowerCase();
  const device = parseDevice(meta.userAgent);
  const user = await User.findOne({ email }).select("+passwordHash");
  // Compare against a dummy hash for unknown emails so timing does not reveal which emails exist.
  dummyHash ??= bcrypt.hash("not-a-real-password", BCRYPT_COST);
  const ok = await bcrypt.compare(input.password, user?.passwordHash ?? (await dummyHash));
  if (!user || !ok) {
    await security.recordFailure({ email, userId: user?.id, ip: meta.ip, userAgent: meta.userAgent, device });
    throw new AppError(401, "Invalid email or password");
  }

  const risk = await security.assessLogin(user.id, email, device);
  await security.recordSuccess({ email, userId: user.id, ip: meta.ip, userAgent: meta.userAgent, device }, risk);
  if (risk.suspicious && risk.reason) {
    void emails.sendNewSignIn(user, { device: device.label, ip: meta.ip, at: new Date(), reason: risk.reason });
  }
  return { user, tokens: await startSession(user, meta) };
}

/** Exchanges a refresh token for a new pair. The old refresh token stops working (rotation). */
export async function refresh(token: string | undefined) {
  if (!token) throw new AppError(401, "Authentication required");
  const hash = hashToken(token);
  const session = await Session.findOne({ refreshTokenHash: hash });

  if (!session) {
    // A previously used token was replayed: assume theft and end that session.
    await Session.updateOne({ previousRefreshTokenHash: hash, revokedAt: { $exists: false } }, { revokedAt: new Date() });
    throw new AppError(401, "Session expired. Please sign in again.");
  }
  if (session.revokedAt || session.expiresAt < new Date()) throw new AppError(401, "Session expired. Please sign in again.");

  const user = await User.findById(session.user);
  if (!user) throw new AppError(401, "Session expired. Please sign in again.");

  const newRefresh = newRefreshToken();
  session.previousRefreshTokenHash = hash;
  session.refreshTokenHash = hashToken(newRefresh);
  session.lastUsedAt = new Date();
  await session.save();

  const access = signAccessToken({ sub: user.id, sid: session.id, role: user.role });
  return { user, tokens: { access, refresh: newRefresh } };
}

export async function logout(sessionId: string) {
  await Session.updateOne({ _id: sessionId }, { revokedAt: new Date() });
}

export async function getUser(userId: string) {
  const user = await User.findById(userId);
  if (!user) throw new AppError(401, "Authentication required");
  return user;
}

export async function changePassword(userId: string, sessionId: string, input: { currentPassword: string; newPassword: string }) {
  const user = await User.findById(userId).select("+passwordHash");
  if (!user) throw new AppError(401, "Authentication required");
  if (!(await bcrypt.compare(input.currentPassword, user.passwordHash))) {
    throw new AppError(400, "Validation failed", { currentPassword: "Current password is incorrect" });
  }
  if (input.currentPassword === input.newPassword) {
    throw new AppError(400, "Validation failed", { newPassword: "Choose a password you have not used just now" });
  }
  user.passwordHash = await bcrypt.hash(input.newPassword, BCRYPT_COST);
  await user.save();
  // Everyone else is signed out; the device that made the change stays signed in.
  await Session.updateMany({ user: userId, _id: { $ne: sessionId }, revokedAt: { $exists: false } }, { revokedAt: new Date() });
  void emails.sendPasswordChanged(user);
}

/** Sends a reset link without revealing whether the email exists. */
export async function requestPasswordReset(emailInput: string) {
  const email = emailInput.toLowerCase();
  const user = await User.findOne({ email });

  if (!user) return;

  const token = newRefreshToken();
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

  await User.updateOne(
    { _id: user._id },
    {
      $set: {
        passwordResetTokenHash: hashToken(token),
        passwordResetExpiresAt: expiresAt,
      },
    },
  );

  void emails.sendPasswordReset(user, token);
}

/** Consumes the reset token atomically and signs out every device. */
export async function resetPassword(token: string, newPassword: string) {
  const tokenHash = hashToken(token);
  const now = new Date();

  const user = await User.findOne({
    passwordResetTokenHash: tokenHash,
    passwordResetExpiresAt: { $gt: now },
  });

  if (!user) throw new AppError(400, "This password reset link is invalid or expired.");

  const passwordHash = await bcrypt.hash(newPassword, BCRYPT_COST);

  const result = await User.updateOne(
    {
      _id: user._id,
      passwordResetTokenHash: tokenHash,
      passwordResetExpiresAt: { $gt: new Date() },
    },
    {
      $set: { passwordHash },
      $unset: {
        passwordResetTokenHash: 1,
        passwordResetExpiresAt: 1,
      },
    },
  );

  if (result.modifiedCount !== 1) {
    throw new AppError(400, "This password reset link is invalid or expired.");
  }

  await Session.updateMany(
    { user: user._id, revokedAt: { $exists: false } },
    { $set: { revokedAt: new Date() } },
  );

  void emails.sendPasswordChanged(user);
}

/** Verifies an email using a single-use, expiring token. */
export async function verifyEmail(token: string) {
  const tokenHash = hashToken(token);

  const result = await User.updateOne(
    {
      emailVerificationTokenHash: tokenHash,
      emailVerificationExpiresAt: { $gt: new Date() },
      emailVerified: false,
    },
    {
      $set: { emailVerified: true },
      $unset: {
        emailVerificationTokenHash: 1,
        emailVerificationExpiresAt: 1,
      },
    },
  );

  if (result.modifiedCount !== 1) {
    throw new AppError(400, "This verification link is invalid, expired, or already used.");
  }
}

/** Resends verification without revealing whether an account exists. */
export async function resendVerification(emailInput: string) {
  const email = emailInput.toLowerCase();
  const user = await User.findOne({ email });

  if (!user || user.emailVerified) return;

  const token = newRefreshToken();

  const result = await User.updateOne(
    { _id: user._id, emailVerified: false },
    {
      $set: {
        emailVerificationTokenHash: hashToken(token),
        emailVerificationExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    },
  );

  if (result.modifiedCount !== 1) return;

  void emails.sendEmailVerification(user, token);
}
