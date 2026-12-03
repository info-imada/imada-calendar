import type { Prisma } from "@prisma/client";
import type { WorkLogDocumentActivity } from "./shared-view-model";

export const activityEvidenceSelect = {
  id: true, uploadUuid: true, originalName: true, mimeType: true, sizeBytes: true, referenceUrl: true,
} satisfies Prisma.WorkLogAttachmentSelect;

export const journeyActivitySelect = {
  id: true, title: true, description: true, partNumber: true, typeId: true, priorityId: true, updatedAt: true,
  status: { select: { name: true } },
  priority: { select: { name: true } },
  type: { select: { name: true } },
  customer: { select: { id: true, name: true } },
  journeyEvidence: {
    where: { etag: { not: null } },
    select: activityEvidenceSelect,
    orderBy: { createdAt: "asc" },
  },
} satisfies Prisma.ActivitySelect;

export type JourneyActivityRecord = Prisma.ActivityGetPayload<{ select: typeof journeyActivitySelect }>;

export function asJourneyActivity(record: JourneyActivityRecord) {
  const { journeyEvidence, updatedAt, ...data } = record;
  return { ...data, updatedAt: updatedAt.toISOString(), attachments: journeyEvidence };
}

export function toDocumentActivity(activity: ReturnType<typeof asJourneyActivity>): WorkLogDocumentActivity {
  return {
    title: activity.title, description: activity.description, reference: activity.partNumber,
    customer: activity.customer?.name ?? null, status: activity.status.name, priority: activity.priority.name,
    attachments: activity.attachments.map(({ id, originalName, mimeType, sizeBytes }) => ({ id, originalName, mimeType, sizeBytes })),
  };
}

export async function lockJourney(transaction: Prisma.TransactionClient, id: string) {
  await transaction.$queryRaw`SELECT id FROM calendar_work_logs WHERE id = ${id} FOR UPDATE`;
  return transaction.workLog.findUnique({
    where: { id },
    select: { id: true, userId: true, activeKey: true, status: true, startedAt: true, timezone: true, legacySource: true, countryId: true, teamId: true },
  });
}
