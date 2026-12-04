"use server";

import { AccessStatus, Prisma, ScopeType } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import type {
  ActivityAuditPresentation,
  ActivityCommentPresentation,
} from "@/features/activities/activity-types";
import { getCurrentUser } from "@/lib/auth";
import { civilDateAt, effectiveTimezone } from "@/lib/dates/timezone";
import { searchAgendaActivities } from "@/lib/activities/read-model";
import { synchronizeActivityFromWorkLog } from "@/lib/activities/work-log-activity-sync";
import {
  buildOccurrenceWindows,
  hasInternalScheduleOverlap,
  type OccurrenceWindow,
} from "@/lib/activities/schedule";
import {
  getEffectivePermissions,
  getPermissionContext,
  requirePermission,
} from "@/lib/permissions";
import {
  readWorkContextCatalog,
  resolveWorkContext,
} from "@/lib/authorization/work-context";
import { getPrisma } from "@/lib/prisma";
import {
  queueActivityNotification,
  reconcileActivityEmailReminders,
} from "@/lib/notifications/activity-notifications";
import { dispatchNotificationIds } from "@/lib/notifications/dispatcher";
import {
  activityCancelInputSchema,
  activityCommentInputSchema,
  activityInputSchema,
  activityStatusInputSchema,
  activityUpdateInputSchema,
  resynchronizeActivityWorkLogInputSchema,
  type ActivityCancelInput,
  type ActivityCommentInput,
  type ActivityInput,
  type ActivityStatusInput,
  type ActivityUpdateInput,
  type ResynchronizeActivityWorkLogInput,
} from "@/lib/validations/activity";

type ActivityErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "VALIDATION"
  | "CONFLICT"
  | "STALE_ACTIVITY"
  | "NOT_FOUND"
  | "RECURRENCE_LIMIT"
  | "WORK_CONTEXT_REQUIRED"
  | "UNEXPECTED";
type ActivityFieldErrors = Record<string, string[] | undefined>;

export type ActivityActionResult =
  | {
      success: true;
      activityId: string;
      createdCount?: number;
      commentId?: string;
    }
  | {
      success: false;
      errorCode: ActivityErrorCode;
      fieldErrors?: ActivityFieldErrors;
    };

class ActivityDomainError extends Error {
  constructor(
    readonly code: Exclude<
      ActivityErrorCode,
      "UNAUTHORIZED" | "FORBIDDEN" | "VALIDATION" | "UNEXPECTED"
    >,
  ) {
    super(code);
  }
}

function revalidateActivityRoutes() {
  revalidatePath("/");
  revalidatePath("/activities");
  revalidatePath("/calendar");
  revalidatePath("/calendar");
  revalidatePath("/work-logs");
}

async function dispatchBestEffort(ids: string[]) {
  if (!ids.length) return;
  try {
    await dispatchNotificationIds(ids);
  } catch (error) {
    console.error("Notification dispatch failed", error);
  }
}

function validationFailure(
  fieldErrors: ActivityFieldErrors,
): ActivityActionResult {
  return { success: false, errorCode: "VALIDATION", fieldErrors };
}

function toActionFailure(error: unknown): ActivityActionResult {
  if (error instanceof ActivityDomainError)
    return { success: false, errorCode: error.code };
  if (error instanceof Error && error.message === "FORBIDDEN")
    return { success: false, errorCode: "FORBIDDEN" };
  if (error instanceof RangeError && /CIVIL_TIME/.test(error.message))
    return validationFailure({
      startsAt: [
        "La serie cruza una hora local inexistente o un intervalo inválido. Elige otro horario.",
      ],
    });
  if (error instanceof Error && error.message === "RECURRENCE_LIMIT")
    return { success: false, errorCode: "RECURRENCE_LIMIT" };
  if (
    typeof error === "object" &&
    error &&
    "code" in error &&
    error.code === "P2025"
  )
    return { success: false, errorCode: "NOT_FOUND" };
  console.error("Activity operation failed", error);
  return { success: false, errorCode: "UNEXPECTED" };
}

function assignmentScope(countryId: string, teamId?: string) {
  return [
    { scopeType: ScopeType.GLOBAL },
    { scopeType: ScopeType.COUNTRY, countryId },
    ...(teamId ? [{ scopeType: ScopeType.TEAM, teamId }] : []),
  ];
}

async function validateReferences(
  transaction: Prisma.TransactionClient,
  input: Pick<
    ActivityInput,
    | "countryId"
    | "teamId"
    | "customerId"
    | "customerLocationId"
    | "typeId"
    | "statusId"
    | "priorityId"
    | "assignedToId"
  > & { countryId: string },
) {
  const [
    country,
    team,
    customer,
    location,
    type,
    status,
    priority,
    technician,
  ] = await Promise.all([
    transaction.country.findFirst({
      where: { id: input.countryId },
      select: { id: true },
    }),
    input.teamId
      ? transaction.team.findFirst({
          where: { id: input.teamId, countryId: input.countryId },
          select: { id: true },
        })
      : Promise.resolve({ id: "none" }),
    input.customerId
      ? transaction.customer.findFirst({
          where: { id: input.customerId, isActive: true },
          select: { id: true },
        })
      : Promise.resolve(null),
    input.customerLocationId && input.customerId
      ? transaction.customerLocation.findFirst({
          where: {
            id: input.customerLocationId,
            customerId: input.customerId,
            isActive: true,
          },
          select: { id: true },
        })
      : Promise.resolve(null),
    transaction.activityType.findFirst({
      where: { id: input.typeId, isActive: true },
      select: { id: true },
    }),
    transaction.activityStatus.findFirst({
      where: { id: input.statusId, isActive: true },
      select: { id: true },
    }),
    transaction.priority.findFirst({
      where: { id: input.priorityId, isActive: true },
      select: { id: true },
    }),
    input.assignedToId
      ? transaction.user.findFirst({
          where: {
            id: input.assignedToId,
            accessStatus: AccessStatus.ACTIVE,
            roleAssignments: {
              some: { OR: assignmentScope(input.countryId, input.teamId) },
            },
          },
          select: { id: true },
        })
      : Promise.resolve({ id: "none" }),
  ]);
  if (
    !country ||
    !team ||
    !type ||
    !status ||
    !priority ||
    !technician ||
    (input.customerId && !customer) ||
    (input.customerLocationId && !location)
  )
    throw new ActivityDomainError("NOT_FOUND");
}

async function assertNoTechnicianConflict(
  transaction: Prisma.TransactionClient,
  assignedToId: string | undefined,
  windows: OccurrenceWindow[],
  excludeActivityId?: string,
) {
  if (!assignedToId) return;
  const conflict = await transaction.activity.findFirst({
    where: {
      assignedToId,
      ...(excludeActivityId ? { id: { not: excludeActivityId } } : {}),
      status: { code: { notIn: ["COMPLETED", "CANCELLED"] } },
      OR: windows.map((window) => ({
        startsAt: { lt: window.endsAt },
        endsAt: { gt: window.startsAt },
      })),
    },
    select: { id: true },
  });
  if (conflict) throw new ActivityDomainError("CONFLICT");
}

export async function createActivity(
  input: ActivityInput,
): Promise<ActivityActionResult> {
  const user = await getCurrentUser();
  if (!user) return { success: false, errorCode: "UNAUTHORIZED" };
  const parsedInput = activityInputSchema.safeParse(input);
  if (!parsedInput.success)
    return validationFailure(parsedInput.error.flatten().fieldErrors);

  try {
    const zone = effectiveTimezone(
      parsedInput.data.schedulingTimezone ??
        parsedInput.data.recurrence?.timezone ??
        user.timezone,
    );
    const windows = buildOccurrenceWindows({
      ...parsedInput.data,
      schedulingTimezone: zone,
    });
    if (hasInternalScheduleOverlap(windows))
      throw new ActivityDomainError("CONFLICT");

    const result = await getPrisma().$transaction(async (transaction) => {
      const { recurrence, ...input } = parsedInput.data;
      let countryId = input.countryId;
      let teamId = input.teamId;
      if (!countryId) {
        const actor = await transaction.user.findUnique({
          where: { id: user.id },
          select: { defaultWorkScope: true },
        });
        const [countries, context] = await Promise.all([
          readWorkContextCatalog(transaction),
          getPermissionContext(user.id, transaction),
        ]);
        const assignee =
          input.assignedToId && input.assignedToId !== user.id
            ? await transaction.user.findUnique({
                where: { id: input.assignedToId },
                select: {
                  id: true,
                  defaultWorkScope: true,
                  accessStatus: true,
                },
              })
            : null;
        const assigneeScope =
          assignee?.accessStatus === "ACTIVE"
            ? resolveWorkContext(
                countries,
                await getPermissionContext(assignee.id, transaction),
                "activity:read",
                assignee.defaultWorkScope,
              )
            : undefined;
        const scope =
          assigneeScope ??
          resolveWorkContext(
            countries,
            context,
            "activity:create",
            actor?.defaultWorkScope,
          );
        countryId = scope?.countryId;
        teamId = scope?.teamId;
      }
      if (!countryId) throw new ActivityDomainError("WORK_CONTEXT_REQUIRED");
      const activityData = { ...input, countryId, teamId };
      await requirePermission(
        user.id,
        "activity:create",
        activityData,
        transaction,
      );
      if (activityData.assignedToId)
        await requirePermission(
          user.id,
          "activity:assign",
          activityData,
          transaction,
        );
      await validateReferences(transaction, activityData);
      await assertNoTechnicianConflict(
        transaction,
        parsedInput.data.assignedToId,
        windows,
      );
      const series = recurrence
        ? await transaction.activitySeries.create({
            data: {
              recurrenceRule: {
                create: {
                  frequency: recurrence.frequency,
                  interval: recurrence.interval,
                  daysOfWeek: [
                    new Date(
                      civilDateAt(activityData.startsAt, zone) + "T00:00:00Z",
                    ).getUTCDay(),
                  ],
                  endsAt: recurrence.endsAt,
                  timezone: zone,
                },
              },
            },
            select: { id: true },
          })
        : null;
      const createdActivities: { id: string; auditId: string }[] = [];
      for (const [index, window] of windows.entries()) {
        const activity = await transaction.activity.create({
          data: {
            ...activityData,
            schedulingTimezone: zone,
            description: activityData.description || null,
            teamId: activityData.teamId || null,
            customerId: activityData.customerId || null,
            partNumber: activityData.partNumber || null,
            partUrl: activityData.partUrl || null,
            assignedToId: activityData.assignedToId || null,
            startsAt: window.startsAt,
            endsAt: window.endsAt,
            createdById: user.id,
            seriesId: series?.id ?? null,
          },
          select: { id: true },
        });
        const audit = await transaction.auditLog.create({
          data: {
            actorId: user.id,
            entityType: "Activity",
            entityId: activity.id,
            action: "CREATE_ACTIVITY",
            metadata: recurrence
              ? { seriesId: series?.id, occurrence: index + 1 }
              : undefined,
          },
          select: { id: true },
        });
        createdActivities.push({ id: activity.id, auditId: audit.id });
        await reconcileActivityEmailReminders(
          transaction,
          activity.id,
          window.startsAt,
          "PLANNED",
        );
      }
      const notificationIds = await queueActivityNotification(transaction, {
        eventId: createdActivities[0].auditId,
        kind: "ACTIVITY_CREATED",
        activityId: createdActivities[0].id,
        actorId: user.id,
        occurrenceCount: createdActivities.length,
      });
      return { createdActivities, notificationIds };
    });
    await dispatchBestEffort(result.notificationIds);
    revalidateActivityRoutes();
    return {
      success: true,
      activityId: result.createdActivities[0].id,
      createdCount: result.createdActivities.length,
    };
  } catch (error) {
    return toActionFailure(error);
  }
}

export async function updateActivity(
  input: ActivityUpdateInput,
): Promise<ActivityActionResult> {
  const user = await getCurrentUser();
  if (!user) return { success: false, errorCode: "UNAUTHORIZED" };
  const parsedInput = activityUpdateInputSchema.safeParse(input);
  if (!parsedInput.success)
    return validationFailure(parsedInput.error.flatten().fieldErrors);

  try {
    const existing = await getPrisma().activity.findUnique({
      where: { id: parsedInput.data.activityId },
      select: {
        id: true,
        updatedAt: true,
        countryId: true,
        teamId: true,
        assignedToId: true,
        customerId: true,
        statusId: true,
        status: { select: { name: true } },
        workLog: { select: { id: true } },
        journeyId: true,
      },
    });
    if (!existing) throw new ActivityDomainError("NOT_FOUND");
    const nextAssignedToId = parsedInput.data.assignedToId ?? null;
    const { activityId, expectedUpdatedAt, ...fields } = parsedInput.data;
    const activityData = {
      ...fields,
      countryId: fields.countryId ?? existing.countryId,
      teamId: fields.countryId ? fields.teamId : (existing.teamId ?? undefined),
      customerLocationId:
        fields.customerLocationId === undefined &&
        existing.customerId !== (fields.customerId ?? null)
          ? null
          : fields.customerLocationId,
    };
    const version = new Date(expectedUpdatedAt);
    const notificationIds = await getPrisma().$transaction(
      async (transaction) => {
        await requirePermission(
          user.id,
          "activity:update",
          existing,
          transaction,
        );
        await requirePermission(
          user.id,
          "activity:update",
          activityData,
          transaction,
        );
        if (existing.assignedToId !== nextAssignedToId)
          await requirePermission(
            user.id,
            "activity:assign",
            activityData,
            transaction,
          );
        if (existing.updatedAt.getTime() !== version.getTime())
          throw new ActivityDomainError("STALE_ACTIVITY");
        if (
          existing.journeyId &&
          (existing.assignedToId !== nextAssignedToId ||
            existing.countryId !== activityData.countryId ||
            existing.teamId !== (activityData.teamId || null))
        )
          throw new ActivityDomainError("CONFLICT");
        await validateReferences(transaction, activityData);
        await assertNoTechnicianConflict(
          transaction,
          activityData.assignedToId,
          [{ startsAt: activityData.startsAt, endsAt: activityData.endsAt }],
          activityId,
        );
        const changed = await transaction.activity.updateMany({
          where: { id: activityId, updatedAt: version },
          data: {
            ...activityData,
            updatedAt: new Date(Math.max(Date.now(), version.getTime() + 1)),
            description: activityData.description || null,
            teamId: activityData.teamId || null,
            customerId: activityData.customerId || null,
            partNumber: activityData.partNumber || null,
            partUrl: activityData.partUrl || null,
            assignedToId: activityData.assignedToId || null,
            ...(existing.statusId !== activityData.statusId && existing.workLog
              ? { workLogStatusOverrideAt: new Date() }
              : {}),
          },
        });
        if (changed.count !== 1)
          throw new ActivityDomainError("STALE_ACTIVITY");
        const audit = await transaction.auditLog.create({
          data: {
            actorId: user.id,
            entityType: "Activity",
            entityId: activityId,
            action: "UPDATE_ACTIVITY",
          },
          select: { id: true },
        });
        if (existing.assignedToId !== nextAssignedToId) {
          await transaction.auditLog.create({
            data: {
              actorId: user.id,
              entityType: "Activity",
              entityId: activityId,
              action: "REASSIGN_ACTIVITY",
              metadata: { from: existing.assignedToId, to: nextAssignedToId },
            },
          });
        }
        if (existing.statusId !== activityData.statusId) {
          await transaction.auditLog.create({
            data: {
              actorId: user.id,
              entityType: "Activity",
              entityId: activityId,
              action: "CHANGE_ACTIVITY_STATUS",
              metadata: existing.workLog
                ? {
                    workLogId: existing.workLog.id,
                    automaticWorkLogSyncBlocked: true,
                  }
                : undefined,
            },
          });
        }
        const nextStatus = await transaction.activityStatus.findUnique({
          where: { id: activityData.statusId },
          select: { code: true },
        });
        await reconcileActivityEmailReminders(
          transaction,
          activityId,
          activityData.startsAt,
          nextStatus?.code ?? "PLANNED",
        );
        return queueActivityNotification(transaction, {
          eventId: audit.id,
          kind:
            existing.assignedToId !== nextAssignedToId
              ? "ACTIVITY_REASSIGNED"
              : existing.statusId !== activityData.statusId
                ? "ACTIVITY_STATUS_CHANGED"
                : "ACTIVITY_UPDATED",
          activityId,
          actorId: user.id,
          previousAssignedToId: existing.assignedToId,
          previousStatus:
            existing.statusId !== activityData.statusId
              ? existing.status?.name
              : undefined,
        });
      },
    );
    await dispatchBestEffort(notificationIds);
    revalidateActivityRoutes();
    return { success: true, activityId };
  } catch (error) {
    return toActionFailure(error);
  }
}

export async function changeActivityStatus(
  input: ActivityStatusInput,
): Promise<ActivityActionResult> {
  const user = await getCurrentUser();
  if (!user) return { success: false, errorCode: "UNAUTHORIZED" };
  const parsedInput = activityStatusInputSchema.safeParse(input);
  if (!parsedInput.success)
    return validationFailure(parsedInput.error.flatten().fieldErrors);

  try {
    const existing = await getPrisma().activity.findUnique({
      where: { id: parsedInput.data.activityId },
      select: {
        id: true,
        countryId: true,
        teamId: true,
        statusId: true,
        status: { select: { name: true } },
        workLog: { select: { id: true } },
      },
    });
    if (!existing) throw new ActivityDomainError("NOT_FOUND");
    await requirePermission(user.id, "activity:update", existing);
    const status = await getPrisma().activityStatus.findFirst({
      where: {
        id: parsedInput.data.statusId,
        isActive: true,
        code: { not: "CANCELLED" },
      },
      select: { id: true, code: true, name: true },
    });
    if (!status) throw new ActivityDomainError("NOT_FOUND");
    const notificationIds = await getPrisma().$transaction(
      async (transaction) => {
        await transaction.activity.update({
          where: { id: existing.id },
          data: {
            statusId: status.id,
            ...(existing.workLog
              ? { workLogStatusOverrideAt: new Date() }
              : {}),
          },
        });
        const audit = await transaction.auditLog.create({
          data: {
            actorId: user.id,
            entityType: "Activity",
            entityId: existing.id,
            action: "CHANGE_ACTIVITY_STATUS",
            metadata: {
              from: existing.statusId,
              to: status.id,
              ...(existing.workLog
                ? {
                    workLogId: existing.workLog.id,
                    automaticWorkLogSyncBlocked: true,
                  }
                : {}),
            },
          },
          select: { id: true },
        });
        const activity = await transaction.activity.findUnique({
          where: { id: existing.id },
          select: { startsAt: true },
        });
        if (activity) {
          await reconcileActivityEmailReminders(
            transaction,
            existing.id,
            activity.startsAt,
            status.code,
          );
        }
        return queueActivityNotification(transaction, {
          eventId: audit.id,
          kind: "ACTIVITY_STATUS_CHANGED",
          activityId: existing.id,
          actorId: user.id,
          previousStatus: existing.status?.name,
        });
      },
    );
    await dispatchBestEffort(notificationIds);
    revalidateActivityRoutes();
    return { success: true, activityId: existing.id };
  } catch (error) {
    return toActionFailure(error);
  }
}

export async function resynchronizeActivityWithWorkLog(
  input: ResynchronizeActivityWorkLogInput,
): Promise<ActivityActionResult> {
  const user = await getCurrentUser();
  if (!user) return { success: false, errorCode: "UNAUTHORIZED" };
  const parsedInput = resynchronizeActivityWorkLogInputSchema.safeParse(input);
  if (!parsedInput.success)
    return validationFailure(parsedInput.error.flatten().fieldErrors);

  try {
    const existing = await getPrisma().activity.findUnique({
      where: { id: parsedInput.data.activityId },
      select: {
        id: true,
        countryId: true,
        teamId: true,
        workLog: { select: { id: true, status: true } },
      },
    });
    if (!existing?.workLog) throw new ActivityDomainError("NOT_FOUND");
    const workLog = existing.workLog;
    await requirePermission(user.id, "activity:update", existing);
    const permissions = await getEffectivePermissions(user.id, {
      countryId: existing.countryId,
      teamId: existing.teamId,
    });
    if (
      !permissions.roles.includes("ADMIN") ||
      !permissions.can("worklog:admin-update")
    ) {
      throw new Error("FORBIDDEN");
    }

    const notificationIds = await getPrisma().$transaction(
      async (transaction) => {
        await transaction.activity.update({
          where: { id: existing.id },
          data: { workLogStatusOverrideAt: null },
        });
        await transaction.auditLog.create({
          data: {
            actorId: user.id,
            entityType: "Activity",
            entityId: existing.id,
            action: "RESYNCHRONIZE_ACTIVITY_WITH_WORK_LOG",
            metadata: { workLogId: workLog.id },
          },
        });
        const synchronization = await synchronizeActivityFromWorkLog({
          transaction,
          activityId: existing.id,
          workLogId: workLog.id,
          actorId: user.id,
          workLogStatus: workLog.status,
          queueActivityNotification,
        });
        return synchronization?.notificationIds ?? [];
      },
    );
    await dispatchBestEffort(notificationIds);
    revalidateActivityRoutes();
    return { success: true, activityId: existing.id };
  } catch (error) {
    return toActionFailure(error);
  }
}

export async function cancelActivity(
  input: ActivityCancelInput,
): Promise<ActivityActionResult> {
  const user = await getCurrentUser();
  if (!user) return { success: false, errorCode: "UNAUTHORIZED" };
  const parsedInput = activityCancelInputSchema.safeParse(input);
  if (!parsedInput.success)
    return validationFailure(parsedInput.error.flatten().fieldErrors);

  try {
    const existing = await getPrisma().activity.findUnique({
      where: { id: parsedInput.data.activityId },
      select: {
        id: true,
        countryId: true,
        teamId: true,
        status: { select: { name: true } },
        workLog: { select: { id: true } },
      },
    });
    if (!existing) throw new ActivityDomainError("NOT_FOUND");
    await requirePermission(user.id, "activity:update", existing);
    const status = await getPrisma().activityStatus.findUnique({
      where: { code: "CANCELLED" },
      select: { id: true, code: true },
    });
    if (!status) throw new ActivityDomainError("NOT_FOUND");
    const notificationIds = await getPrisma().$transaction(
      async (transaction) => {
        await transaction.activity.update({
          where: { id: existing.id },
          data: {
            statusId: status.id,
            ...(existing.workLog
              ? { workLogStatusOverrideAt: new Date() }
              : {}),
          },
        });
        const audit = await transaction.auditLog.create({
          data: {
            actorId: user.id,
            entityType: "Activity",
            entityId: existing.id,
            action: "CANCEL_ACTIVITY",
            metadata: existing.workLog
              ? {
                  workLogId: existing.workLog.id,
                  automaticWorkLogSyncBlocked: true,
                }
              : undefined,
          },
          select: { id: true },
        });
        const activity = await transaction.activity.findUnique({
          where: { id: existing.id },
          select: { startsAt: true },
        });
        if (activity) {
          await reconcileActivityEmailReminders(
            transaction,
            existing.id,
            activity.startsAt,
            status.code,
          );
        }
        return queueActivityNotification(transaction, {
          eventId: audit.id,
          kind: "ACTIVITY_CANCELLED",
          activityId: existing.id,
          actorId: user.id,
          previousStatus: existing.status?.name,
        });
      },
    );
    await dispatchBestEffort(notificationIds);
    revalidateActivityRoutes();
    return { success: true, activityId: existing.id };
  } catch (error) {
    return toActionFailure(error);
  }
}

const agendaSearchSchema = z.object({
  query: z.string().trim().max(160),
  country: z.string().cuid().optional(),
  customer: z.string().cuid().optional(),
  technician: z.string().cuid().optional(),
  status: z.string().cuid().optional(),
  priority: z.string().cuid().optional(),
  quickFilter: z.enum(["all", "today", "mine", "unassigned", "pending"]),
  from: z.number().int().min(0).max(8.64e15).optional(),
  to: z.number().int().min(0).max(8.64e15).optional(),
  page: z.number().int().min(1).max(1_000_000),
});

export async function findAgendaActivities(
  input: z.input<typeof agendaSearchSchema>,
) {
  const parsed = agendaSearchSchema.safeParse(input);
  if (!parsed.success) return { success: false } as const;
  try {
    const user = await getCurrentUser();
    if (!user) return { success: false } as const;
    return {
      success: true,
      ...(await searchAgendaActivities(user.id, parsed.data)),
    } as const;
  } catch {
    return { success: false } as const;
  }
}

export async function listActivityEntries(
  activityId: string,
  kind: "comments" | "audit",
  requestedPage: number,
): Promise<
  | {
      success: true;
      page: number;
      pageSize: number;
      total: number;
      comments: ActivityCommentPresentation[];
      audit: ActivityAuditPresentation[];
    }
  | { success: false }
> {
  if (
    !/^c[a-z0-9]{1,64}$/i.test(activityId) ||
    !Number.isSafeInteger(requestedPage) ||
    requestedPage < 1 ||
    (kind !== "comments" && kind !== "audit")
  ) {
    return { success: false };
  }
  try {
    const user = await getCurrentUser();
    if (!user) return { success: false };
    const prisma = getPrisma();
    const resource = await prisma.activity.findUnique({
      where: { id: activityId },
      select: { countryId: true, teamId: true },
    });
    if (!resource) return { success: false };
    const permissions = await getEffectivePermissions(user.id, resource);
    if (
      !permissions.can("activity:read") ||
      (kind === "audit" && !permissions.can("audit:read"))
    )
      return { success: false };
    const auditWhere = { entityType: "Activity", entityId: activityId };
    const total =
      kind === "audit"
        ? await prisma.auditLog.count({ where: auditWhere })
        : await prisma.activityComment.count({ where: { activityId } });
    const pageSize = 20;
    const page = Math.min(
      requestedPage,
      Math.max(1, Math.ceil(total / pageSize)),
    );
    const window = {
      skip: (page - 1) * pageSize,
      take: pageSize,
      orderBy: [{ createdAt: "desc" as const }, { id: "desc" as const }],
    };
    const comments =
      kind === "comments"
        ? await prisma.activityComment.findMany({
            ...window,
            where: { activityId },
            select: {
              id: true,
              body: true,
              createdAt: true,
              author: { select: { id: true, email: true, name: true } },
            },
          })
        : [];
    const audit =
      kind === "audit"
        ? await prisma.auditLog.findMany({
            ...window,
            where: auditWhere,
            select: { id: true, action: true, actorId: true, createdAt: true },
          })
        : [];
    return {
      success: true,
      page,
      pageSize,
      total,
      comments: comments.map((entry) => ({
        ...entry,
        createdAt: entry.createdAt.toISOString(),
      })),
      audit: audit.map((entry) => ({
        ...entry,
        createdAt: entry.createdAt.toISOString(),
      })),
    };
  } catch {
    return { success: false };
  }
}

export async function addActivityComment(
  input: ActivityCommentInput,
): Promise<ActivityActionResult> {
  const user = await getCurrentUser();
  if (!user) return { success: false, errorCode: "UNAUTHORIZED" };
  const parsedInput = activityCommentInputSchema.safeParse(input);
  if (!parsedInput.success)
    return validationFailure(parsedInput.error.flatten().fieldErrors);

  try {
    const activity = await getPrisma().activity.findUnique({
      where: { id: parsedInput.data.activityId },
      select: { id: true, countryId: true, teamId: true },
    });
    if (!activity) throw new ActivityDomainError("NOT_FOUND");
    await requirePermission(user.id, "activity:comment", activity);
    const result = await getPrisma().$transaction(async (transaction) => {
      const created = await transaction.activityComment.create({
        data: {
          activityId: activity.id,
          authorId: user.id,
          body: parsedInput.data.body,
        },
        select: { id: true },
      });
      const audit = await transaction.auditLog.create({
        data: {
          actorId: user.id,
          entityType: "Activity",
          entityId: activity.id,
          action: "COMMENT_ACTIVITY",
          metadata: { commentId: created.id },
        },
        select: { id: true },
      });
      const notificationIds = await queueActivityNotification(transaction, {
        eventId: audit.id,
        kind: "ACTIVITY_COMMENTED",
        activityId: activity.id,
        actorId: user.id,
        commentExcerpt: parsedInput.data.body,
      });
      return { comment: created, notificationIds };
    });
    await dispatchBestEffort(result.notificationIds);
    revalidateActivityRoutes();
    return {
      success: true,
      activityId: activity.id,
      commentId: result.comment.id,
    };
  } catch (error) {
    return toActionFailure(error);
  }
}
