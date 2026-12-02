import { describe, expect, it } from "vitest";

import {
  managedUserCreateInputSchema,
  permissionOverrideInputSchema,
  rolePermissionInputSchema,
  teamInputSchema,
  userAccessInputSchema,
} from "@/lib/validations/administration";

const userId = "cmwxwsxwz000f30ocu8f3d8em";

describe("administration catalog identifiers", () => {
  it("accepts seeded role and territory IDs for authorized role assignment", () => {
    expect(userAccessInputSchema.safeParse({
      userId,
      roleId: "role_calendar_tech_2026",
      scopeType: "COUNTRY",
      countryId: "country_calendar_cr_2026",
    }).success).toBe(true);
    expect(userAccessInputSchema.safeParse({
      userId,
      roleId: "role_calendar_tech_2026",
      scopeType: "TEAM",
      teamId: "team_calendar_cr_support_2026",
    }).success).toBe(true);
  });

  it("accepts seeded IDs in user, team and permission administration", () => {
    expect(teamInputSchema.safeParse({ countryId: "country_calendar_cr_2026", name: "Equipo QA" }).success).toBe(true);
    expect(managedUserCreateInputSchema.safeParse({
      timezone: "America/Panama",
      name: "Synthetic User", email: "synthetic@example.invalid", accessStatus: "ACTIVE",
      roleId: "role_calendar_tech_2026", scopeType: "GLOBAL",
    }).success).toBe(true);
    expect(rolePermissionInputSchema.safeParse({
      roleId: "role_calendar_tech_2026", permissionId: "perm_activity_assign_2026", enabled: true,
    }).success).toBe(true);
    expect(permissionOverrideInputSchema.safeParse({
      userId, permissionId: "perm_activity_assign_2026", effect: "DENY", scopeType: "GLOBAL",
    }).success).toBe(true);
  });

  it("still rejects SQL-like or path-like catalog IDs", () => {
    expect(userAccessInputSchema.safeParse({
      userId, roleId: "role_calendar_tech_2026'; DROP TABLE x;--", scopeType: "GLOBAL",
    }).success).toBe(false);
    expect(teamInputSchema.safeParse({ countryId: "../../country", name: "Equipo QA" }).success).toBe(false);
  });
});
