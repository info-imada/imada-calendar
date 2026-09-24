import "server-only";

import type { Prisma } from "@prisma/client";

import {
  reconcileActivityEmailReminders,
  type QueueActivityNotificationInput,
} from "@/lib/notifications/activity-notifications";
import {
  getActivityStatusSyncDecision,
  type SynchronizableWorkLogStatus,
} from "@/lib/activities/work-log-status-sync";

type QueueActivityNotification = (
  transaction: Prisma.TransactionClient,
  input: QueueActivityNotificationInput,
) => Promise<string[]>;

export type WorkLogActivitySyncResult = {
  activityId: string;
  statusChanged: boolean;
  hasPersistentOverride: boolean;
  notificationIds: string[];
  createdById: string | null;
};

/**
 * Applies the automatic state derived from a linked work log in the caller's
 * transaction. `workLogStatusOverrideAt` is an absolute, persisted gate: this
 * function deliberately records a skipped event even when the visible states
 * happen to match. Only the explicit administrative resynchronization action
 * clears that gate.
 */
export async function synchronizeActivityFromWorkLog(input: {
  transaction: Prisma.TransactionClient;
  activityId: string;
  workLogId: string;
  actorId: string;
  workLogStatus: SynchronizableWorkLogStatus;
  queueActivityNotification: QueueActivityNotification;
}): Promise<WorkLogActivitySyncResult | null> {
  const activity = await input.transaction.activity.findUnique({
    where: { id: input.activityId },
    select: {
      id: true,
      statusId: true,
      status: { select: { code: true, name: true } },
      startsAt: true,
      createdById: true,
      workLogStatusOverrideAt: true,
    },
  });
  if (!activity) return null;

  const decision = getActivityStatusSyncDecision({
    activityStatusCode: activity.status.code,
    workLogStatus: input.workLogStatus,
    hasPersistentOverride: Boolean(activity.workLogStatusOverrideAt),
  });

  if (decision.kind === "SKIPPED_BY_OVERRIDE") {
    await input.transaction.auditLog.create({
      data: {
        actorId: input.actorId,
        entityType: "Activity",
        entityId: activity.id,
        action: "SKIP_WORK_LOG_ACTIVITY_STATUS_SYNC",
        metadata: {
          workLogId: input.workLogId,
          workLogStatus: input.workLogStatus,
          expectedStatusCode: decision.expectedStatusCode,
          overrideAt: activity.workLogStatusOverrideAt?.toISOString(),
        },
      },
    });
    return {
      activityId: activity.id,
      statusChanged: false,
      hasPersistentOverride: true,
      notificationIds: [],
      createdById: activity.createdById,
    };
  }

  if (decision.kind === "NOOP") {
    return {
      activityId: activity.id,
      statusChanged: false,
      hasPersistentOverride: false,
      notificationIds: [],
      createdById: activity.createdById,
    };
  }

  const nextStatus = await input.transaction.activityStatus.findUnique({
    where: { code: decision.nextStatusCode },
    select: { id: true, code: true },
  });
  if (!nextStatus?.id) {
    throw new Error(`Missing activity status ${decision.nextStatusCode}`);
  }

  await input.transaction.activity.update({
    where: { id: activity.id },
    data: { statusId: nextStatus.id },
  });
  const audit = await input.transaction.auditLog.create({
    data: {
      actorId: input.actorId,
      entityType: "Activity",
      entityId: activity.id,
      action: "SYNC_ACTIVITY_STATUS_FROM_WORK_LOG",
      metadata: {
        workLogId: input.workLogId,
        workLogStatus: input.workLogStatus,
        from: activity.statusId,
        to: nextStatus.id,
      },
    },
    select: { id: true },
  });
  await reconcileActivityEmailReminders(
    input.transaction,
    activity.id,
    activity.startsAt,
    nextStatus.code,
  );
  const notificationIds = await input.queueActivityNotification(input.transaction, {
    eventId: audit.id,
    kind: "ACTIVITY_STATUS_CHANGED",
    activityId: activity.id,
    actorId: input.actorId,
    previousStatus: activity.status.name,
  });

  return {
    activityId: activity.id,
    statusChanged: true,
    hasPersistentOverride: false,
    notificationIds,
    createdById: activity.createdById,
  };
}
