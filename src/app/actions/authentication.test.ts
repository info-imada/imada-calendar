import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  appendAuditLog: vi.fn(),
  getCurrentUser: vi.fn(),
  hashPassword: vi.fn(),
  updateCredential: vi.fn(),
  changeNative: vi.fn(),
}));

vi.mock("@/lib/audit", () => ({ appendAuditLog: mocks.appendAuditLog }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock("@/lib/security/password-recovery", () => ({ changeNativePassword: mocks.changeNative }));
vi.mock("@/lib/password", () => ({ hashPassword: mocks.hashPassword }));
vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({ userCredential: { update: mocks.updateCredential } }),
}));

import { changePassword } from "@/app/actions/authentication";

describe("changePassword", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.changeNative.mockResolvedValue({ success: true });
    mocks.hashPassword.mockResolvedValue("calendar-hash");
    mocks.updateCredential.mockResolvedValue({});
    mocks.appendAuditLog.mockResolvedValue(undefined);
  });

  it("requires verified setup before using a local hash for a historical identity", async () => {
    mocks.getCurrentUser.mockResolvedValue({
      id: "calendar-user-1",
      credential: { mustChangePassword: true, passwordHash: "current-hash" },
      credentialAuthority: "CONTROL_HORARIO",
      legacyIdentity: { id: "legacy-identity-1", source: "control_horario" },
    });

    await expect(changePassword({
      password: "a-new-password-123",
      confirmPassword: "a-new-password-123",
    })).resolves.toEqual({
      success: false,
      errorCode: "IMADA_PASSWORD_SETUP_REQUIRED",
    });

    expect(mocks.hashPassword).not.toHaveBeenCalled();
    expect(mocks.updateCredential).not.toHaveBeenCalled();
    expect(mocks.appendAuditLog).not.toHaveBeenCalled();
  });

  it("updates an enrolled historical user's IMADA credential using its current password", async () => {
    mocks.getCurrentUser.mockResolvedValue({
      id: "linked-user", credentialAuthority: "CONTROL_HORARIO", legacyIdentity: { source: "control_horario" },
      credential: { independentSince: new Date(), mustChangePassword: false, passwordHash: "imada-hash" },
    });
    await expect(changePassword({ password: "a-new-password-123", confirmPassword: "a-new-password-123", currentPassword: "previous-imada" }))
      .resolves.toEqual({ success: true });
    expect(mocks.changeNative).toHaveBeenCalledWith("linked-user", "imada-hash", "a-new-password-123", "previous-imada");
  });

  it("continues changing the local password for a native Calendar account", async () => {
    mocks.getCurrentUser.mockResolvedValue({
      id: "calendar-user-2",
      credential: { mustChangePassword: true, passwordHash: "current-hash" },
      credentialAuthority: "NATIVE",
      legacyIdentity: null,
    });

    await expect(changePassword({
      password: "a-new-password-123",
      confirmPassword: "a-new-password-123",
    })).resolves.toEqual({ success: true });

    expect(mocks.changeNative).toHaveBeenCalledWith("calendar-user-2", "current-hash", "a-new-password-123", undefined);
  });

  it.each(["CURRENT_PASSWORD_REQUIRED", "CURRENT_PASSWORD_INVALID", "TOO_MANY_ATTEMPTS"] as const)("returns the native %s error for inline feedback", async (errorCode) => {
    mocks.getCurrentUser.mockResolvedValue({ id: "native", credentialAuthority: "NATIVE", legacyIdentity: null,
      credential: { mustChangePassword: false, passwordHash: "current-hash" } });
    mocks.changeNative.mockResolvedValue({ success: false, errorCode });
    await expect(changePassword({ password: "a-new-password-123", confirmPassword: "a-new-password-123", currentPassword: "old-password" }))
      .resolves.toEqual({ success: false, errorCode });
    expect(mocks.changeNative).toHaveBeenCalledWith("native", "current-hash", "a-new-password-123", "old-password");
  });
});
