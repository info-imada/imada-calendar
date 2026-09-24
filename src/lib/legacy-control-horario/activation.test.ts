import { describe, expect, it } from "vitest";

import { getLegacyActivationRole } from "@/lib/legacy-control-horario/activation";

describe("legacy activation role mapping", () => {
  it("maps legacy administrators to global Calendar administration", () => {
    expect(getLegacyActivationRole(["tecnico", "admin"])).toEqual({
      legacyRoleKey: "admin",
      requestedRoleKey: "ADMIN",
      grantsGlobalRole: true,
    });
  });

  it("keeps technicians in history-only mode until a Calendar scope is assigned", () => {
    expect(getLegacyActivationRole(["tecnico"])).toEqual({
      legacyRoleKey: "tecnico",
      requestedRoleKey: "TECNICO",
      grantsGlobalRole: false,
    });
  });
});
