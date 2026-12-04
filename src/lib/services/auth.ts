import bcrypt from "bcryptjs";
import { z } from "zod";
import { db } from "@/lib/db/prisma";
import { ApiError } from "@/lib/http/errors";
import { generateToken, hashToken } from "@/lib/auth/tokens";
import { queueEmail } from "@/lib/email/send";
import { templates } from "@/lib/email/templates";
import { appUrl } from "@/lib/request";

export const passwordSchema = z
  .string()
  .min(10, "Use at least 10 characters.")
  .max(128)
  .refine((v) => /[A-Za-z]/.test(v) && /[0-9]/.test(v), "Include at least one letter and one number.");

export const emailSchema = z.string().trim().email().max(254).transform((v) => v.toLowerCase());

export const hashPassword = (password: string) => bcrypt.hash(password, 12);
export const verifyPassword = (password: string, hash: string) => bcrypt.compare(password, hash);

const HOUR = 3_600_000;

async function issueToken(userId: string, purpose: "EMAIL_VERIFICATION" | "PASSWORD_RESET", ttlMs: number) {
  // Invalidate earlier unused tokens of the same purpose.
  await db.authToken.updateMany({ where: { userId, purpose, usedAt: null }, data: { usedAt: new Date() } });
  const token = generateToken();
  await db.authToken.create({ data: { userId, purpose, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + ttlMs) } });
  return token;
}

export async function sendVerificationEmail(user: { id: string; name: string; email: string }) {
  const token = await issueToken(user.id, "EMAIL_VERIFICATION", 24 * HOUR);
  await queueEmail({ to: user.email, template: "verify-email", content: templates.verifyEmail({ name: user.name, url: appUrl(`/verify-email?token=${token}`) }) });
}

/** Consumes a single-use token; returns the user id. */
async function consumeToken(token: string, purpose: "EMAIL_VERIFICATION" | "PASSWORD_RESET") {
  const record = await db.authToken.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!record || record.purpose !== purpose || record.usedAt || record.expiresAt < new Date()) {
    throw new ApiError(400, "This link is invalid or has expired. Please request a new one.");
  }
  const claimed = await db.authToken.updateMany({ where: { id: record.id, usedAt: null }, data: { usedAt: new Date() } });
  if (claimed.count !== 1) throw new ApiError(400, "This link has already been used.");
  return record.userId;
}

export async function verifyEmailToken(token: string) {
  const userId = await consumeToken(token, "EMAIL_VERIFICATION");
  await db.user.update({ where: { id: userId }, data: { emailVerifiedAt: new Date() } });
  return userId;
}

export async function requestPasswordReset(email: string) {
  const user = await db.user.findUnique({ where: { email } });
  // Never reveal whether an account exists.
  if (!user || user.status !== "ACTIVE") return;
  const token = await issueToken(user.id, "PASSWORD_RESET", HOUR);
  await queueEmail({ to: user.email, template: "password-reset", content: templates.passwordReset({ name: user.name, url: appUrl(`/reset-password?token=${token}`) }) });
}

export async function resetPassword(token: string, password: string) {
  const userId = await consumeToken(token, "PASSWORD_RESET");
  const user = await db.user.update({
    where: { id: userId },
    // A successful reset proves control of the mailbox.
    data: { passwordHash: await hashPassword(password), emailVerifiedAt: new Date() },
  });
  await db.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  await queueEmail({ to: user.email, template: "password-changed", content: templates.passwordChanged({ name: user.name }) });
}

export async function changePassword(userId: string, currentPassword: string, newPassword: string, keepSessionId: string) {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  if (!(await verifyPassword(currentPassword, user.passwordHash))) throw new ApiError(400, "Your current password is incorrect.");
  if (currentPassword === newPassword) throw new ApiError(400, "Choose a password different from your current one.");
  await db.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(newPassword) } });
  await db.session.updateMany({ where: { userId, revokedAt: null, id: { not: keepSessionId } }, data: { revokedAt: new Date() } });
  await queueEmail({ to: user.email, template: "password-changed", content: templates.passwordChanged({ name: user.name }) });
}
