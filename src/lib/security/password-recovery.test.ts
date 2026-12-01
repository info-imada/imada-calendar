import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findUser: vi.fn(), lock: vi.fn(), findGrant: vi.fn(), saveGrant: vi.fn(),
  deleteGrant: vi.fn(), updateCredential: vi.fn(), audit: vi.fn(), hash: vi.fn(),
  findLegacy: vi.fn(), upsertCredential: vi.fn(), failedAttempts: vi.fn(), attempt: vi.fn(), clearAttempts: vi.fn(), verify: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({
  user: { findUnique: mocks.findUser }, passwordRecovery: { findUnique: mocks.findGrant },
  $transaction: async (run: (tx: unknown) => Promise<unknown>) => run({
    $queryRaw: mocks.lock, user: { findUnique: mocks.findUser },
    passwordRecovery: { findUnique: mocks.findGrant, upsert: mocks.saveGrant, deleteMany: mocks.deleteGrant },
    userCredential: { update: mocks.updateCredential, upsert: mocks.upsertCredential }, auditLog: { create: mocks.audit },
    loginAttempt: { findMany: mocks.failedAttempts, create: mocks.attempt, deleteMany: mocks.clearAttempts },
  }),
}) }));
vi.mock("@/lib/password", () => ({ hashPassword: mocks.hash, verifyPassword: mocks.verify }));
vi.mock("@/lib/legacy-control-horario/reader", () => ({ findLegacyUserByEmail: mocks.findLegacy }));

import { changeNativePassword, issuePasswordRecovery, redeemPasswordRecovery } from "./password-recovery";

const native = {
  id: "native-user", email: "native@example.test", accessStatus: "ACTIVE",
  credentialAuthority: "NATIVE", legacyIdentity: null,
  credential: { passwordHash: "original-hash", mustChangePassword: true },
};
const password = "new-password-12345";

describe("native recovery using the existing PasswordRecovery model", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("NEXTAUTH_SECRET", "synthetic-recovery-secret");
    vi.stubEnv("CONTROL_HORARIO_PASSWORD_WRITE_CONTRACT", "");
    mocks.findUser.mockResolvedValue(structuredClone(native));
    mocks.hash.mockResolvedValue("rotated-hash");
    mocks.findGrant.mockResolvedValue(null);
    mocks.failedAttempts.mockResolvedValue([]);
    mocks.verify.mockResolvedValue(true);
  });
  afterEach(() => vi.unstubAllEnvs());

  async function issue() {
    const recovery = await issuePasswordRecovery(native.email);
    expect(recovery).toMatchObject({ email: native.email });
    return recovery!;
  }

  it("issues native recovery with historical writes disabled, storing only a digest and credential binding", async () => {
    const recovery = await issue();
    expect(recovery.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const saved = mocks.saveGrant.mock.calls[0][0].create;
    expect(saved).toMatchObject({ userId: native.id, legacyUserId: `native:${native.id}`,
      tokenDigest: createHash("sha256").update(recovery.token).digest("hex"),
      credentialVersion: expect.stringMatching(/^[a-f0-9]{64}$/),
    });
    expect(saved.expiresAt.getTime() - saved.issuedAt.getTime()).toBe(20 * 60_000);
    expect(JSON.stringify(saved)).not.toContain(recovery.token);
    expect(JSON.stringify(saved)).not.toContain(native.credential.passwordHash);
    expect(mocks.findLegacy).not.toHaveBeenCalled();
    expect(mocks.lock.mock.calls.every(([sql]) => !sql.join("").includes("FROM users "))).toBe(true);
  });

  it("retains cooldown for an unchanged credential but allows welcome/reset after hash rotation", async () => {
    await issue();
    const grant = mocks.saveGrant.mock.calls[0][0].create;
    mocks.findGrant.mockResolvedValue(grant);
    await expect(issuePasswordRecovery(native.email)).resolves.toBeNull();
    mocks.findUser.mockResolvedValue({ ...native, credential: { passwordHash: "admin-reset-hash" } });
    await expect(issuePasswordRecovery(native.email)).resolves.toMatchObject({ email: native.email });
  });

  it.each([
    { ...native, accessStatus: "SUSPENDED" },
    { ...native, credentialAuthority: "UNCLASSIFIED" },
    { ...native, legacyIdentity: { id: "bridge" } },
    { ...native, credential: null },
    null,
  ])("fails closed for an ineligible account %#", async (user) => {
    mocks.findUser.mockResolvedValue(user);
    await expect(issuePasswordRecovery(native.email)).resolves.toBeNull();
    expect(mocks.saveGrant).not.toHaveBeenCalled();
  });

  it("redeems once, clears forced change and writes the audit in the same transaction", async () => {
    const recovery = await issue();
    const grant = mocks.saveGrant.mock.calls[0][0].create;
    mocks.findGrant.mockResolvedValue(grant);
    mocks.deleteGrant.mockImplementation(async () => { mocks.findGrant.mockResolvedValue(null); });
    await expect(redeemPasswordRecovery(recovery.token, password)).resolves.toBe(true);
    expect(mocks.updateCredential).toHaveBeenCalledWith({ where: { userId: native.id },
      data: { passwordHash: "rotated-hash", mustChangePassword: false, changedAt: expect.any(Date) } });
    expect(mocks.audit).toHaveBeenCalledWith({ data: { actorId: null, entityType: "UserCredential",
      entityId: native.id, action: "RECOVER_PASSWORD" } });
    await expect(redeemPasswordRecovery(recovery.token, password)).resolves.toBe(false);
    expect(mocks.updateCredential).toHaveBeenCalledOnce();
    expect(mocks.upsertCredential).not.toHaveBeenCalled();
  });

  it.each(["expired", "hash", "email", "authority", "namespace", "digest"])("rejects stale or cross-authority grants: %s", async (change) => {
    const recovery = await issue();
    const grant = { ...mocks.saveGrant.mock.calls[0][0].create };
    if (change === "expired") grant.expiresAt = new Date(0);
    if (change === "namespace") grant.legacyUserId = "42";
    if (change === "digest") grant.tokenDigest = "0".repeat(64);
    if (change === "hash") mocks.findUser.mockResolvedValue({ ...native, credential: { passwordHash: "other" } });
    if (change === "email") mocks.findUser.mockResolvedValue({ ...native, email: "other@example.test" });
    if (change === "authority") mocks.findUser.mockResolvedValue({ ...native, credentialAuthority: "UNCLASSIFIED" });
    mocks.findGrant.mockResolvedValue(grant);
    mocks.findGrant.mockResolvedValueOnce(mocks.saveGrant.mock.calls[0][0].create);
    await expect(redeemPasswordRecovery(recovery.token, password)).resolves.toBe(false);
    expect(mocks.updateCredential).not.toHaveBeenCalled();
  });

  it("does not select the historical writer for a native token after authority changes", async () => {
    const recovery = await issue();
    mocks.findGrant.mockResolvedValue(mocks.saveGrant.mock.calls[0][0].create);
    mocks.findUser.mockResolvedValue({ ...native, credentialAuthority: "CONTROL_HORARIO" });
    await expect(redeemPasswordRecovery(recovery.token, password)).resolves.toBe(false);
    expect(mocks.upsertCredential).not.toHaveBeenCalled();
  });

  it("enrolls a matched historical identity into IMADA using an expiring single-use grant", async () => {
    mocks.findUser.mockResolvedValue({ ...native, credentialAuthority: "CONTROL_HORARIO", legacyIdentity: {
      id: "bridge", source: "control_horario", legacyUserId: "42", legacyEmail: native.email,
    } });
    mocks.findLegacy.mockResolvedValue({ id: "42", isActive: true, passwordHash: "php-hash" });
    const recovery = await issue();
    mocks.findGrant.mockResolvedValue(mocks.saveGrant.mock.calls[0][0].create);
    await expect(redeemPasswordRecovery(recovery.token, password)).resolves.toBe(true);
    expect(mocks.upsertCredential).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ independentSince: expect.any(Date), passwordHash: "rotated-hash" }),
    }));
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: "ESTABLISH_IMADA_PASSWORD" }) }));
  });

  it("ignores a PHP-targeted grant even when the legacy password write flag is on", async () => {
    vi.stubEnv("CONTROL_HORARIO_PASSWORD_WRITE_CONTRACT", "laravel-bcrypt-2y-cost12");
    mocks.findGrant.mockResolvedValue({ userId: native.id, legacyUserId: "42" });
    await expect(redeemPasswordRecovery("h".repeat(43), password)).resolves.toBe(false);
    expect(mocks.upsertCredential).not.toHaveBeenCalled();
    expect(mocks.updateCredential).not.toHaveBeenCalled();
  });

  it("rejects malformed input before touching storage", async () => {
    await expect(redeemPasswordRecovery("invalid", password)).resolves.toBe(false);
    await expect(redeemPasswordRecovery("a".repeat(43), "short")).resolves.toBe(false);
    expect(mocks.findGrant).not.toHaveBeenCalled();
  });

  it("changes native credentials only if the authenticated hash is still current", async () => {
    await expect(changeNativePassword(native.id, "stale-hash", password)).resolves.toEqual({ success: false });
    expect(mocks.updateCredential).not.toHaveBeenCalled();
    await expect(changeNativePassword(native.id, native.credential.passwordHash, password)).resolves.toEqual({ success: true });
    expect(mocks.deleteGrant).toHaveBeenCalledWith({ where: { userId: native.id } });
    expect(mocks.audit).toHaveBeenCalledWith({ data: { actorId: native.id, entityType: "UserCredential",
      entityId: native.id, action: "CHANGE_PASSWORD" } });
  });

  it("requires and verifies the current password after the first mandatory change", async () => {
    mocks.findUser.mockResolvedValue({ ...native, credential: { ...native.credential, mustChangePassword: false } });
    await expect(changeNativePassword(native.id, native.credential.passwordHash, password)).resolves.toEqual({ success: false, errorCode: "CURRENT_PASSWORD_REQUIRED" });
    expect(mocks.hash).not.toHaveBeenCalled();
    mocks.verify.mockResolvedValueOnce(false);
    await expect(changeNativePassword(native.id, native.credential.passwordHash, password, "wrong-current")).resolves.toEqual({ success: false, errorCode: "CURRENT_PASSWORD_INVALID" });
    expect(mocks.attempt).toHaveBeenCalledWith({ data: { email: expect.stringMatching(/^change:native:/), succeeded: false } });
    expect(mocks.hash).not.toHaveBeenCalled();
    await expect(changeNativePassword(native.id, native.credential.passwordHash, password, "correct-current")).resolves.toEqual({ success: true });
    expect(mocks.verify).toHaveBeenLastCalledWith("original-hash", "correct-current");
    expect(mocks.attempt).toHaveBeenLastCalledWith({ data: { email: expect.any(String), succeeded: true } });
  });

  it("rejects a locked change before verifying or generating a password hash", async () => {
    mocks.failedAttempts.mockResolvedValue(Array.from({ length: 5 }, () => ({ attemptedAt: new Date() })));
    await expect(changeNativePassword(native.id, native.credential.passwordHash, password, "current")).resolves.toEqual({ success: false, errorCode: "TOO_MANY_ATTEMPTS" });
    expect(mocks.hash).not.toHaveBeenCalled();
    expect(mocks.verify).not.toHaveBeenCalled();
  });
});
