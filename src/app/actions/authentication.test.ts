import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  appendAuditLog: vi.fn(),
  getCurrentUser: vi.fn(),
  hashPassword: vi.fn(),
  updateCredential: vi.fn(),
}));

vi.mock("@/lib/audit", () => ({ appendAuditLog: mocks.appendAuditLog }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock("@/lib/password", () => ({ hashPassword: mocks.hashPassword }));
vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({ userCredential: { update: mocks.updateCredential } }),
}));

import { changePassword } from "@/app/actions/authentication";

describe("changePassword", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.hashPassword.mockResolvedValue("calendar-hash");
    mocks.updateCredential.mockResolvedValue({});
    mocks.appendAuditLog.mockResolvedValue(undefined);
  });

  it("does not create a second password for a linked legacy identity", async () => {
    mocks.getCurrentUser.mockResolvedValue({
      id: "calendar-user-1",
      credential: { mustChangePassword: true },
      credentialAuthority: "CONTROL_HORARIO",
      legacyIdentity: { id: "legacy-identity-1" },
    });

    await expect(changePassword({
      password: "a-new-password-123",
      confirmPassword: "a-new-password-123",
    })).resolves.toEqual({
      success: false,
      errorCode: "LEGACY_PASSWORD_MANAGED_EXTERNALLY",
    });

    expect(mocks.hashPassword).not.toHaveBeenCalled();
    expect(mocks.updateCredential).not.toHaveBeenCalled();
    expect(mocks.appendAuditLog).not.toHaveBeenCalled();
  });

  it("continues changing the local password for a native Calendar account", async () => {
    mocks.getCurrentUser.mockResolvedValue({
      id: "calendar-user-2",
      credential: { mustChangePassword: true },
      credentialAuthority: "NATIVE",
      legacyIdentity: null,
    });

    await expect(changePassword({
      password: "a-new-password-123",
      confirmPassword: "a-new-password-123",
    })).resolves.toEqual({ success: true });

    expect(mocks.hashPassword).toHaveBeenCalledWith("a-new-password-123");
    expect(mocks.updateCredential).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: "calendar-user-2" },
      data: expect.objectContaining({ passwordHash: "calendar-hash", mustChangePassword: false }),
    }));
    expect(mocks.appendAuditLog).toHaveBeenCalledWith(expect.objectContaining({
      actorId: "calendar-user-2",
      action: "CHANGE_PASSWORD",
    }));
  });
});
