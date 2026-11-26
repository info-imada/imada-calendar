import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  class AmbiguousLegacyEmailError extends Error {
    readonly code = "LEGACY_USER_EMAIL_AMBIGUOUS";
  }
  const transaction = {
    user: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    legacyIdentity: { findUnique: vi.fn(), create: vi.fn() },
    userCredential: { create: vi.fn() },
    userRoleAssignment: { upsert: vi.fn() },
    auditLog: { create: vi.fn() },
  };
  return {
    AmbiguousLegacyEmailError,
    transaction,
    getLegacyActivationRole: vi.fn(),
    findLegacyUserByEmail: vi.fn(),
    assertLoginAllowed: vi.fn(),
    recordLoginAttempt: vi.fn(),
    verifyPassword: vi.fn(),
    prisma: {
      $transaction: vi.fn((callback: (tx: typeof transaction) => unknown) => callback(transaction)),
    },
  };
});

vi.mock("@prisma/client", () => ({
  AccessStatus: { PENDING: "PENDING", SUSPENDED: "SUSPENDED" },
  ScopeType: { GLOBAL: "GLOBAL" },
}));
vi.mock("@/lib/legacy-control-horario/activation", () => ({ getLegacyActivationRole: mocks.getLegacyActivationRole }));
vi.mock("@/lib/legacy-control-horario/reader", () => ({
  CONTROL_HORARIO_SOURCE: "control_horario",
  LegacyUserEmailAmbiguousError: mocks.AmbiguousLegacyEmailError,
  findLegacyUserByEmail: mocks.findLegacyUserByEmail,
}));
vi.mock("@/lib/login-attempts", () => ({
  assertLoginAllowed: mocks.assertLoginAllowed,
  recordLoginAttempt: mocks.recordLoginAttempt,
}));
vi.mock("@/lib/legacy-control-horario/credentials", () => ({
  verifyLegacyPassword: mocks.verifyPassword,
}));
vi.mock("@/lib/prisma", () => ({ getPrisma: () => mocks.prisma }));

import { activateLegacyAccount } from "@/app/actions/legacy-activation";

describe("legacy account activation identity resolution", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.assertLoginAllowed.mockResolvedValue({ locked: false });
    mocks.recordLoginAttempt.mockResolvedValue(undefined);
    mocks.findLegacyUserByEmail.mockRejectedValue(new mocks.AmbiguousLegacyEmailError());
    mocks.transaction.user.findUnique.mockResolvedValue(null);
    mocks.transaction.legacyIdentity.findUnique.mockResolvedValue(null);
    mocks.transaction.user.create.mockResolvedValue({ id: "calendar-user-1" });
    mocks.transaction.legacyIdentity.create.mockResolvedValue({});
    mocks.transaction.userCredential.create.mockResolvedValue({});
    mocks.transaction.auditLog.create.mockResolvedValue({});
    mocks.getLegacyActivationRole.mockReturnValue({
      legacyRoleKey: "tecnico",
      requestedRoleKey: "TECNICO",
    });
  });

  it("returns a generic credential failure and never creates a Calendar identity for an ambiguous email", async () => {
    await expect(activateLegacyAccount({ email: "ana@example.com", password: "secret" }))
      .resolves.toEqual({ success: false, errorCode: "INVALID_CREDENTIALS" });

    expect(mocks.recordLoginAttempt).toHaveBeenCalledWith("ana@example.com", false);
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
  });

  it("rejects invalid credentials and inactive legacy users without provisioning Calendar access", async () => {
    mocks.findLegacyUserByEmail.mockResolvedValue({
      id: "42", name: "Ana", email: "ana@example.com", passwordHash: "legacy-hash",
      isActive: true, timezone: "America/Panama", roles: ["tecnico"],
    });
    mocks.verifyPassword.mockResolvedValue(false);

    await expect(activateLegacyAccount({ email: "ana@example.com", password: "bad-password" }))
      .resolves.toEqual({ success: false, errorCode: "INVALID_CREDENTIALS" });
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled();

    vi.clearAllMocks();
    mocks.assertLoginAllowed.mockResolvedValue({ locked: false });
    mocks.findLegacyUserByEmail.mockResolvedValue({
      id: "42", name: "Ana", email: "ana@example.com", passwordHash: "legacy-hash",
      isActive: false, timezone: "America/Panama", roles: ["tecnico"],
    });
    mocks.recordLoginAttempt.mockResolvedValue(undefined);

    await expect(activateLegacyAccount({ email: "ana@example.com", password: "correct-password" }))
      .resolves.toEqual({ success: false, errorCode: "INVALID_CREDENTIALS" });
    expect(mocks.verifyPassword).not.toHaveBeenCalled();
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
  });

  it("links the verified legacy account without creating a second credential", async () => {
    mocks.findLegacyUserByEmail.mockResolvedValue({
      id: "42", name: "Ana", email: "ana@example.com", passwordHash: "$2y$legacy-hash",
      isActive: true, timezone: "America/Panama", roles: ["tecnico"],
    });
    mocks.verifyPassword.mockResolvedValue(true);

    await expect(activateLegacyAccount({ email: "ana@example.com", password: "verified-password" }))
      .resolves.toEqual({ success: true });

    expect(mocks.verifyPassword).toHaveBeenCalledWith("$2y$legacy-hash", "verified-password");
    expect(mocks.transaction.userCredential.create).not.toHaveBeenCalled();
    expect(mocks.transaction.user.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ accessStatus: "PENDING" }),
    });
  });

  it("records a requested legacy admin role without creating a privileged Calendar assignment", async () => {
    mocks.findLegacyUserByEmail.mockResolvedValue({
      id: "42", name: "Ana", email: "ana@example.com", passwordHash: "legacy-hash",
      isActive: true, timezone: "America/Panama", roles: ["admin"],
    });
    mocks.verifyPassword.mockResolvedValue(true);
    mocks.getLegacyActivationRole.mockReturnValue({
      legacyRoleKey: "admin",
      requestedRoleKey: "ADMIN",
    });

    await expect(activateLegacyAccount({ email: "ana@example.com", password: "verified-password" }))
      .resolves.toEqual({ success: true });

    expect(mocks.transaction.userRoleAssignment.upsert).not.toHaveBeenCalled();
    expect(mocks.transaction.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        metadata: expect.objectContaining({ legacyRoleKey: "admin", requestedRoleKey: "ADMIN" }),
      }),
    }));
  });
});
