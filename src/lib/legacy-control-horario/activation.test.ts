import { describe, expect, it } from "vitest";

import { getLegacyActivationRole } from "@/lib/legacy-control-horario/activation";

describe("legacy activation role mapping", () => {
  it("records the legacy administrator role without granting Calendar global access", () => {
    expect(getLegacyActivationRole(["tecnico", "admin"])).toEqual({
      legacyRoleKey: "admin",
      requestedRoleKey: "ADMIN",
    });
  });

  it("keeps technicians in history-only mode until a Calendar scope is assigned", () => {
    expect(getLegacyActivationRole(["tecnico"])).toEqual({
      legacyRoleKey: "tecnico",
      requestedRoleKey: "TECNICO",
    });
  });
});
