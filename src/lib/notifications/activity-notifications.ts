import "server-only";

import { NotificationKind, ReminderChannel, type Prisma } from "@prisma/client";

import { createInAppNotifications } from "@/lib/notifications/in-app-notifications";
import { dedupeRecipients, notificationDedupeKey, resolveActivitySupervisors } from "@/lib/notifications/recipients";
import type { ActivityNotificationPayload, NotificationRecipient } from "@/lib/notifications/types";
import { getPrisma } from "@/lib/prisma";

export type QueueActivityNotificationInput = {
  eventId: string;
  kind: ActivityNotificationPayload["kind"];
  activityId: string;
  actorId?: string | null;
  previousAssignedToId?: string | null;
  previousStatus?: string | null;
  commentExcerpt?: string | null;
  occurrenceCount?: number;
  reminderMinutes?: number;
};

export async function queueActivityNotification(
  transaction: Prisma.TransactionClient,
  input: QueueActivityNotificationInput,
): Promise<string[]> {
  const activity = await transaction.activity.findUnique({
    where: { id: input.activityId },
    select: {
      id: true,
      title: true,
      startsAt: true,
      endsAt: true,
      allDay: true,
      schedulingTimezone: true,
      series: { select: { recurrenceRule: { select: { timezone: true } } } },
      countryId: true,
      teamId: true,
      country: { select: { name: true } },
      team: { select: { name: true } },
      customer: { select: { name: true } },
      partNumber: true,
      partUrl: true,
      type: { select: { name: true } },
      status: { select: { name: true, code: true } },
      priority: { select: { name: true } },
      assignedTo: { select: { id: true, email: true, name: true } },
      createdBy: { select: { id: true, email: true, name: true } },
    },
  });
  if (!activity) return [];
  const [actor, previousAssignedTo, supervisors] = await Promise.all([
    input.actorId
      ? transaction.user.findUnique({ where: { id: input.actorId }, select: { name: true } })
      : null,
    input.previousAssignedToId
      ? transaction.user.findUnique({ where: { id: input.previousAssignedToId }, select: { id: true, email: true, name: true } })
      : null,
    resolveActivitySupervisors(transaction, {
      countryId: activity.countryId,
      teamId: activity.teamId,
    }),
  ]);
  const primaryRecipient = activity.assignedTo ?? activity.createdBy;
  const creatorAddsEmailContext = [
    "ACTIVITY_UPDATED",
    "ACTIVITY_STATUS_CHANGED",
    "ACTIVITY_CANCELLED",
    "ACTIVITY_COMMENTED",
  ].includes(input.kind);
  const ccRecipients: NotificationRecipient[] = [
    ...(creatorAddsEmailContext && activity.createdBy.id !== primaryRecipient.id
      ? [activity.createdBy]
      : []),
    ...supervisors,
  ];
  const recipients = dedupeRecipients({
    to: primaryRecipient.email ? [primaryRecipient.email] : [],
    cc: ccRecipients.flatMap((recipient) => recipient.email ? [recipient.email] : []),
  });
  const payload: ActivityNotificationPayload = {
    kind: input.kind,
    activity: {
      id: activity.id,
      title: activity.title,
      startsAt: activity.startsAt.toISOString(),
      endsAt: activity.endsAt.toISOString(),
      allDay: activity.allDay,
      schedulingTimezone: activity.schedulingTimezone ?? activity.series?.recurrenceRule?.timezone,
      country: activity.country.name,
      team: activity.team?.name,
      customer: activity.customer?.name,
      partNumber: activity.partNumber,
      partUrl: activity.partUrl,
      type: activity.type.name,
      status: activity.status.code,
      priority: activity.priority.name,
      assignedToName: activity.assignedTo?.name,
    },
    actorName: actor?.name,
    previousStatus: input.previousStatus,
    previousAssigneeName: previousAssignedTo?.name,
    commentExcerpt: input.commentExcerpt?.slice(0, 280),
    occurrenceCount: input.occurrenceCount,
    reminderMinutes: input.reminderMinutes,
  };
  const dedupeKey = notificationDedupeKey(input.eventId, input.kind as NotificationKind);
  const row = await transaction.emailNotification.upsert({
    where: { dedupeKey },
    update: {},
    create: {
      kind: input.kind as NotificationKind,
      entityType: "Activity",
      entityId: activity.id,
      payload: JSON.parse(JSON.stringify(payload)) as Prisma.InputJsonValue,
      dedupeKey,
      toRecipients: recipients.to,
      ccRecipients: recipients.cc,
    },
    select: { id: true },
  });
  const inAppRecipients = input.kind === "ACTIVITY_REASSIGNED"
    ? [activity.assignedTo?.id, previousAssignedTo?.id]
    : input.kind === "ACTIVITY_REMINDER"
      ? [activity.assignedTo?.id]
      : [activity.assignedTo?.id, activity.createdBy.id];
  await createInAppNotifications(transaction, {
    eventId: input.eventId,
    kind: input.kind,
    entityType: "Activity",
    entityId: activity.id,
    actorId: input.actorId,
    recipients: inAppRecipients.filter((id): id is string => Boolean(id)),
    title: activityNotificationTitle(input.kind, activity.title),
    body: activityNotificationBody(input.kind, activity),
  });
  return [row.id];
}

function activityNotificationTitle(kind: ActivityNotificationPayload["kind"], title: string) {
  const prefix: Record<ActivityNotificationPayload["kind"], string> = {
    ACTIVITY_CREATED: "Nueva actividad",
    ACTIVITY_UPDATED: "Actividad actualizada",
    ACTIVITY_REASSIGNED: "Actividad reasignada",
    ACTIVITY_STATUS_CHANGED: "Estado actualizado",
    ACTIVITY_CANCELLED: "Actividad cancelada",
    ACTIVITY_COMMENTED: "Nuevo comentario",
    ACTIVITY_REMINDER: "Recordatorio de actividad",
  };
  return `${prefix[kind]}: ${title}`;
}

function activityNotificationBody(
  kind: ActivityNotificationPayload["kind"],
  activity: { title: string; status: { name: string } },
) {
  if (kind === "ACTIVITY_STATUS_CHANGED") return `El estado de “${activity.title}” cambió a ${activity.status.name}.`;
  if (kind === "ACTIVITY_CANCELLED") return `“${activity.title}” fue cancelada.`;
  if (kind === "ACTIVITY_COMMENTED") return `Hay un comentario nuevo en “${activity.title}”.`;
  if (kind === "ACTIVITY_REMINDER") return `Tu actividad “${activity.title}” se acerca.`;
  return `Hay una actualización en “${activity.title}”.`;
}

export async function reconcileActivityEmailReminders(
  transaction: Prisma.TransactionClient,
  activityId: string,
  startsAt: Date,
  statusCode: string,
  now = new Date(),
) {
  await transaction.activityReminder.deleteMany({
    where: { activityId, channel: ReminderChannel.EMAIL, sentAt: null },
  });
  if (["COMPLETED", "CANCELLED"].includes(statusCode)) return;
  const scheduledTimes = [24 * 60, 60]
    .map((minutes) => new Date(startsAt.getTime() - minutes * 60 * 1000))
    .filter((scheduledAt) => scheduledAt > now);
  if (!scheduledTimes.length) return;
  await transaction.activityReminder.createMany({
    data: scheduledTimes.map((scheduledAt) => ({
      activityId,
      channel: ReminderChannel.EMAIL,
      scheduledAt,
    })),
    skipDuplicates: true,
  });
}

export async function queueDueActivityReminders(
  now = new Date(),
  limit = 50,
): Promise<string[]> {
  return getPrisma().$transaction(async (transaction) => {
    const reminders = await transaction.activityReminder.findMany({
      where: {
        channel: ReminderChannel.EMAIL,
        sentAt: null,
        scheduledAt: { lte: now },
        activity: { status: { code: { notIn: ["COMPLETED", "CANCELLED"] } } },
      },
      orderBy: { scheduledAt: "asc" },
      take: Math.min(Math.max(limit, 1), 100),
      select: {
        id: true,
        scheduledAt: true,
        activityId: true,
        activity: { select: { startsAt: true } },
      },
    });
    const notificationIds: string[] = [];
    for (const reminder of reminders) {
      const minutes = Math.max(
        1,
        Math.round(
          (reminder.activity.startsAt.getTime() - reminder.scheduledAt.getTime()) /
            60_000,
        ),
      );
      const ids = await queueActivityNotification(transaction, {
        eventId: `reminder:${reminder.id}`,
        kind: "ACTIVITY_REMINDER",
        activityId: reminder.activityId,
        reminderMinutes: minutes,
      });
      await transaction.activityReminder.updateMany({
        where: { id: reminder.id, sentAt: null },
        data: { sentAt: now },
      });
      notificationIds.push(...ids);
    }
    return notificationIds;
  });
}
