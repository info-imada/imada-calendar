import { describe, expect, it, vi } from "vitest";

import { buildAuthenticationState, createAuthOptions } from "@/lib/auth";
import { AccessStatus } from "@prisma/client";

describe("local authentication", () => {
  it("offers credentials as the only sign-in provider", () => {
    vi.stubEnv("NEXTAUTH_SECRET", "synthetic-unit-test-secret");
    try {
      expect(createAuthOptions().providers?.map((provider) => provider.id)).toEqual(["credentials"]);
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it("fails closed without an explicit secret", () => {
    vi.stubEnv("NEXTAUTH_SECRET", "");
    try {
      expect(() => createAuthOptions()).toThrow("NEXTAUTH_SECRET_REQUIRED");
    } finally {
      vi.unstubAllEnvs();
    }
  });

});

describe("fresh authentication state", () => {
  it("returns active when the database has a role even if the previous token was pending", () => {
    expect(buildAuthenticationState({
      email: "technician@example.com",
      accessStatus: AccessStatus.ACTIVE,
      credential: null,
      roleAssignments: [{ id: "assignment-1" }],
    }, "technician@example.com")).toEqual({
      accessDecision: "ACTIVE",
      email: "technician@example.com",
      mustChangePassword: false,
    });
  });

  it("keeps genuinely unassigned pending users pending", () => {
    expect(buildAuthenticationState({
      email: "pending@example.com",
      accessStatus: AccessStatus.PENDING,
      credential: null,
      roleAssignments: [],
    }, "pending@example.com").accessDecision).toBe("PENDING");
  });

  it("allows an activated legacy technician to enter history-only mode without an operational scope", () => {
    expect(buildAuthenticationState({
      email: "legacy@example.com",
      accessStatus: AccessStatus.ACTIVE,
      credential: { mustChangePassword: false },
      roleAssignments: [],
      legacyIdentity: { id: "legacy-identity-1" },
    }, "legacy@example.com").accessDecision).toBe("ACTIVE");
  });
});
