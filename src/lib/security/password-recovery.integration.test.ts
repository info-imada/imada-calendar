import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { CredentialsConfig } from "next-auth/providers/credentials";

import { createAuthOptions } from "@/lib/auth";
import { hashPassword, verifyPassword } from "@/lib/password";
import { getPrisma } from "@/lib/prisma";
import { changeNativePassword, issuePasswordRecovery, redeemPasswordRecovery } from "./password-recovery";

const fixtureUrl = "mysql://fixture:fixture@127.0.0.1:33317/imada_qa_disposable";
const enabled = process.env.IMADA_ISOLATED_DATABASE_QA === "1";
const password = "Native-synthetic-original-123";
const replacement = "Native-synthetic-replacement-123";

describe.skipIf(!enabled)("native recovery in disposable MariaDB only", () => {
  let prisma: ReturnType<typeof getPrisma>;
  let originalHash: string;

  beforeAll(async () => {
    if (process.env.IMADA_ISOLATED_QA !== "1") throw new Error("ISOLATED_OPT_IN_REQUIRED");
    for (const name of ["DATABASE_URL", "DIRECT_DATABASE_URL", "CONTROL_HORARIO_DATABASE_URL", "LEGACY_DATABASE_URL"]) {
      if (process.env[name] !== fixtureUrl) throw new Error("Refusing to use a non-fixture database");
    }
    prisma = getPrisma();
    expect(await prisma.$queryRaw`
      SELECT marker FROM imada_isolated_fixture WHERE marker = 'calendar-isolated-qa-v1' AND DATABASE() = 'imada_qa_disposable'
    `).toEqual([{ marker: "calendar-isolated-qa-v1" }]);
    vi.stubEnv("CONTROL_HORARIO_PASSWORD_WRITE_CONTRACT", "");
    originalHash = await hashPassword(password);
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    if (prisma) await prisma.$disconnect();
  });

  async function account(mustChangePassword = false) {
    return prisma.user.create({ data: {
      email: `native-recovery-${randomUUID()}@example.invalid`, name: "Synthetic Native Recovery",
      accessStatus: "ACTIVE", credentialAuthority: "NATIVE",
      credential: { create: { passwordHash: originalHash, mustChangePassword } },
    } });
  }

  it("serializes issuance and concurrent redemption, writes an audit and revokes the old JWT", async () => {
    const user = await account();
    const role = await prisma.role.findUniqueOrThrow({ where: { key: "TECNICO" } });
    await prisma.userRoleAssignment.create({ data: { userId: user.id, roleId: role.id, scopeType: "GLOBAL", scopeKey: "GLOBAL", createdById: user.id } });
    const options = createAuthOptions();
    const provider = options.providers[0] as CredentialsConfig & { options: { authorize: CredentialsConfig["authorize"] } };
    const login = await provider.options.authorize({ email: user.email!, password }, {});
    const jwt = options.callbacks!.jwt!;
    const evaluate = () => jwt({ token: { sub: user.id, credentialBinding: login?.credentialBinding } } as Parameters<typeof jwt>[0]);
    await expect(evaluate()).resolves.toMatchObject({ accessDecision: "ACTIVE" });
    const issued = await Promise.all([issuePasswordRecovery(user.email!), issuePasswordRecovery(user.email!)]);
    expect(issued.filter(Boolean)).toHaveLength(1);
    const recovery = issued.find(Boolean)!;
    const stored = await prisma.passwordRecovery.findUniqueOrThrow({ where: { userId: user.id } });
    expect(stored.legacyUserId).toBe(`native:${user.id}`);
    expect(stored.tokenDigest).not.toBe(recovery.token);
    const redeemed = await Promise.all([
      redeemPasswordRecovery(recovery.token, replacement), redeemPasswordRecovery(recovery.token, replacement),
    ]);
    expect(redeemed.sort()).toEqual([false, true]);
    expect(await prisma.passwordRecovery.count({ where: { userId: user.id } })).toBe(0);
    const credential = await prisma.userCredential.findUniqueOrThrow({ where: { userId: user.id } });
    expect(await verifyPassword(credential.passwordHash, replacement)).toBe(true);
    expect(credential.mustChangePassword).toBe(false);
    expect(await prisma.auditLog.count({ where: { entityId: user.id, action: "RECOVER_PASSWORD" } })).toBe(1);
    await expect(evaluate()).resolves.toMatchObject({ accessDecision: "DENIED" });
    await expect(provider.options.authorize({ email: user.email!, password }, {})).resolves.toBeNull();
    await expect(provider.options.authorize({ email: user.email!, password: replacement }, {})).resolves.toMatchObject({ id: user.id });
  }, 30_000);

  it("rejects expired and changed-credential grants while allowing an immediate new link after administrative reset", async () => {
    const user = await account();
    const first = await issuePasswordRecovery(user.email!);
    await prisma.passwordRecovery.update({ where: { userId: user.id }, data: { expiresAt: new Date(0) } });
    await expect(redeemPasswordRecovery(first!.token, replacement)).resolves.toBe(false);
    await prisma.userCredential.update({ where: { userId: user.id }, data: { passwordHash: await hashPassword(replacement) } });
    await expect(redeemPasswordRecovery(first!.token, password)).resolves.toBe(false);
    await expect(issuePasswordRecovery(user.email!)).resolves.toMatchObject({ email: user.email });
    await prisma.user.update({ where: { id: user.id }, data: { accessStatus: "SUSPENDED" } });
    await expect(issuePasswordRecovery(user.email!)).resolves.toBeNull();
  }, 20_000);

  it("requires the current password except on first change and blocks after five failures", async () => {
    const user = await account();
    await expect(changeNativePassword(user.id, originalHash, replacement)).resolves.toEqual({ success: false, errorCode: "CURRENT_PASSWORD_REQUIRED" });
    for (let attempt = 0; attempt < 5; attempt++) {
      await expect(changeNativePassword(user.id, originalHash, replacement, "wrong-current")).resolves.toEqual({ success: false, errorCode: "CURRENT_PASSWORD_INVALID" });
    }
    await expect(changeNativePassword(user.id, originalHash, replacement, password)).resolves.toEqual({ success: false, errorCode: "TOO_MANY_ATTEMPTS" });
    expect((await prisma.userCredential.findUniqueOrThrow({ where: { userId: user.id } })).passwordHash).toBe(originalHash);
    const first = await account(true);
    await expect(changeNativePassword(first.id, originalHash, replacement)).resolves.toEqual({ success: true });
    expect(await prisma.auditLog.count({ where: { entityId: first.id, action: "CHANGE_PASSWORD" } })).toBe(1);
    const concurrent = await account();
    const guesses = await Promise.all(Array.from({ length: 6 }, () => changeNativePassword(concurrent.id, originalHash, replacement, "wrong-current")));
    expect(guesses.filter((result) => !result.success && result.errorCode === "CURRENT_PASSWORD_INVALID")).toHaveLength(5);
    expect(guesses.filter((result) => !result.success && result.errorCode === "TOO_MANY_ATTEMPTS")).toHaveLength(1);
  }, 30_000);
});

describe.skipIf(!enabled)("verified historical transfer", () => {
  it("refuses an active PHP account and replaces old credentials only after PHP retirement", async () => {
    if (process.env.IMADA_ISOLATED_QA !== "1" ||
        ["DATABASE_URL", "DIRECT_DATABASE_URL", "CONTROL_HORARIO_DATABASE_URL", "LEGACY_DATABASE_URL"]
          .some(name => process.env[name] !== fixtureUrl)) throw new Error("ISOLATED_OPT_IN_REQUIRED");
    const prisma = getPrisma();
    const { transferHistoricalAccount } = await import("@/lib/credential-authority/transfer");
    expect(await prisma.$queryRaw`SELECT marker FROM imada_isolated_fixture WHERE marker = 'calendar-isolated-qa-v1' AND DATABASE() = 'imada_qa_disposable'`)
      .toEqual([{ marker: "calendar-isolated-qa-v1" }]);
    const email = `cutover-${randomUUID()}@example.invalid`;
    const legacyPassword = await hashPassword(password);
    await prisma.$executeRaw`INSERT INTO users (email, name, password) VALUES (${email}, 'Synthetic transfer', ${legacyPassword})`;
    const [legacy] = await prisma.$queryRaw<{ id: bigint }[]>`SELECT id FROM users WHERE email = ${email}`;
    const role = await prisma.role.findUniqueOrThrow({ where: { key: "TECNICO" } });
    const user = await prisma.user.create({
      data: { email, accessStatus: "ACTIVE", credentialAuthority: "CONTROL_HORARIO",
        legacyIdentity: { create: { source: "control_horario", legacyUserId: legacy.id.toString(), legacyEmail: email } },
        credential: { create: { passwordHash: legacyPassword } },
      },
    });
    await prisma.userRoleAssignment.create({ data: { userId: user.id, roleId: role.id, scopeType: "GLOBAL", scopeKey: "GLOBAL", createdById: user.id } });
    const evidence = { userId: user.id, expectedEmail: email, legacyUserId: legacy.id.toString(),
      operator: "QA Operator", reviewer: "QA Reviewer", retirementReference: "Fixture with retired PHP access" };
    const transfer = () => prisma.$transaction(tx => transferHistoricalAccount(tx, evidence));
    await expect(transfer()).rejects.toThrow("HISTORICAL_ACCESS_STILL_AVAILABLE");
    await prisma.$executeRaw`UPDATE users SET is_active = 0 WHERE id = ${legacy.id}`;
    await prisma.$executeRaw`
      INSERT INTO work_logs (user_id, work_date, timezone, started_at, status, active_key, created_at, updated_at)
      VALUES (${legacy.id}, CURRENT_DATE, 'America/Panama', NOW(), 'in_progress', ${"user:" + legacy.id}, NOW(), NOW())`;
    await expect(transfer()).rejects.toThrow("HISTORICAL_JOURNEY_STILL_ACTIVE");
    await prisma.$executeRaw`UPDATE work_logs SET ended_at = NOW(), status = 'completed', active_key = NULL WHERE user_id = ${legacy.id}`;
    await transfer();
    const account = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, include: { legacyIdentity: true, credential: true } });
    expect(account.credentialAuthority).toBe("IMADA_MIGRATED");
    expect(account.legacyIdentity?.legacyUserId).toBe(legacy.id.toString());
    expect(account.credential?.passwordHash).not.toBe(legacyPassword);
    await expect(transfer()).rejects.toThrow("HISTORICAL_TRANSFER_FORBIDDEN");
    const reset = await issuePasswordRecovery(email);
    expect(reset).not.toBeNull();
    await expect(redeemPasswordRecovery(reset!.token, replacement)).resolves.toBe(true);
    await expect(redeemPasswordRecovery(reset!.token, password)).resolves.toBe(false);
    const options = createAuthOptions();
    const provider = options.providers[0] as CredentialsConfig & { options: { authorize: CredentialsConfig["authorize"] } };
    await expect(provider.options.authorize({ email, password }, {})).resolves.toBeNull();
    await expect(provider.options.authorize({ email, password: replacement }, {})).resolves.toMatchObject({ id: user.id });
    expect(await prisma.$queryRaw`SELECT id FROM work_logs WHERE user_id = ${legacy.id}`).toHaveLength(1);
  }, 30_000);
});
