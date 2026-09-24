import "server-only";

import { NotificationKind, type Prisma } from "@prisma/client";

import { composeEmailRecipients, notificationDedupeKey, resolveWorkLogAdministrators } from "@/lib/notifications/recipients";
import type { SharedWorkLogNotificationInput } from "@/lib/notifications/types";

export type WorkLogNotificationKind = "WORK_LOG_DRAFT" | "WORK_LOG_COMPLETED" | "WORK_LOG_ADMIN_UPDATED";

export type QueueWorkLogNotificationInput = {
  eventId: string;
  kind: WorkLogNotificationKind;
  actorId?: string | null;
} & (
  | { workLogId: string; sharedWorkLog?: never }
  | { workLogId?: never; sharedWorkLog: SharedWorkLogNotificationInput }
);

export async function queueWorkLogNotification(
  transaction: Prisma.TransactionClient,
  input: QueueWorkLogNotificationInput,
): Promise<string[]> {
  const workLog = input.sharedWorkLog ? null : await transaction.workLog.findUnique({
    where: { id: input.workLogId },
    select: {
      id: true,
      userId: true,
      status: true,
      timezone: true,
      workDate: true,
      startedAt: true,
      endedAt: true,
      durationMinutes: true,
      machineReference: true,
      location: true,
      description: true,
      attachments: { select: { id: true, originalName: true, mimeType: true } },
      user: { select: { id: true, name: true, email: true } },
      countryId: true,
      country: { select: { name: true } },
      team: { select: { id: true, name: true } },
      customer: { select: { name: true } },
      customerLocation: { select: { name: true } },
    },
  });
  if (!workLog && !input.sharedWorkLog) return [];

  const shared = input.sharedWorkLog;
  const resource = shared
    ? shared.resource
    : { countryId: workLog!.countryId, teamId: workLog!.team?.id ?? null };
  const payloadWorkLog = shared
    ? {
        source: shared.source,
        id: shared.id,
        technician: shared.technician.name,
        technicianEmail: shared.technician.email,
        country: shared.country,
        team: shared.team,
        customer: shared.customer,
        location: shared.location,
        reference: shared.reference,
        workDate: shared.workDate,
        timezone: shared.timezone,
        startedAt: shared.startedAt,
        endedAt: shared.endedAt,
        durationMinutes: shared.durationMinutes,
        status: shared.status,
        description: shared.description,
        attachments: shared.attachments,
      }
    : {
        source: "CALENDAR" as const,
        id: workLog!.id,
        technician: workLog!.user.name,
        technicianEmail: workLog!.user.email,
        country: workLog!.country.name,
        team: workLog!.team?.name ?? null,
        customer: workLog!.customer?.name ?? null,
        location: workLog!.customerLocation?.name ?? workLog!.location,
        reference: workLog!.machineReference,
        workDate: workLog!.workDate.toISOString(),
        timezone: workLog!.timezone,
        startedAt: workLog!.startedAt.toISOString(),
        endedAt: workLog!.endedAt?.toISOString() ?? null,
        durationMinutes: workLog!.durationMinutes,
        status: workLog!.status,
        description: workLog!.description,
        attachments: workLog!.attachments,
      };
  const directRecipients = shared ? [shared.technician] : [workLog!.user];

  const administrators = await resolveWorkLogAdministrators(transaction, {
    countryId: resource.countryId,
    teamId: resource.teamId,
  });
  const recipients = composeEmailRecipients({
    directRecipients,
    supervisors: administrators,
  });
  const payload = {
    kind: input.kind,
    workLog: payloadWorkLog,
    actorId: input.actorId ?? null,
  };
  const dedupeKey = notificationDedupeKey(input.eventId, input.kind as NotificationKind);
  const row = await transaction.emailNotification.upsert({
    where: { dedupeKey },
    update: {},
    create: {
      kind: input.kind as NotificationKind,
      entityType: "WorkLog",
      entityId: payloadWorkLog.id,
      payload: JSON.parse(JSON.stringify(payload)) as Prisma.InputJsonValue,
      dedupeKey,
      toRecipients: recipients.to,
      ccRecipients: recipients.cc,
    },
    select: { id: true },
  });
  return [row.id];
}
