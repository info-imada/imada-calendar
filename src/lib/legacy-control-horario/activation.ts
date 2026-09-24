import "server-only";

export type LegacyActivationRole = {
  legacyRoleKey: "admin" | "tecnico";
  requestedRoleKey: "ADMIN" | "TECNICO";
  grantsGlobalRole: boolean;
};

/**
 * Laravel's `admin` keeps its global operational meaning. A technician is
 * deliberately activated without a Calendar scope: it can only use the
 * legacy-history capability until an administrator grants a territory.
 */
export function getLegacyActivationRole(roles: string[]): LegacyActivationRole {
  if (roles.some((role) => role.toLowerCase() === "admin")) {
    return {
      legacyRoleKey: "admin",
      requestedRoleKey: "ADMIN",
      grantsGlobalRole: true,
    };
  }
  return {
    legacyRoleKey: "tecnico",
    requestedRoleKey: "TECNICO",
    grantsGlobalRole: false,
  };
}
