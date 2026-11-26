import "server-only";

export type LegacyActivationRole = {
  legacyRoleKey: "admin" | "tecnico";
  requestedRoleKey: "ADMIN" | "TECNICO";
};

/**
 * Preserve the legacy role as a review hint, but never turn an external role
 * name into privileged Calendar access automatically. An administrator grants
 * the effective Calendar role and scope after activation.
 */
export function getLegacyActivationRole(roles: string[]): LegacyActivationRole {
  if (roles.some((role) => role.toLowerCase() === "admin")) {
    return {
      legacyRoleKey: "admin",
      requestedRoleKey: "ADMIN",
    };
  }
  return {
    legacyRoleKey: "tecnico",
    requestedRoleKey: "TECNICO",
  };
}
