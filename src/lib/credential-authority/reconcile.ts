import type { Prisma } from "@prisma/client";

type Evidence =
  | { kind: "CALENDAR_CREATION_AUDIT"; auditId: string }
  | { kind: "BOOTSTRAP_ATTESTATION"; reference: string; operator: string; reviewer: string };

type ClassificationInput = {
  userId: string;
  expectedEmail: string;
  actorId: string | null;
  evidence: Evidence;
};

const historicalActions = [
  "ACTIVATE_LEGACY_ACCOUNT", "LINK_HISTORICAL_IDENTITY", "REASSIGN_HISTORICAL_IDENTITY",
  "UNLINK_HISTORICAL_IDENTITY",
];

/** No caller can infer NATIVE from a missing bridge or a saved Calendar hash. */
export async function classifyVerifiedNativeAccount(tx: Prisma.TransactionClient, input: ClassificationInput) {
  await tx.$queryRaw`SELECT id FROM calendar_users WHERE id = ${input.userId} FOR UPDATE`;
  const user = await tx.user.findUnique({
    where: { id: input.userId },
    select: {
      id: true, email: true, accessStatus: true, credentialAuthority: true,
      credential: { select: { userId: true } }, legacyIdentity: { select: { id: true } },
      roleAssignments: { select: { scopeType: true, role: { select: { key: true } } } },
    },
  });
  if (!user || user.email?.toLowerCase() !== input.expectedEmail.toLowerCase() ||
      user.accessStatus !== "SUSPENDED" || user.credentialAuthority !== "UNCLASSIFIED" ||
      !user.credential || user.legacyIdentity) {
    throw new Error("NATIVE_CLASSIFICATION_FORBIDDEN");
  }
  const audits = await tx.auditLog.findMany({
    where: { entityId: input.userId, action: { in: ["CREATE_MANAGED_USER", ...historicalActions] } },
    select: { id: true, action: true },
  });
  if (audits.some(({ action }) => historicalActions.includes(action))) {
    throw new Error("NATIVE_CLASSIFICATION_FORBIDDEN");
  }
  if (input.evidence.kind === "CALENDAR_CREATION_AUDIT") {
    const auditId = input.evidence.auditId;
    if (!input.actorId || !audits.some(({ id, action }) => id === auditId && action === "CREATE_MANAGED_USER")) {
      throw new Error("NATIVE_CLASSIFICATION_FORBIDDEN");
    }
  } else {
    const { operator, reviewer, reference } = input.evidence;
    if (input.actorId || !reference.trim() || operator.trim().toLowerCase() === reviewer.trim().toLowerCase() ||
        !operator.trim() || !reviewer.trim() ||
        !user.roleAssignments.some(({ scopeType, role }) => scopeType === "GLOBAL" && role.key === "ADMIN")) {
      throw new Error("NATIVE_CLASSIFICATION_FORBIDDEN");
    }
  }
  await tx.user.update({ where: { id: input.userId }, data: { credentialAuthority: "NATIVE" } });
  await tx.auditLog.create({ data: {
    actorId: input.actorId, entityType: "User", entityId: input.userId,
    action: "CLASSIFY_NATIVE_CREDENTIAL_AUTHORITY",
    metadata: input.evidence as Prisma.InputJsonValue,
  } });
}
