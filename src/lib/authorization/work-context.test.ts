import { describe, expect, it } from "vitest";
import { resolveEffectivePermissions } from "@/lib/authorization/effective-permissions";
import { resolveWorkContext } from "@/lib/authorization/work-context";

type Context = Parameters<typeof resolveWorkContext>[1];
const permission = "worklog:create";
const role = { key: "TECNICO", priority: 200, permissions: [permission] };
const countries = [
  { id: "pa", name: "Panamá", teams: [{ id: "pan", name: "Soporte" }] },
  { id: "co", name: "Colombia", teams: [] },
];

function context(assignments: Context["assignments"], overrides: Context["overrides"] = []): Context {
  return { assignments, overrides, resolve: (resource) => resolveEffectivePermissions({ assignments, overrides, resource }) };
}

describe("work context", () => {
  it("reuses the only country assignment without requiring a team decision", () => {
    expect(resolveWorkContext(countries, context([
      { scopeType: "COUNTRY", countryId: "pa", teamId: null, role },
    ]), permission)).toMatchObject({ key: "COUNTRY:pa" });
  });

  it("reuses a sole team assignment and never falls back to its parent country", () => {
    const scoped = context([{ scopeType: "TEAM", countryId: null, teamId: "pan", role }]);
    expect(resolveWorkContext(countries, scoped, permission)).toMatchObject({ key: "TEAM:pan" });
    expect(resolveWorkContext(countries, scoped, permission, "COUNTRY:pa")).toBeUndefined();
  });

  it("requires explicit selection for multiple destinations and revalidates it against current denials", () => {
    const assignments: Context["assignments"] = [{ scopeType: "GLOBAL", countryId: null, teamId: null, role }];
    expect(resolveWorkContext(countries, context(assignments), permission)).toBeUndefined();
    expect(resolveWorkContext(countries, context(assignments), permission, "TEAM:pan")).toMatchObject({ key: "TEAM:pan" });
    const denied = context(assignments, [{ effect: "DENY", countryId: "pa", teamId: null, permissionKey: permission }]);
    expect(resolveWorkContext(countries, denied, permission, "TEAM:pan")).toBeUndefined();
    expect(resolveWorkContext(countries, context([]), permission)).toBeUndefined();
  });
});
