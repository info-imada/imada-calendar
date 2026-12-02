import "server-only";

import { NotificationKind, type Prisma } from "@prisma/client";

import { createInAppNotifications } from "@/lib/notifications/in-app-notifications";
import { composeEmailRecipients, notificationDedupeKey, resolveWorkLogAdministrators } from "@/lib/notifications/recipients";
import type { SharedWorkLogNotificationInput } from "@/lib/notifications/types";

import { getEffectivePermissions } from "@/lib/permissions";
import { asJourneyActivity, journeyActivitySelect, toDocumentActivity } from "@/lib/work-logs/journey-activities";

export type WorkLogNotificationKind = "WORK_LOG_DRAFT" | "WORK_LOG_COMPLETED" | "WORK_LOG_ADMIN_UPDATED";

/**
 * Lifecycle notices that belong only in the in-app inbox. They intentionally
 * do not add enum values to the durable email outbox: starting or cancelling
 * a work log is relevant context for the linked activity, not an email event.
 */
export async function createWorkLogInAppNotification(
  transaction: Prisma.TransactionClient,
  input: {
    eventId: string;
    kind: "WORK_LOG_STARTED" | "WORK_LOG_CANCELLED";
    workLogId: string;
    source: "CALENDAR" | "CONTROL_HORARIO";
    actorId: string;
    recipients: readonly string[];
    title: string;
    body: string;
  },
) {
  return createInAppNotifications(transaction, {
    eventId: input.eventId,
    kind: input.kind,
    entityType: "WorkLog",
    entityId: input.workLogId,
    source: input.source,
    actorId: input.actorId,
    recipients: input.recipients,
    title: input.title,
    body: input.body,
  });
}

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
      completedAt: true,
      durationMinutes: true,
      machineReference: true,
      location: true,
      description: true,
      activity: { select: { title: true } },
      recordedActivities: { select: journeyActivitySelect, orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
      attachments: { where: { activityId: null }, select: { id: true, originalName: true, mimeType: true, sizeBytes: true } },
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
        completedAt: shared.completedAt,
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
        workDate: workLog!.workDate.toISOString().slice(0, 10),
        timezone: workLog!.timezone,
        startedAt: workLog!.startedAt.toISOString(),
        endedAt: workLog!.endedAt?.toISOString() ?? null,
        completedAt: workLog!.completedAt?.toISOString() ?? null,
        durationMinutes: workLog!.durationMinutes,
        status: workLog!.status,
        description: workLog!.description,
        attachments: workLog!.attachments,
        primaryActivityTitle: workLog!.activity?.title,
        activities: workLog!.recordedActivities?.map(asJourneyActivity).map(toDocumentActivity),
      };
  const directRecipients = shared ? [shared.technician] : [workLog!.user];

  const administrators = resource ? await resolveWorkLogAdministrators(transaction, resource) : [];
  const mayReceive = async (recipient: (typeof directRecipients)[number]) => {
    if (!workLog?.recordedActivities?.length) return true;
    const permissions = await getEffectivePermissions(recipient.id, resource, transaction);
    return permissions.can("activity:read") &&
      (recipient.id === workLog.userId || permissions.can("worklog:read"));
  };
  const permittedDirect = await Promise.all(directRecipients.map(mayReceive));
  const permittedAdministrators = await Promise.all(administrators.map(mayReceive));
  const recipients = composeEmailRecipients({
    directRecipients: directRecipients.filter((_, index) => permittedDirect[index]),
    supervisors: administrators.filter((_, index) => permittedAdministrators[index]),
  });
  const payload = {
    kind: input.kind,
    workLog: payloadWorkLog,
    actorId: input.actorId ?? null,
  };
  const dedupeKey = notificationDedupeKey(input.eventId, input.kind as NotificationKind);
  const delegatedCompletion = shared && input.kind === "WORK_LOG_COMPLETED"
    && process.env.CONTROL_HORARIO_COMPLETION_EMAIL_OWNER === "php";
  const row = delegatedCompletion ? null : await transaction.emailNotification.upsert({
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
  // A draft is saved progress, not an inbox interruption. Completion and an
  // administrator's correction are business events users need to find again.
  if (input.kind !== "WORK_LOG_DRAFT") {
    await createInAppNotifications(transaction, {
      eventId: input.eventId,
      kind: input.kind,
      entityType: "WorkLog",
      entityId: payloadWorkLog.id,
      source: payloadWorkLog.source,
      // Completion deliberately confirms the result to its technician.
      actorId: input.kind === "WORK_LOG_COMPLETED" ? null : input.actorId,
      recipients: [shared?.technician.id ?? workLog!.userId],
      title: input.kind === "WORK_LOG_COMPLETED"
        ? "Registro de tarea completado"
        : "Registro de tarea actualizado por administración",
      body: input.kind === "WORK_LOG_COMPLETED"
        ? "Tu registro de tarea se completó correctamente."
        : "Un administrador actualizó tu registro de tarea.",
    });
  }
  return row ? [row.id] : [];
}
