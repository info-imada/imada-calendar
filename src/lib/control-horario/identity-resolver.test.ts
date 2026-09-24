import { describe, expect, it } from "vitest";

import { resolveControlHorarioIdentity } from "@/lib/control-horario/identity-resolver";

describe("Control Horario identity resolver", () => {
  it("resolves only the Calendar legacy identity and verifies the legacy user through SELECT", async () => {
    const result = await resolveControlHorarioIdentity("calendar-user", {
      identityStore: {
        findByCalendarUserId: async () => ({
          source: "control_horario",
          legacyUserId: "42",
          legacyEmail: "tecnico@example.com",
        }),
      },
      queryable: { query: async <T>() => [{ id: 42, isActive: 1 }] as T[] },
    });

    expect(result).toEqual({ legacyUserId: 42n, legacyEmail: "tecnico@example.com" });
  });

  it("rejects a missing identity instead of accepting a browser-supplied legacy id", async () => {
    await expect(resolveControlHorarioIdentity("calendar-user", {
      identityStore: { findByCalendarUserId: async () => null },
      queryable: { query: async <T>() => [{ id: 42, isActive: 1 }] as T[] },
    })).rejects.toMatchObject({ code: "LEGACY_IDENTITY_REQUIRED" });
  });

  it("rejects an identity whose legacy user no longer exists or is inactive", async () => {
    await expect(resolveControlHorarioIdentity("calendar-user", {
      identityStore: {
        findByCalendarUserId: async () => ({
          source: "control_horario",
          legacyUserId: "42",
          legacyEmail: "tecnico@example.com",
        }),
      },
      queryable: { query: async <T>() => [] as T[] },
    })).rejects.toMatchObject({ code: "LEGACY_USER_NOT_FOUND" });
  });
});
