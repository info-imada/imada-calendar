import "server-only";

import { createHash, randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";

import { findLegacyUserByEmail } from "@/lib/legacy-control-horario/reader";
import { hashPassword, verifyPassword } from "@/lib/password";
import { getLockoutState, lockoutDurationMs } from "@/lib/login-attempts";
import { hasControlHorarioCredentialAuthority, hasIndependentImadaCredential } from "@/lib/credential-authority/policy";
import { getPrisma } from "@/lib/prisma";
import { nativeCredentialVersion } from "./credential-binding";
import { passwordChangeInputSchema } from "@/lib/validations/authentication";

const transactionOptions = { timeout: 15_000 };
const cooldownMs = 5 * 60_000;
const lifetimeMs = 20 * 60_000;
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const digest = (token: string) => createHash("sha256").update(token).digest("hex");

async function lockLocalAccount(tx: Prisma.TransactionClient, userId: string, allowEnrollment = false) {
  await tx.$queryRaw`SELECT id FROM calendar_users WHERE id = ${userId} FOR UPDATE`;
  await tx.$queryRaw`SELECT userId FROM calendar_user_credentials WHERE userId = ${userId} FOR UPDATE`;
  const account = await tx.user.findUnique({
    where: { id: userId }, include: { credential: true, legacyIdentity: true },
  });
  if (!account?.email || account.accessStatus === "SUSPENDED") return null;
  const { email } = account;
  const credential = hasIndependentImadaCredential(account) ? account.credential : null;
  const secret = process.env.NEXTAUTH_SECRET?.trim() ?? "";
  if (credential) {
    return {
      userId, email, credential,
      version: nativeCredentialVersion(userId, email, credential.passwordHash, secret),
    };
  }

  const identity = account.legacyIdentity;
  if (!allowEnrollment || account.accessStatus !== "ACTIVE" || !identity ||
      !hasControlHorarioCredentialAuthority(account) || identity.legacyEmail.trim().toLowerCase() !== email.trim().toLowerCase()) return null;

  // Verify the current address and the stable bridge before sending or consuming an enrollment grant.
  const legacy = await findLegacyUserByEmail(email);
  if (legacy?.id !== identity.legacyUserId || !legacy.isActive || !legacy.passwordHash) return null;
  return {
    userId, email, credential: null,
    version: nativeCredentialVersion(userId, email, JSON.stringify(["enroll", identity.id, legacy.id, legacy.passwordHash]), secret),
  };
}

async function replaceNativePassword(
  tx: Prisma.TransactionClient,
  userId: string,
  password: string,
  action: "CHANGE_PASSWORD" | "RECOVER_PASSWORD" | "ESTABLISH_IMADA_PASSWORD",
) {
  const data = { passwordHash: await hashPassword(password), mustChangePassword: false, changedAt: new Date() };
  if (action === "ESTABLISH_IMADA_PASSWORD") {
    const credential = { ...data, independentSince: data.changedAt };
    await tx.userCredential.upsert({ where: { userId }, create: { userId, ...credential }, update: credential });
  } else {
    await tx.userCredential.update({ where: { userId }, data });
  }
  await tx.passwordRecovery.deleteMany({ where: { userId } });
  await tx.auditLog.create({ data: {
    actorId: action === "CHANGE_PASSWORD" ? userId : null,
    entityType: "UserCredential", entityId: userId, action,
  } });
}

/** Issue only IMADA credentials. The bridge is used to verify first-time enrollment. */
export async function issuePasswordRecovery(email: string) {
  const normalized = email.trim().toLowerCase();
  const prisma = getPrisma();
  const user = await prisma.user.findUnique({ where: { email: normalized }, select: { id: true, credentialAuthority: true } });
  if (!user || user.credentialAuthority === "UNCLASSIFIED") return null;
  return prisma.$transaction(async (tx) => {
    const account = await lockLocalAccount(tx, user.id, true);
    if (!account || account.email.trim().toLowerCase() !== normalized) return null;
    const credentialVersion = account.version;
    const now = new Date();
    const previous = await tx.passwordRecovery.findUnique({ where: { userId: user.id } });
    // A reset changes the credential version: its welcome link must replace an
    // unusable earlier token even during the public-request cooldown.
    if (previous?.credentialVersion === credentialVersion && previous.expiresAt > now && now.getTime() - previous.issuedAt.getTime() < cooldownMs) return null;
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
  if (!candidate?.legacyUserId.startsWith("native:")) return false;
  return prisma.$transaction(async (tx) => {
    const account = await lockLocalAccount(tx, candidate.userId, true);
    if (!account) return false;
    const grant = await tx.passwordRecovery.findUnique({ where: { userId: account.userId } });
    if (!grant || grant.tokenDigest !== tokenDigest || grant.expiresAt <= new Date() ||
        grant.legacyUserId !== `native:${account.userId}` || grant.credentialVersion !== account.version) return false;
    await replaceNativePassword(tx, account.userId, password, account.credential ? "RECOVER_PASSWORD" : "ESTABLISH_IMADA_PASSWORD");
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
    const account = await lockLocalAccount(tx, userId);
    const credential = account?.credential;
    if (!credential || credential.passwordHash !== authenticatedHash) return { success: false };
    // Count and record failures while holding the same account lock. Concurrent
    // requests cannot each spend a password guess from one stale counter.
    const attempts = await tx.loginAttempt.findMany({
      where: { email: attemptKey, succeeded: false, attemptedAt: { gte: new Date(Date.now() - lockoutDurationMs) } },
      orderBy: { attemptedAt: "asc" }, select: { attemptedAt: true },
    });
    if (getLockoutState(attempts.map(({ attemptedAt }) => attemptedAt)).locked) return { success: false, errorCode: "TOO_MANY_ATTEMPTS" };
    if (!credential.mustChangePassword) {
      if (!currentPassword) return { success: false, errorCode: "CURRENT_PASSWORD_REQUIRED" };
      if (currentPassword.length > 128 || !await verifyPassword(credential.passwordHash, currentPassword)) {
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
