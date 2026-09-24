import { AccessStatus } from "@prisma/client";

export type AccessDecision = "ACTIVE" | "PENDING" | "DENIED";

export function getAccessDecision(
  accessStatus: AccessStatus,
  hasRoleAssignment: boolean,
): AccessDecision {
  if (accessStatus === AccessStatus.SUSPENDED) return "DENIED";
  if (accessStatus === AccessStatus.PENDING || !hasRoleAssignment) return "PENDING";
  return "ACTIVE";
}
