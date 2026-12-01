import "server-only";

import { createHash, randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";

import { issueHistoricalRecovery, redeemHistoricalRecovery } from "@/lib/legacy-control-horario/password-management";
import { hashPassword, verifyPassword } from "@/lib/password";
import { getLockoutState, lockoutDurationMs } from "@/lib/login-attempts";
import { hasImadaCredentialAuthority } from "@/lib/credential-authority/policy";
import { getPrisma } from "@/lib/prisma";
import { nativeCredentialVersion } from "./credential-binding";
import { passwordChangeInputSchema } from "@/lib/validations/authentication";

const transactionOptions = { timeout: 15_000 };
const cooldownMs = 5 * 60_000;
const lifetimeMs = 20 * 60_000;
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const digest = (token: string) => createHash("sha256").update(token).digest("hex");

async function lockNativeAccount(tx: Prisma.TransactionClient, userId: string) {
  await tx.$queryRaw`SELECT id FROM calendar_users WHERE id = ${userId} FOR UPDATE`;
  // Also serialize with administrative resets, which update the credential row.
  await tx.$queryRaw`SELECT userId FROM calendar_user_credentials WHERE userId = ${userId} FOR UPDATE`;
  const account = await tx.user.findUnique({
    where: { id: userId }, include: { credential: true, legacyIdentity: true },
  });
  if (!account?.email || account.accessStatus === "SUSPENDED" ||
      !hasImadaCredentialAuthority(account) || !account.credential) return null;
  return { userId: account.id, email: account.email, hash: account.credential.passwordHash, mustChangePassword: account.credential.mustChangePassword };
}

function version(account: NonNullable<Awaited<ReturnType<typeof lockNativeAccount>>>) {
  return nativeCredentialVersion(account.userId, account.email, account.hash, process.env.NEXTAUTH_SECRET?.trim() ?? "");
}

async function replaceNativePassword(
  tx: Prisma.TransactionClient,
  userId: string,
  password: string,
  action: "CHANGE_PASSWORD" | "RECOVER_PASSWORD",
) {
  await tx.userCredential.update({ where: { userId }, data: {
    passwordHash: await hashPassword(password), mustChangePassword: false, changedAt: new Date(),
  } });
  await tx.passwordRecovery.deleteMany({ where: { userId } });
  await tx.auditLog.create({ data: {
    actorId: action === "CHANGE_PASSWORD" ? userId : null,
    entityType: "UserCredential", entityId: userId, action,
  } });
}

/** Keep historical credentials behind their original write contract. */
export async function issuePasswordRecovery(email: string) {
  const normalized = email.trim().toLowerCase();
  const prisma = getPrisma();
  const user = await prisma.user.findUnique({ where: { email: normalized }, select: { id: true, credentialAuthority: true } });
  if (user?.credentialAuthority === "CONTROL_HORARIO") return issueHistoricalRecovery(normalized);
  if (user?.credentialAuthority !== "NATIVE" && user?.credentialAuthority !== "IMADA_MIGRATED") return null;
  return prisma.$transaction(async (tx) => {
    const account = await lockNativeAccount(tx, user.id);
    if (!account || account.email.trim().toLowerCase() !== normalized) return null;
    const credentialVersion = version(account);
    const now = new Date();
    const previous = await tx.passwordRecovery.findUnique({ where: { userId: user.id } });
    // A reset changes the credential version: its welcome link must replace an
    // unusable earlier token even during the public-request cooldown.
    if (previous?.credentialVersion === credentialVersion && now.getTime() - previous.issuedAt.getTime() < cooldownMs) return null;
    const token = randomBytes(32).toString("base64url");
    const data = {
      tokenDigest: digest(token), credentialVersion,
      // Existing NOT NULL column; the namespace cannot match a Laravel numeric ID.
      legacyUserId: `native:${user.id}`, issuedAt: now, expiresAt: new Date(now.getTime() + lifetimeMs),
    };
    await tx.passwordRecovery.upsert({ where: { userId: user.id }, update: data, create: { userId: user.id, ...data } });
    return { token, email: account.email };
  }, transactionOptions);
}

export async function redeemPasswordRecovery(token: string, password: string) {
  if (!tokenPattern.test(token) || !passwordChangeInputSchema.safeParse({ password, confirmPassword: password }).success) return false;
  const prisma = getPrisma();
  const tokenDigest = digest(token);
  const candidate = await prisma.passwordRecovery.findUnique({ where: { tokenDigest }, select: { userId: true, legacyUserId: true } });
  if (!candidate) return false;
  if (!candidate.legacyUserId.startsWith("native:")) return redeemHistoricalRecovery(token, password);
  return prisma.$transaction(async (tx) => {
    const account = await lockNativeAccount(tx, candidate.userId);
    if (!account) return false;
    const grant = await tx.passwordRecovery.findUnique({ where: { userId: account.userId } });
    if (!grant || grant.tokenDigest !== tokenDigest || grant.expiresAt <= new Date() ||
        grant.legacyUserId !== `native:${account.userId}` || grant.credentialVersion !== version(account)) return false;
    await replaceNativePassword(tx, account.userId, password, "RECOVER_PASSWORD");
    return true;
  }, transactionOptions);
}

export type NativePasswordChangeResult =
  | { success: true }
  | { success: false; errorCode?: "CURRENT_PASSWORD_REQUIRED" | "CURRENT_PASSWORD_INVALID" | "TOO_MANY_ATTEMPTS" };

export async function changeNativePassword(userId: string, authenticatedHash: string, password: string, currentPassword?: string): Promise<NativePasswordChangeResult> {
  if (!passwordChangeInputSchema.safeParse({ password, confirmPassword: password }).success) return { success: false };
  const attemptKey = `change:native:${digest(userId)}`;
  return getPrisma().$transaction<NativePasswordChangeResult>(async (tx) => {
    const account = await lockNativeAccount(tx, userId);
    if (!account || account.hash !== authenticatedHash) return { success: false };
    // Count and record failures while holding the same account lock. Concurrent
    // requests cannot each spend a password guess from one stale counter.
    const attempts = await tx.loginAttempt.findMany({
      where: { email: attemptKey, succeeded: false, attemptedAt: { gte: new Date(Date.now() - lockoutDurationMs) } },
      orderBy: { attemptedAt: "asc" }, select: { attemptedAt: true },
    });
    if (getLockoutState(attempts.map(({ attemptedAt }) => attemptedAt)).locked) return { success: false, errorCode: "TOO_MANY_ATTEMPTS" };
    if (!account.mustChangePassword) {
      if (!currentPassword) return { success: false, errorCode: "CURRENT_PASSWORD_REQUIRED" };
      if (currentPassword.length > 128 || !await verifyPassword(account.hash, currentPassword)) {
        await tx.loginAttempt.create({ data: { email: attemptKey, succeeded: false } });
        return { success: false, errorCode: "CURRENT_PASSWORD_INVALID" };
      }
    }
    await replaceNativePassword(tx, account.userId, password, "CHANGE_PASSWORD");
    await tx.loginAttempt.create({ data: { email: attemptKey, succeeded: true } });
    await tx.loginAttempt.deleteMany({ where: { email: attemptKey, succeeded: false } });
    return { success: true };
  }, transactionOptions);
}
