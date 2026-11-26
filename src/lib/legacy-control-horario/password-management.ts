import "server-only";

import { createHash, createHmac, randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";

import { assertControlHorarioSharedMutationCompatible } from "@/lib/control-horario/connection";
import { assertLoginAllowed, recordLoginAttempt } from "@/lib/login-attempts";
import { getPrisma } from "@/lib/prisma";
import { verifyLegacyPassword } from "./credentials";

const recoveryCooldownMs = 5 * 60_000;
const recoveryLifetimeMs = 20 * 60_000;
const transactionOptions = { timeout: 15_000 };

export function historicalPasswordWritesEnabled() {
  return process.env.CONTROL_HORARIO_PASSWORD_WRITE_CONTRACT === "laravel-bcrypt-2y-cost12"
    && Boolean(process.env.NEXTAUTH_SECRET?.trim());
}

function assertPasswordWritesEnabled() {
  if (!historicalPasswordWritesEnabled()) throw new Error("PASSWORD_WRITES_DISABLED");
  assertControlHorarioSharedMutationCompatible();
}

export async function hashHistoricalPassword(password: string) {
  // PHP bcrypt accepts at most 72 bytes. Reject rather than truncate.
  if (password.length < 12 || Buffer.byteLength(password, "utf8") > 72 || password.includes("\0")) {
    throw new Error("INVALID_NEW_PASSWORD");
  }
  return (await bcrypt.hash(password, 12)).replace(/^\$2b\$/, "$2y$");
}

function digest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function credentialVersion(legacyUserId: string, hash: string) {
  const secret = process.env.NEXTAUTH_SECRET?.trim();
  if (!secret) throw new Error("NEXTAUTH_SECRET_REQUIRED");
  return createHmac("sha256", secret)
    .update(JSON.stringify(["password-recovery-v1", legacyUserId, hash])).digest("hex");
}

async function lockHistoricalAccount(tx: Prisma.TransactionClient, userId: string) {
  await tx.$queryRaw`SELECT id FROM calendar_users WHERE id = ${userId} FOR UPDATE`;
  const user = await tx.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, accessStatus: true, credentialAuthority: true, legacyIdentity: true },
  });
  const identity = user?.legacyIdentity;
  if (!user || !user.email || user.accessStatus === "SUSPENDED" ||
      user.credentialAuthority !== "CONTROL_HORARIO" || identity?.source !== "control_horario" ||
      !/^[1-9]\d{0,19}$/.test(identity.legacyUserId) || BigInt(identity.legacyUserId) > 18_446_744_073_709_551_615n) {
    return null;
  }
  const rows = await tx.$queryRaw<{ password: string; email: string }[]>`
    SELECT password, email FROM users WHERE id = ${identity.legacyUserId} AND is_active = 1 FOR UPDATE
  `;
  const legacy = rows[0];
  if (rows.length !== 1 || typeof legacy.password !== "string" ||
      !/^\$2[by]\$(0[4-9]|1[0-4])\$[./A-Za-z0-9]{53}$/.test(legacy.password)) {
    return null;
  }
  return { userId: user.id, legacyUserId: identity.legacyUserId, email: legacy.email, hash: legacy.password };
}

async function replacePassword(
  tx: Prisma.TransactionClient,
  account: NonNullable<Awaited<ReturnType<typeof lockHistoricalAccount>>>,
  newHash: string,
  action: "CHANGE_HISTORICAL_PASSWORD" | "RECOVER_HISTORICAL_PASSWORD",
) {
  const changed = await tx.$executeRaw`
    UPDATE users SET password = ${newHash}, must_change_password = 0, updated_at = CURRENT_TIMESTAMP
    WHERE id = ${account.legacyUserId} AND is_active = 1 AND BINARY password = ${account.hash}
  `;
  if (changed !== 1) throw new Error("PASSWORD_STATE_CHANGED");
  await tx.passwordRecovery.deleteMany({ where: { userId: account.userId } });
  await tx.auditLog.create({
    data: { actorId: action === "CHANGE_HISTORICAL_PASSWORD" ? account.userId : null,
      entityType: "User", entityId: account.userId, action },
  });
}

export async function changeHistoricalPassword(userId: string, email: string, current: string, password: string) {
  assertPasswordWritesEnabled();
  const attemptKey = `change:${digest(email.trim().toLowerCase())}`;
  if ((await assertLoginAllowed(attemptKey)).locked) return false;
  // A wrong current password must not pay the cost of generating a new hash.
  const changed = await getPrisma().$transaction(async (tx) => {
    const account = await lockHistoricalAccount(tx, userId);
    if (!account || !await verifyLegacyPassword(account.hash, current)) return false;
    await replacePassword(tx, account, await hashHistoricalPassword(password), "CHANGE_HISTORICAL_PASSWORD");
    return true;
  }, transactionOptions);
  if (!changed) await recordLoginAttempt(attemptKey, false);
  return changed;
}

export async function issueHistoricalRecovery(email: string) {
  assertPasswordWritesEnabled();
  const prisma = getPrisma();
  const user = await prisma.user.findUnique({
    where: { email }, select: { id: true, credentialAuthority: true },
  });
  if (user?.credentialAuthority !== "CONTROL_HORARIO") return null;

  return prisma.$transaction(async (tx) => {
    const account = await lockHistoricalAccount(tx, user.id);
    // Laravel's current address is authoritative. Reject stale local aliases.
    if (!account || account.email.trim().toLowerCase() !== email) return null;
    const now = new Date();
    const previous = await tx.passwordRecovery.findUnique({ where: { userId: user.id } });
    if (previous && now.getTime() - previous.issuedAt.getTime() < recoveryCooldownMs) return null;
    const token = randomBytes(32).toString("base64url");
    const data = {
      tokenDigest: digest(token),
      credentialVersion: credentialVersion(account.legacyUserId, account.hash),
      legacyUserId: account.legacyUserId,
      issuedAt: now,
      expiresAt: new Date(now.getTime() + recoveryLifetimeMs),
    };
    await tx.passwordRecovery.upsert({
      where: { userId: user.id }, update: data, create: { userId: user.id, ...data },
    });
    return { token, email: account.email };
  }, transactionOptions);
}

export async function redeemHistoricalRecovery(token: string, password: string) {
  assertPasswordWritesEnabled();
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return false;
  const prisma = getPrisma();
  const tokenDigest = digest(token);
  const candidate = await prisma.passwordRecovery.findUnique({ where: { tokenDigest }, select: { userId: true } });
  if (!candidate) return false;

  return prisma.$transaction(async (tx) => {
    const account = await lockHistoricalAccount(tx, candidate.userId);
    if (!account) return false;
    const grant = await tx.passwordRecovery.findUnique({ where: { userId: account.userId } });
    if (!grant || grant.tokenDigest !== tokenDigest || grant.expiresAt <= new Date() ||
        grant.legacyUserId !== account.legacyUserId ||
        grant.credentialVersion !== credentialVersion(account.legacyUserId, account.hash)) return false;
    await replacePassword(tx, account, await hashHistoricalPassword(password), "RECOVER_HISTORICAL_PASSWORD");
    return true;
  }, transactionOptions);
}
