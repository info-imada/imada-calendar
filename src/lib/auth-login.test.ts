import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CredentialsConfig } from "next-auth/providers/credentials";

const mocks = vi.hoisted(() => ({
  assertLoginAllowed: vi.fn(),
  findAuthorizedUser: vi.fn(),
  resolveLegacyAuthentication: vi.fn(),
  recordLoginAttempt: vi.fn(),
  verifyPassword: vi.fn(),
}));

vi.mock("@/lib/login-attempts", () => ({
  assertLoginAllowed: mocks.assertLoginAllowed,
  recordLoginAttempt: mocks.recordLoginAttempt,
}));
vi.mock("@/lib/password", () => ({ verifyPassword: mocks.verifyPassword }));
vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({ user: { findUnique: mocks.findAuthorizedUser } }),
}));
vi.mock("@/lib/legacy-control-horario/credentials", () => ({
  resolveLegacyAuthentication: mocks.resolveLegacyAuthentication,
}));

import { createAuthOptions } from "@/lib/auth";
import { nativeSessionBinding } from "@/lib/security/credential-binding";

function credentialsAuthorize() {
  const provider = createAuthOptions().providers?.find((item) => item.type === "credentials");
  if (!provider || provider.type !== "credentials") throw new Error("Credentials provider unavailable");
  return (provider as CredentialsConfig & {
    options: { authorize: CredentialsConfig["authorize"] };
  }).options.authorize;
}

describe("Credentials sign-in account checks", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("NEXTAUTH_SECRET", "synthetic-unit-test-secret");
    mocks.assertLoginAllowed.mockResolvedValue({ locked: false });
    mocks.recordLoginAttempt.mockResolvedValue(undefined);
    mocks.verifyPassword.mockResolvedValue(true);
    mocks.resolveLegacyAuthentication.mockResolvedValue({ binding: "historic", mustChangePassword: false });
  });

  afterEach(() => vi.unstubAllEnvs());

  it("sanitizes a missing credential authority column without falling back to old credentials", async () => {
    mocks.findAuthorizedUser.mockRejectedValueOnce(Object.assign(new Error("Invalid prisma.user.findUnique(): calendar_users.credentialAuthority SQL detail"), { code: "P2022" }));
    await expect(credentialsAuthorize()({ email: "tech@example.com", password: "password" }, {}))
      .rejects.toThrow("AUTHENTICATION_SCHEMA_UNAVAILABLE");
    expect(mocks.verifyPassword).not.toHaveBeenCalled();
    expect(mocks.resolveLegacyAuthentication).not.toHaveBeenCalled();
    expect(mocks.recordLoginAttempt).not.toHaveBeenCalled();
  });

  it("rejects a linked legacy account that has been deactivated in the source system", async () => {
    mocks.findAuthorizedUser.mockResolvedValue({
      id: "calendar-user-1",
      email: "tech@example.com",
      name: "Technician",
      image: null,
      accessStatus: "ACTIVE",
      credential: { passwordHash: "calendar-hash", mustChangePassword: false },
      credentialAuthority: "CONTROL_HORARIO",
      legacyIdentity: { source: "control_horario", legacyUserId: "42" },
      roleAssignments: [],
    });
    mocks.resolveLegacyAuthentication.mockResolvedValue(null);

    const result = await credentialsAuthorize()({ email: "tech@example.com", password: "password" }, {});
    expect(result).toBeNull();

    expect(mocks.resolveLegacyAuthentication).toHaveBeenCalledWith({ source: "control_horario", legacyUserId: "42" }, expect.any(String), "password");
    expect(mocks.verifyPassword).not.toHaveBeenCalled();
    expect(mocks.recordLoginAttempt).toHaveBeenCalledWith("tech@example.com", false);
  });

  it("keeps native Calendar authentication independent from the legacy database", async () => {
    mocks.findAuthorizedUser.mockResolvedValue({
      id: "calendar-user-2",
      email: "native@example.com",
      name: "Native User",
      image: null,
      accessStatus: "ACTIVE",
      credential: { passwordHash: "calendar-hash", mustChangePassword: false },
      credentialAuthority: "NATIVE",
      legacyIdentity: null,
      roleAssignments: [{ id: "role-assignment" }],
    });

    const result = await credentialsAuthorize()({ email: "native@example.com", password: "password" }, {});
    expect(result).toMatchObject({ id: "calendar-user-2" });

    expect(mocks.resolveLegacyAuthentication).not.toHaveBeenCalled();
    expect(mocks.recordLoginAttempt).toHaveBeenCalledWith("native@example.com", true);
  });

  it("fails closed when the active status of a linked legacy account cannot be checked", async () => {
    mocks.findAuthorizedUser.mockResolvedValue({
      id: "calendar-user-3",
      email: "tech@example.com",
      name: "Technician",
      image: null,
      accessStatus: "ACTIVE",
      credential: { passwordHash: "calendar-hash", mustChangePassword: false },
      credentialAuthority: "CONTROL_HORARIO",
      legacyIdentity: { source: "control_horario", legacyUserId: "43" },
      roleAssignments: [],
    });
    mocks.resolveLegacyAuthentication.mockResolvedValue(null);

    const result = await credentialsAuthorize()({ email: "tech@example.com", password: "password" }, {});
    expect(result).toBeNull();

    expect(mocks.recordLoginAttempt).toHaveBeenCalledWith("tech@example.com", false);
  });
  it("uses only the current legacy password and propagates the forced-change flag", async () => {
    mocks.findAuthorizedUser.mockResolvedValue({
      id: "calendar-user", accessStatus: "ACTIVE", roleAssignments: [],
      credentialAuthority: "CONTROL_HORARIO",
      legacyIdentity: { source: "control_horario", legacyUserId: "42" },
      credential: { passwordHash: "old-calendar-hash" },
    });
    mocks.resolveLegacyAuthentication
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ binding: "historical", mustChangePassword: true });
    const authorize = credentialsAuthorize();
    await expect(authorize({ email: "tech@example.com", password: "old" }, {})).resolves.toBeNull();
    await expect(authorize({ email: "tech@example.com", password: "current" }, {}))
      .resolves.toMatchObject({ mustChangePassword: true, credentialBinding: "historical" });
    expect(mocks.verifyPassword).not.toHaveBeenCalled();
  });

  it("denies existing sessions after a password change, deactivation or unlink", async () => {
    const callback = createAuthOptions().callbacks!.jwt!;
    const account = {
      id: "calendar-user", accessStatus: "ACTIVE", roleAssignments: [{ id: "role" }],
      credentialAuthority: "CONTROL_HORARIO",
      legacyIdentity: { source: "control_horario", legacyUserId: "42" },
      credential: { passwordHash: "old-calendar-hash" },
    };
    const token = { sub: account.id, credentialBinding: "original" };
    const evaluate = () => callback({ token: { ...token } } as Parameters<typeof callback>[0]);
    mocks.findAuthorizedUser.mockResolvedValue(account);
    mocks.resolveLegacyAuthentication.mockResolvedValueOnce({ binding: "original", mustChangePassword: false });
    await expect(evaluate()).resolves.toMatchObject({ accessDecision: "ACTIVE" });
    expect(mocks.findAuthorizedUser).toHaveBeenCalledWith(expect.objectContaining({ where: { id: account.id } }));
    mocks.resolveLegacyAuthentication.mockResolvedValueOnce({ binding: "changed", mustChangePassword: false });
    await expect(evaluate()).resolves.toMatchObject({ accessDecision: "DENIED" });
    mocks.resolveLegacyAuthentication.mockResolvedValueOnce(null);
    await expect(evaluate()).resolves.toMatchObject({ accessDecision: "DENIED" });
    mocks.findAuthorizedUser.mockResolvedValue({ ...account, legacyIdentity: null });
    await expect(evaluate()).resolves.toMatchObject({ accessDecision: "DENIED" });
  });

  it("binds native logins to the current credential and revokes old sessions after a reset", async () => {
    const account = {
      id: "native-session", email: "native@example.test", accessStatus: "ACTIVE",
      credentialAuthority: "NATIVE", legacyIdentity: null, roleAssignments: [{ id: "role" }],
      credential: { passwordHash: "original-hash", mustChangePassword: false },
    };
    mocks.findAuthorizedUser.mockResolvedValue(account);
    const login = await credentialsAuthorize()({ email: account.email, password: "password" }, {});
    const binding = nativeSessionBinding(account.id, account.email, "original-hash", "synthetic-unit-test-secret");
    expect(login).toMatchObject({ credentialBinding: binding });
    expect(binding).not.toContain("original-hash");
    const callbacks = createAuthOptions().callbacks!;
    const evaluate = (credentialBinding = binding) => callbacks.jwt!({ token: { sub: account.id, credentialBinding } } as Parameters<NonNullable<typeof callbacks.jwt>>[0]);
    await expect(evaluate()).resolves.toMatchObject({ accessDecision: "ACTIVE" });
    await expect(evaluate("native-v1")).resolves.toMatchObject({ accessDecision: "DENIED" });
    const session = await callbacks.session!({ session: { user: {} }, token: { sub: account.id, credentialBinding: binding } } as Parameters<NonNullable<typeof callbacks.session>>[0]);
    expect(session).toMatchObject({ user: { passwordManagedExternally: false } });
    mocks.findAuthorizedUser.mockResolvedValue({ ...account, credential: { passwordHash: "reset-hash", mustChangePassword: true } });
    await expect(evaluate()).resolves.toMatchObject({ accessDecision: "DENIED" });
    expect(mocks.resolveLegacyAuthentication).not.toHaveBeenCalled();
  });

  it("uses only IMADA credentials after a verified migration while preserving the linked identity", async () => {
    const account = {
      id: "migrated", email: "migrated@example.test", accessStatus: "ACTIVE",
      credentialAuthority: "IMADA_MIGRATED", legacyIdentity: { source: "control_horario" },
      roleAssignments: [{ id: "role" }], credential: { passwordHash: "new-imada-hash", mustChangePassword: false },
    };
    mocks.findAuthorizedUser.mockResolvedValue(account);
    const login = await credentialsAuthorize()({ email: account.email, password: "password" }, {});
    const binding = nativeSessionBinding(account.id, account.email, "new-imada-hash", "synthetic-unit-test-secret");
    expect(login).toMatchObject({ credentialBinding: binding });
    const jwt = createAuthOptions().callbacks!.jwt!;
    const token = (credentialBinding: string) => ({ token: { sub: account.id, credentialBinding } }) as Parameters<typeof jwt>[0];
    await expect(jwt(token(binding))).resolves.toMatchObject({ accessDecision: "ACTIVE" });
    await expect(jwt(token("historic"))).resolves.toMatchObject({ accessDecision: "DENIED" });
    expect(mocks.resolveLegacyAuthentication).not.toHaveBeenCalled();
  });

  it.each(["CONTROL_HORARIO", "UNCLASSIFIED", "IMADA_MIGRATED"])("rejects a fresh login without a bridge for %s", async (credentialAuthority) => {
    mocks.findAuthorizedUser.mockResolvedValue({
      id: "previously-linked", email: "tech@example.com", credentialAuthority, accessStatus: "ACTIVE",
      legacyIdentity: null, credential: { passwordHash: "old-calendar-hash" }, roleAssignments: [{ id: "role" }],
    });
    await expect(credentialsAuthorize()({ email: "tech@example.com", password: "old" }, {})).resolves.toBeNull();
    expect(mocks.verifyPassword).not.toHaveBeenCalled();
  });

});
