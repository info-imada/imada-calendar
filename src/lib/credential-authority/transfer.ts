import { randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";

import { CONTROL_HORARIO_SOURCE } from "@/lib/control-horario/types";
import { hashPassword } from "@/lib/password";

type TransferEvidence = {
  userId: string;
  expectedEmail: string;
  legacyUserId: string;
  retirementReference: string;
  operator: string;
  reviewer: string;
};

/** Run after PHP access and existing PHP sessions have been retired for this identity. */
export async function transferHistoricalAccount(tx: Prisma.TransactionClient, evidence: TransferEvidence) {
  const email = evidence.expectedEmail.trim().toLowerCase();
  const operator = evidence.operator.trim();
  const reviewer = evidence.reviewer.trim();
  if (!email || !operator || !reviewer || operator.toLowerCase() === reviewer.toLowerCase() ||
      !evidence.retirementReference.trim() || !/^\d{1,20}$/.test(evidence.legacyUserId)) {
    throw new Error("INVALID_TRANSFER_EVIDENCE");
  }

  await tx.$queryRaw`SELECT id FROM calendar_users WHERE id = ${evidence.userId} FOR UPDATE`;
  const user = await tx.user.findUnique({
    where: { id: evidence.userId },
    select: { email: true, credentialAuthority: true, accessStatus: true, legacyIdentity: true, _count: { select: { roleAssignments: true } } },
  });
  if (user?.credentialAuthority !== "CONTROL_HORARIO" || user.accessStatus !== "ACTIVE" ||
      user.email?.toLowerCase() !== email || !user._count.roleAssignments ||
      user.legacyIdentity?.source !== CONTROL_HORARIO_SOURCE ||
      user.legacyIdentity.legacyUserId !== evidence.legacyUserId ||
      user.legacyIdentity.legacyEmail.toLowerCase() !== email) {
    throw new Error("HISTORICAL_TRANSFER_FORBIDDEN");
  }

  // The row must already be inactive. The application cannot revoke PHP sessions
  // or guarantee exclusion if the source later reactivates this identity.
  const [legacy] = await tx.$queryRaw<{ email: string; inactive: bigint | number }[]>`
    SELECT email, (is_active = 0) AS inactive
    FROM users WHERE id = ${BigInt(evidence.legacyUserId)} FOR UPDATE
  `;
  if (!legacy || Number(legacy.inactive) !== 1 || legacy.email.toLowerCase() !== email) {
    throw new Error("HISTORICAL_ACCESS_STILL_AVAILABLE");
  }
  const active = await tx.$queryRaw<{ id: bigint }[]>`
    SELECT id FROM work_logs WHERE user_id = ${BigInt(evidence.legacyUserId)}
      AND (active_key IS NOT NULL OR status IN ('in_progress', 'completion_pending')) LIMIT 1 FOR UPDATE
  `;
  if (active.length) throw new Error("HISTORICAL_JOURNEY_STILL_ACTIVE");

  // No existing password or hash is reused. Recovery starts the new credential flow.
  const passwordHash = await hashPassword(randomBytes(32).toString("base64url"));
  const credential = { passwordHash, mustChangePassword: true, changedAt: null };
  await tx.userCredential.upsert({ where: { userId: evidence.userId },
    create: { userId: evidence.userId, ...credential }, update: credential });
  await tx.passwordRecovery.deleteMany({ where: { userId: evidence.userId } });
  await tx.user.update({ where: { id: evidence.userId }, data: { credentialAuthority: "IMADA_MIGRATED" } });
  await tx.auditLog.create({ data: {
    entityId: evidence.userId, entityType: "User", action: "TRANSFER_HISTORICAL_ACCOUNT_TO_IMADA",
    metadata: { operator, reviewer, retirementReference: evidence.retirementReference.trim() },
  } });
}
