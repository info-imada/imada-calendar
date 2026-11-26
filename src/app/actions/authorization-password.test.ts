import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const transaction = {
    user: { findUnique: vi.fn() },
    userCredential: { findUnique: vi.fn(), update: vi.fn() },
    auditLog: { create: vi.fn() },
  };
  return {
    transaction,
    getCurrentUser: vi.fn(),
    requireAdministrationAccess: vi.fn(),
    getPrisma: vi.fn(),
    hashPassword: vi.fn(),
    sendEphemeralCredentialEmail: vi.fn(),
    dispatchNotificationIds: vi.fn(),
    revalidatePath: vi.fn(),
  };
});

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock("@/lib/permissions", () => ({
  getEffectivePermissions: vi.fn(),
  requireAdministrationAccess: mocks.requireAdministrationAccess,
}));
vi.mock("@/lib/prisma", () => ({ getPrisma: mocks.getPrisma }));
vi.mock("@/lib/password", () => ({ hashPassword: mocks.hashPassword }));
vi.mock("@/lib/notifications/account-notifications", () => ({
  queueAccountNotification: vi.fn(),
  sendEphemeralCredentialEmail: mocks.sendEphemeralCredentialEmail,
}));
vi.mock("@/lib/notifications/dispatcher", () => ({
  dispatchNotificationIds: mocks.dispatchNotificationIds,
}));

import { resetTemporaryPassword } from "@/app/actions/authorization";

describe("resetTemporaryPassword", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCurrentUser.mockResolvedValue({ id: "admin-user" });
    mocks.requireAdministrationAccess.mockResolvedValue({ can: () => true });
    mocks.getPrisma.mockReturnValue({
      $transaction: (callback: (tx: typeof mocks.transaction) => unknown) => callback(mocks.transaction),
    });
    mocks.transaction.user.findUnique.mockResolvedValue({ legacyIdentity: { id: "legacy-identity-1" } });
    mocks.transaction.userCredential.findUnique.mockResolvedValue({
      userId: "legacy-user",
      mustChangePassword: false,
      changedAt: new Date("2026-01-01T00:00:00Z"),
    });
    mocks.transaction.userCredential.update.mockResolvedValue({});
    mocks.transaction.auditLog.create.mockResolvedValue({});
    mocks.hashPassword.mockResolvedValue("temporary-calendar-hash");
    mocks.sendEphemeralCredentialEmail.mockResolvedValue("SENT");
  });

  it("rejects a reset for a linked legacy identity before changing Calendar credentials", async () => {
    await expect(resetTemporaryPassword({ userId: "cmrl0x4sa000280o3h9q67aaa" }))
      .resolves.toEqual({ success: false, errorCode: "LEGACY_PASSWORD_MANAGED_EXTERNALLY" });

    expect(mocks.transaction.user.findUnique).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "cmrl0x4sa000280o3h9q67aaa" },
    }));
    expect(mocks.transaction.userCredential.update).not.toHaveBeenCalled();
    expect(mocks.transaction.auditLog.create).not.toHaveBeenCalled();
    expect(mocks.sendEphemeralCredentialEmail).not.toHaveBeenCalled();
  });

  it("keeps the temporary reset flow available for native Calendar accounts", async () => {
    mocks.transaction.user.findUnique
      .mockResolvedValueOnce({ credentialAuthority: "NATIVE", legacyIdentity: null })
      .mockResolvedValueOnce({
        id: "native-user",
        email: "native@example.com",
        name: "Native User",
        accessStatus: "ACTIVE",
      });
    mocks.transaction.userCredential.findUnique.mockResolvedValueOnce({
      userId: "native-user",
      mustChangePassword: false,
      changedAt: new Date("2026-01-01T00:00:00Z"),
    });
    mocks.sendEphemeralCredentialEmail.mockResolvedValue("SENT");

    const result = await resetTemporaryPassword({ userId: "cmrl0x4sa000280o3h9q67aaa" });

    expect(result).toMatchObject({ success: true, emailStatus: "SENT" });
    expect(mocks.transaction.userCredential.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: "native-user" },
      data: expect.objectContaining({ mustChangePassword: true }),
    }));
    expect(mocks.sendEphemeralCredentialEmail).toHaveBeenCalledWith(expect.objectContaining({
      kind: "PASSWORD_RESET",
      user: expect.objectContaining({ email: "native@example.com" }),
    }));
  });
});
