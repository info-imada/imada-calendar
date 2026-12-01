"use server";

import { Prisma, WorkLogStatus } from "@prisma/client";
import { revalidatePath } from "next/cache";

import { getCurrentUser } from "@/lib/auth";
import { synchronizeActivityFromWorkLog } from "@/lib/activities/work-log-activity-sync";
import { getActivityStatusRestoreDecision } from "@/lib/activities/work-log-status-sync";
import {
  assertControlHorarioSharedMutationCompatible,
  assertControlHorarioTransactionCompatible,
  getControlHorarioConfig,
} from "@/lib/control-horario/connection";
import {
  resolveControlHorarioCustomer,
  resolveControlHorarioLocation,
} from "@/lib/control-horario/customer-resolver";
import { isControlHorarioDomainError } from "@/lib/control-horario/errors";
import { resolveControlHorarioIdentity } from "@/lib/control-horario/identity-resolver";
import { assertControlHorarioWriteContract } from "@/lib/control-horario/schema-guard";
import {
  completeControlHorarioWorkLog,
  createControlHorarioWorkLog,
  createPrismaControlHorarioExecutor,
  findControlHorarioWorkLogAttachment,
  finishControlHorarioWorkLog,
  readControlHorarioWorkLogForOwner,
  resetControlHorarioWorkLogStart,
  updateControlHorarioWorkLog,
} from "@/lib/control-horario/work-log-writer";
import { getEffectivePermissions, requirePermission } from "@/lib/permissions";
import { queueActivityNotification } from "@/lib/notifications/activity-notifications";
import { dispatchNotificationIds } from "@/lib/notifications/dispatcher";
import {
  createWorkLogInAppNotification,
  queueWorkLogNotification,
} from "@/lib/notifications/work-log-notifications";
import { getPrisma } from "@/lib/prisma";
import { deleteR2Objects, headR2Object } from "@/lib/storage/r2";
import {
  adminUpdateWorkLogInputSchema,
  completeWorkLogInputSchema,
  cancelWorkLogInputSchema,
  deleteWorkLogInputSchema,
  draftWorkLogInputSchema,
  finishWorkLogInputSchema,
  resetWorkLogStartInputSchema,
  startWorkLogInputSchema,
  unlinkWorkLogInputSchema,
  type AdminUpdateWorkLogInput,
  type CompleteWorkLogInput,
  type CancelWorkLogInput,
  type DeleteWorkLogInput,
  type DraftWorkLogInput,
  type FinishWorkLogInput,
  type ResetWorkLogStartInput,
  type StartWorkLogInput,
  type UnlinkWorkLogInput,
} from "@/lib/validations/work-log";
import { resolveWorkLogStartMode } from "@/lib/work-logs/policy";
import { getWorkDate, isStartResetAllowed } from "@/lib/work-logs/time";

type WorkLogErrorCode =
  | "CONTROL_HORARIO_REQUIRED"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "VALIDATION"
  | "CONFLICT"
  | "NOT_FOUND"
  | "UNEXPECTED";
type WorkLogFieldErrors = Record<string, string[] | undefined>;

export type WorkLogActionResult =
  | {
      success: true;
      workLogId: string;
      status: "IN_PROGRESS" | "COMPLETION_PENDING" | "COMPLETED" | "CANCELLED";
      durationMinutes?: number;
      activityId?: string | null;
    }
  | {
      success: false;
      errorCode: WorkLogErrorCode;
      fieldErrors?: WorkLogFieldErrors;
    };

class WorkLogDomainError extends Error {
  constructor(
    readonly code: Exclude<
      WorkLogErrorCode,
      "UNAUTHORIZED" | "VALIDATION" | "UNEXPECTED"
    >,
  ) {
    super(code);
  }
}

// The work-log lifecycle persists audit and outbox rows atomically. The default
// Prisma interactive-transaction timeout (5 seconds) is too short for the
// remotely hosted MariaDB connection used by Calendar.
const workLogTransactionOptions = {
  maxWait: 10_000,
  timeout: 20_000,
} as const;

function validationFailure(
  fieldErrors: WorkLogFieldErrors,
): WorkLogActionResult {
  return { success: false, errorCode: "VALIDATION", fieldErrors };
}

function toActionFailure(error: unknown): WorkLogActionResult {
  if (error instanceof WorkLogDomainError)
    return { success: false, errorCode: error.code };
  if (isControlHorarioDomainError(error)) {
    if (
      error.code === "ACTIVE_WORK_LOG_EXISTS" ||
      error.code === "CONTROL_HORARIO_WORK_LOG_STATE_CONFLICT"
    ) {
      return { success: false, errorCode: "CONFLICT" };
    }
    if (
      error.code === "LEGACY_IDENTITY_REQUIRED" ||
      error.code === "LEGACY_USER_NOT_FOUND" ||
      error.code === "CUSTOMER_MAPPING_REQUIRED" ||
      error.code === "LOCATION_MAPPING_REQUIRED"
    ) {
      return { success: false, errorCode: "FORBIDDEN" };
    }
    console.error("Control Horario work log operation failed", {
      code: error.code,
    });
    return { success: false, errorCode: "UNEXPECTED" };
  }
  if (error instanceof Error && error.message === "FORBIDDEN")
    return { success: false, errorCode: "FORBIDDEN" };
  if (typeof error === "object" && error && "code" in error) {
    if (error.code === "P2002" || error.code === "P2034")
      return { success: false, errorCode: "CONFLICT" };
    if (error.code === "P2025")
      return { success: false, errorCode: "NOT_FOUND" };
  }
  console.error("Work log operation failed", error);
  return { success: false, errorCode: "UNEXPECTED" };
}

function revalidateWorkLogRoutes() {
  revalidatePath("/");
  revalidatePath("/work-logs");
  revalidatePath("/activities");
  revalidatePath("/calendar");
}

async function dispatchBestEffort(ids: string[]) {
  if (!ids.length) return;
  try {
    await dispatchNotificationIds(ids);
  } catch (error) {
    console.error("Work log notification dispatch failed", error);
  }
}

function dateOnlyUtc(workDate: string) {
  return new Date(`${workDate}T00:00:00.000Z`);
}

function isSharedControlHorarioWorkLogId(workLogId: string) {
  // Numeric shape selects only the bridge lookup below; source is established
  // by that server-side link and owner check, never by the client ID alone.
  return /^\d+$/.test(workLogId);
}

function asCalendarWorkLogStatus(
  status: "in_progress" | "completion_pending" | "completed",
) {
  if (status === "in_progress") return WorkLogStatus.IN_PROGRESS;
  if (status === "completion_pending") return WorkLogStatus.COMPLETION_PENDING;
  return WorkLogStatus.COMPLETED;
}

async function getSharedControlHorarioWorkLogForMutation(
  transaction: Prisma.TransactionClient,
  user: NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>,
  workLogId: string,
  permission: string,
  source?: "CALENDAR" | "CONTROL_HORARIO",
) {
  const link = await transaction.controlHorarioWorkLogLink.findUnique({
    where: { workLogId: BigInt(workLogId) },
    select: {
      activityId: true,
      activity: {
        select: {
          countryId: true,
          teamId: true,
          country: { select: { name: true } },
          team: { select: { name: true } },
          customer: { select: { name: true } },
        },
      },
    },
  });
  if (source === "CALENDAR" || (!link && source !== "CONTROL_HORARIO"))
    throw new WorkLogDomainError("NOT_FOUND");

  await requirePermission(
    user.id,
    permission,
    link ? resource(link.activity.countryId, link.activity.teamId) : undefined,
  );
  const identity = await resolveControlHorarioIdentity(user.id);
  const workLog = await readControlHorarioWorkLogForOwner(
    createPrismaControlHorarioExecutor(transaction),
    { workLogId: BigInt(workLogId), legacyUserId: identity.legacyUserId },
  );
  if (!workLog) throw new WorkLogDomainError("NOT_FOUND");
  return { link, identity, workLog };
}

function sharedNotificationInput(input: {
  user: NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;
  workLogId: string;
  existing: Awaited<
    ReturnType<typeof getSharedControlHorarioWorkLogForMutation>
  >;
  status: WorkLogStatus;
  customerName?: string | null;
  completedAt?: Date | null;
  attachments: { id: string; originalName: string; mimeType: string }[];
}) {
  const { existing } = input;
  return {
    source: "CONTROL_HORARIO" as const,
    id: input.workLogId,
    technician: {
      id: input.user.id,
      name: input.user.name,
      email: existing.identity.legacyEmail || input.user.email,
    },
    country: existing.link?.activity.country?.name ?? "Sin país",
    team: existing.link?.activity.team?.name ?? null,
    customer:
      input.customerName ?? existing.link?.activity.customer?.name ?? null,
    location: existing.workLog.location,
    reference: existing.workLog.machineReference,
    workDate: existing.workLog.workDate,
    timezone: existing.workLog.timezone,
    startedAt: existing.workLog.startedAt.toISOString(),
    endedAt: existing.workLog.endedAt?.toISOString() ?? null,
    completedAt:
      input.completedAt?.toISOString() ??
      existing.workLog.completedAt?.toISOString() ??
      null,
    durationMinutes: existing.workLog.durationMinutes,
    status: input.status,
    description: existing.workLog.description,
    attachments: input.attachments,
    resource: existing.link
      ? {
          countryId: existing.link.activity.countryId,
          teamId: existing.link.activity.teamId,
        }
      : undefined,
  };
}

function resource(countryId: string, teamId?: string | null) {
  return { countryId, teamId: teamId ?? undefined };
}

async function validateCustomerReferences(
  transaction: Prisma.TransactionClient,
  input: { customerId?: string; customerLocationId?: string },
  options: { requireCustomer?: boolean } = {},
) {
  if (options.requireCustomer && !input.customerId)
    throw new WorkLogDomainError("NOT_FOUND");
  if (!input.customerId) {
    if (input.customerLocationId) throw new WorkLogDomainError("NOT_FOUND");
    return;
  }
  const customer = await transaction.customer.findFirst({
    where: { id: input.customerId, isActive: true },
    select: { id: true, name: true },
  });
  if (!customer) throw new WorkLogDomainError("NOT_FOUND");
  if (input.customerLocationId) {
    const location = await transaction.customerLocation.findFirst({
      where: {
        id: input.customerLocationId,
        customerId: customer.id,
        isActive: true,
      },
      select: { id: true },
    });
    if (!location) throw new WorkLogDomainError("NOT_FOUND");
  }
  return customer;
}

async function validateAttachments(
  transaction: Prisma.TransactionClient,
  userId: string,
  workLogId: string,
  attachmentIds: string[],
) {
  const uniqueIds = [...new Set(attachmentIds)];
  if (uniqueIds.length !== attachmentIds.length)
    throw new WorkLogDomainError("CONFLICT");
  if (!uniqueIds.length) return;
  const attachments = await transaction.workLogAttachment.findMany({
    where: { id: { in: uniqueIds }, workLogId, userId, activityId: null },
    select: { id: true, objectKey: true, mimeType: true, sizeBytes: true },
  });
  if (attachments.length !== uniqueIds.length || attachments.length > 5)
    throw new WorkLogDomainError("FORBIDDEN");
  for (const attachment of attachments) {
    try {
      const metadata = await headR2Object(attachment.objectKey);
      if (
        (metadata.ContentLength ?? -1) !== attachment.sizeBytes ||
        (metadata.ContentType && metadata.ContentType !== attachment.mimeType)
      ) {
        throw new WorkLogDomainError("CONFLICT");
      }
    } catch (error) {
      if (error instanceof WorkLogDomainError) throw error;
      throw new WorkLogDomainError("CONFLICT");
    }
  }
}

async function validateSharedControlHorarioAttachments(
  transaction: Prisma.TransactionClient,
  input: { workLogId: bigint; legacyUserId: bigint; attachmentIds: string[] },
): Promise<{ id: string; originalName: string; mimeType: string }[]> {
  const uniqueIds = [...new Set(input.attachmentIds)];
  if (uniqueIds.length !== input.attachmentIds.length || uniqueIds.length > 5) {
    throw new WorkLogDomainError("CONFLICT");
  }
  const executor = createPrismaControlHorarioExecutor(transaction);
  const attachments = [] as {
    id: string;
    originalName: string;
    mimeType: string;
  }[];
  for (const attachmentId of uniqueIds) {
    if (!/^\d+$/.test(attachmentId)) throw new WorkLogDomainError("FORBIDDEN");
    const attachment = await findControlHorarioWorkLogAttachment(executor, {
      workLogId: input.workLogId,
      attachmentId: BigInt(attachmentId),
    });
    if (!attachment || attachment.legacyUserId !== input.legacyUserId) {
      throw new WorkLogDomainError("FORBIDDEN");
    }
    try {
      const metadata = await headR2Object(attachment.objectKey);
      if (
        (metadata.ContentLength ?? -1) !== attachment.sizeBytes ||
        (metadata.ContentType && metadata.ContentType !== attachment.mimeType)
      ) {
        throw new WorkLogDomainError("CONFLICT");
      }
    } catch (error) {
      if (error instanceof WorkLogDomainError) throw error;
      throw new WorkLogDomainError("CONFLICT");
    }
    attachments.push({
      id: attachment.id.toString(),
      originalName: attachment.originalName,
      mimeType: attachment.mimeType,
    });
  }
  return attachments;
}

async function getWorkLogForMutation(
  transaction: Prisma.TransactionClient,
  workLogId: string,
) {
  return transaction.workLog.findUnique({
    where: { id: workLogId },
    select: {
      id: true,
      userId: true,
      activityId: true,
      countryId: true,
      teamId: true,
      status: true,
      timezone: true,
      startedAt: true,
      endedAt: true,
      activeKey: true,
      startResetUsedAt: true,
      draftNotifiedAt: true,
      activityStatusBeforeStartId: true,
      cancelledAt: true,
    },
  });
}

async function assertOwnerPermission(
  userId: string,
  existing: { userId: string; countryId: string; teamId: string | null },
  permission: string,
) {
  if (existing.userId !== userId) throw new WorkLogDomainError("FORBIDDEN");
  await requirePermission(
    userId,
    permission,
    resource(existing.countryId, existing.teamId),
  );
}

async function startSharedControlHorarioWorkLog(
  user: NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>,
  activityId: string,
  now: Date,
) {
  // The external probe is deliberately performed before writes. The transaction
  // below still owns both the raw `work_logs` insert and Calendar metadata.
  assertControlHorarioTransactionCompatible();
  await assertControlHorarioWriteContract();

  return getPrisma().$transaction(async (transaction) => {
    await transaction.$queryRaw`SELECT id FROM calendar_users WHERE id = ${user.id} FOR UPDATE`;
    const current = await transaction.user.findUnique({ where: { id: user.id }, select: { credentialAuthority: true, accessStatus: true } });
    if (current?.credentialAuthority !== "CONTROL_HORARIO" || current.accessStatus !== "ACTIVE") {
      throw new WorkLogDomainError("FORBIDDEN");
    }
    await transaction.$queryRaw`SELECT id FROM calendar_activities WHERE id = ${activityId} FOR UPDATE`;
    if (
      await transaction.workLog.findFirst({
        where: { userId: user.id, activeKey: { not: null } },
        select: { id: true },
      })
    ) {
      throw new WorkLogDomainError("CONFLICT");
    }
    const activity = await transaction.activity.findUnique({
      where: { id: activityId },
      select: {
        id: true,
        countryId: true,
        teamId: true,
        customerId: true,
        partNumber: true,
        createdById: true,
        statusId: true,
        status: { select: { code: true } },
        journeyId: true,
        workLog: { select: { id: true } },
        controlHorarioWorkLogLink: { select: { id: true } },
      },
    });
    if (!activity) throw new WorkLogDomainError("NOT_FOUND");
    if (activity.journeyId || activity.workLog || activity.controlHorarioWorkLogLink) {
      throw new WorkLogDomainError("CONFLICT");
    }
    if (["COMPLETED", "CANCELLED", "BLOCKED"].includes(activity.status.code)) {
      throw new WorkLogDomainError("CONFLICT");
    }
    await requirePermission(
      user.id,
      "worklog:create",
      resource(activity.countryId, activity.teamId),
    );

    const identity = await resolveControlHorarioIdentity(user.id);
    const customer = activity.customerId
      ? await resolveControlHorarioCustomer(activity.customerId)
      : null;
    const created = await createControlHorarioWorkLog(
      createPrismaControlHorarioExecutor(transaction),
      {
        legacyUserId: identity.legacyUserId,
        legacyCustomerId: customer?.legacyCustomerId ?? null,
        legacyLocationId: null,
        workDate: getWorkDate(now, user.timezone ?? "America/Panama"),
        timezone: user.timezone ?? "America/Panama",
        startedAt: now,
        machineReference: activity.partNumber,
        location: null,
        description: null,
      },
    );
    await transaction.controlHorarioWorkLogLink.create({
      data: {
        activityId: activity.id,
        workLogId: created.workLogId,
        previousActivityStatusId: activity.statusId,
      },
    });
    const sharedWorkLogId = created.workLogId.toString();
    await transaction.auditLog.create({
      data: {
        actorId: user.id,
        entityType: "ControlHorarioWorkLog",
        entityId: sharedWorkLogId,
        action: "CREATE_SHARED_WORK_LOG",
        metadata: {
          activityId: activity.id,
          countryId: activity.countryId,
          teamId: activity.teamId,
        },
      },
    });
    const synchronization = await synchronizeActivityFromWorkLog({
      transaction,
      activityId: activity.id,
      workLogId: sharedWorkLogId,
      actorId: user.id,
      workLogStatus: WorkLogStatus.IN_PROGRESS,
      queueActivityNotification,
    });
    await createWorkLogInAppNotification(transaction, {
      eventId: `started:control_horario:${sharedWorkLogId}`,
      kind: "WORK_LOG_STARTED",
      workLogId: sharedWorkLogId,
      source: "CONTROL_HORARIO",
      actorId: user.id,
      recipients: [activity.createdById],
      title: "Registro de tarea iniciado",
      body: "Se inició un registro de tarea para una actividad asignada.",
    });
    return {
      id: sharedWorkLogId,
      status: WorkLogStatus.IN_PROGRESS,
      activityId: activity.id,
      notificationIds: synchronization?.notificationIds ?? [],
    };
  }, workLogTransactionOptions);
}

export async function startWorkLog(
  input: StartWorkLogInput,
): Promise<WorkLogActionResult> {
  const user = await getCurrentUser();
  if (!user) return { success: false, errorCode: "UNAUTHORIZED" };
  const parsed = startWorkLogInputSchema.safeParse(input);
  if (!parsed.success)
    return validationFailure(parsed.error.flatten().fieldErrors);

  const activitySelection = "activityId" in parsed.data ? parsed.data : null;
  const territorySelection = "countryId" in parsed.data ? parsed.data : null;
  const now = new Date();
  try {
    const sharedWritesEnabled = getControlHorarioConfig().writesEnabled;
    if (activitySelection && resolveWorkLogStartMode(user, sharedWritesEnabled) === "SHARED_ACTIVITY") {
      const created = await startSharedControlHorarioWorkLog(
        user,
        activitySelection.activityId,
        now,
      );
      await dispatchBestEffort(created.notificationIds);
      revalidateWorkLogRoutes();
      return {
        success: true,
        workLogId: created.id,
        status: created.status,
        activityId: created.activityId,
      };
    }
    const result = await getPrisma().$transaction(async (transaction) => {
      await transaction.$queryRaw`SELECT id FROM calendar_users WHERE id = ${user.id} FOR UPDATE`;
      const [identity, current] = await Promise.all([
        transaction.legacyIdentity.findUnique({ where: { userId: user.id }, select: { source: true } }),
        transaction.user.findUnique({ where: { id: user.id }, select: { accessStatus: true, credentialAuthority: true } }),
      ]);
      if (current?.accessStatus !== "ACTIVE") throw new WorkLogDomainError("FORBIDDEN");
      // A historical account may still start a PHP journey after any read.
      const mode = resolveWorkLogStartMode({ ...current, legacyIdentity: identity }, sharedWritesEnabled);
      if (mode === "CONTROL_HORARIO" || mode === "SHARED_ACTIVITY") throw new WorkLogDomainError("CONTROL_HORARIO_REQUIRED");
      if (mode !== "IMADA" || current.credentialAuthority !== user.credentialAuthority) throw new WorkLogDomainError("FORBIDDEN");

      if (activitySelection) await transaction.$queryRaw`SELECT id FROM calendar_activities WHERE id = ${activitySelection.activityId} FOR UPDATE`;
      const activity = activitySelection ? await transaction.activity.findUnique({
        where: { id: activitySelection.activityId },
        select: {
          id: true,
          countryId: true,
          teamId: true,
          customerId: true,
          partNumber: true,
          createdById: true,
          statusId: true,
          status: { select: { code: true } },
          journeyId: true,
          workLog: { select: { id: true } },
          controlHorarioWorkLogLink: { select: { id: true } },
        },
      }) : null;
      if (activitySelection && !activity) throw new WorkLogDomainError("NOT_FOUND");
      if (activity?.journeyId || activity?.workLog || activity?.controlHorarioWorkLogLink) throw new WorkLogDomainError("CONFLICT");
      if (
        activity && ["COMPLETED", "CANCELLED", "BLOCKED"].includes(activity.status.code)
      ) {
        throw new WorkLogDomainError("CONFLICT");
      }
      const countryId = activity?.countryId ?? territorySelection?.countryId;
      const teamId = activity?.teamId ?? territorySelection?.teamId ?? null;
      if (!countryId) throw new WorkLogDomainError("NOT_FOUND");
      if (territorySelection) {
        const territory = teamId
          ? await transaction.team.findFirst({ where: { id: teamId, countryId }, select: { id: true } })
          : await transaction.country.findUnique({ where: { id: countryId }, select: { id: true } });
        if (!territory) throw new WorkLogDomainError("NOT_FOUND");
        const permissions = await getEffectivePermissions(user.id, resource(countryId, teamId), transaction);
        if (!permissions.can("worklog:create")) throw new WorkLogDomainError("FORBIDDEN");
      } else {
        await requirePermission(user.id, "worklog:create", resource(countryId, teamId));
      }
      const active = await transaction.workLog.findFirst({
        where: { userId: user.id, activeKey: { not: null } },
        select: { id: true },
      });
      if (active) throw new WorkLogDomainError("CONFLICT");
      const created = await transaction.workLog.create({
        data: {
          userId: user.id,
          activityId: activity?.id ?? null,
          countryId,
          teamId,
          customerId: activity?.customerId ?? null,
          machineReference: activity?.partNumber ?? null,
          activityStatusBeforeStartId: activity?.statusId ?? null,
          workDate: dateOnlyUtc(
            getWorkDate(now, user.timezone ?? "America/Panama"),
          ),
          timezone: user.timezone ?? "America/Panama",
          startedAt: now,
          status: WorkLogStatus.IN_PROGRESS,
          activeKey: user.id,
        },
        select: { id: true, status: true, activityId: true },
      });
      await transaction.auditLog.create({
        data: {
          actorId: user.id,
          entityType: "WorkLog",
          entityId: created.id,
          action: "CREATE_WORK_LOG",
          metadata: { activityId: created.activityId, countryId, teamId },
        },
      });
      const synchronization = created.activityId
        ? await synchronizeActivityFromWorkLog({
            transaction,
            activityId: created.activityId,
            workLogId: created.id,
            actorId: user.id,
            workLogStatus: WorkLogStatus.IN_PROGRESS,
            queueActivityNotification,
          })
        : null;
      if (activity) await createWorkLogInAppNotification(transaction, {
        eventId: `started:${created.id}`,
        kind: "WORK_LOG_STARTED",
        workLogId: created.id,
        source: "CALENDAR",
        actorId: user.id,
        recipients: [activity.createdById],
        title: "Registro de tarea iniciado",
        body: "Se inició un registro de tarea para una actividad asignada.",
      });
      return {
        created,
        notificationIds: synchronization?.notificationIds ?? [],
      };
    }, workLogTransactionOptions);
    await dispatchBestEffort(result.notificationIds);
    revalidateWorkLogRoutes();
    return {
      success: true,
      workLogId: result.created.id,
      status: result.created.status,
      activityId: result.created.activityId,
    };
  } catch (error) {
    return toActionFailure(error);
  }
}

export async function saveWorkLogDraft(
  input: DraftWorkLogInput,
): Promise<WorkLogActionResult> {
  const user = await getCurrentUser();
  if (!user) return { success: false, errorCode: "UNAUTHORIZED" };
  const parsed = draftWorkLogInputSchema.safeParse(input);
  if (!parsed.success)
    return validationFailure(parsed.error.flatten().fieldErrors);
  if (
    parsed.data.source === "CONTROL_HORARIO" &&
    !isSharedControlHorarioWorkLogId(parsed.data.workLogId)
  ) {
    return { success: false, errorCode: "NOT_FOUND" };
  }
  try {
    if (isSharedControlHorarioWorkLogId(parsed.data.workLogId)) {
      assertControlHorarioSharedMutationCompatible();
      await assertControlHorarioWriteContract();
      const result = await getPrisma().$transaction(async (transaction) => {
        const existing = await getSharedControlHorarioWorkLogForMutation(
          transaction,
          user,
          parsed.data.workLogId,
          "worklog:update",
          parsed.data.source,
        );
        if (existing.workLog.status === "completed")
          throw new WorkLogDomainError("CONFLICT");
        await validateSharedControlHorarioAttachments(transaction, {
          workLogId: existing.workLog.workLogId,
          legacyUserId: existing.identity.legacyUserId,
          attachmentIds: parsed.data.attachmentIds,
        });
        await validateCustomerReferences(transaction, parsed.data);
        const customer = parsed.data.customerId
          ? await resolveControlHorarioCustomer(parsed.data.customerId)
          : null;
        const location = parsed.data.customerLocationId
          ? await resolveControlHorarioLocation(parsed.data.customerLocationId)
          : null;
        await updateControlHorarioWorkLog(
          createPrismaControlHorarioExecutor(transaction),
          {
            workLogId: existing.workLog.workLogId,
            legacyUserId: existing.identity.legacyUserId,
            legacyCustomerId:
              customer?.legacyCustomerId ?? existing.workLog.legacyCustomerId,
            legacyLocationId:
              location?.legacyLocationId ??
              (customer &&
              customer.legacyCustomerId !== existing.workLog.legacyCustomerId
                ? null
                : existing.workLog.legacyLocationId),
            machineReference:
              parsed.data.machineReference === undefined
                ? existing.workLog.machineReference
                : parsed.data.machineReference || null,
            location:
              parsed.data.location === undefined
                ? existing.workLog.location
                : parsed.data.location || null,
            description:
              parsed.data.description === undefined
                ? existing.workLog.description
                : parsed.data.description || null,
            // Guardar conserva el progreso y la auditoría, pero no constituye un
            // evento de comunicación. Evitamos correo/inbox por cada ajuste.
            markDraftNotified: false,
          },
        );
        await transaction.auditLog.create({
          data: {
            actorId: user.id,
            entityType: "ControlHorarioWorkLog",
            entityId: parsed.data.workLogId,
            action: "UPDATE_SHARED_WORK_LOG_DRAFT",
            metadata: { activityId: existing.link?.activityId ?? null },
          },
        });
        return {
          status: asCalendarWorkLogStatus(existing.workLog.status),
          activityId: existing.link?.activityId ?? null,
          notificationIds: [],
        };
      }, workLogTransactionOptions);
      await dispatchBestEffort(result.notificationIds);
      revalidateWorkLogRoutes();
      return {
        success: true,
        workLogId: parsed.data.workLogId,
        status: result.status,
        activityId: result.activityId,
      };
    }
    const result = await getPrisma().$transaction(async (transaction) => {
      const existing = await getWorkLogForMutation(
        transaction,
        parsed.data.workLogId,
      );
      if (!existing) throw new WorkLogDomainError("NOT_FOUND");
      await assertOwnerPermission(user.id, existing, "worklog:update");
      if (
        existing.status === WorkLogStatus.COMPLETED ||
        existing.status === WorkLogStatus.CANCELLED
      ) {
        throw new WorkLogDomainError("CONFLICT");
      }
      await validateCustomerReferences(transaction, parsed.data);
      await validateAttachments(
        transaction,
        user.id,
        existing.id,
        parsed.data.attachmentIds,
      );
      const updated = await transaction.workLog.update({
        where: { id: existing.id },
        data: {
          ...(parsed.data.customerId !== undefined
            ? { customerId: parsed.data.customerId ?? null }
            : {}),
          ...(parsed.data.customerLocationId !== undefined
            ? { customerLocationId: parsed.data.customerLocationId ?? null }
            : {}),
          ...(parsed.data.machineReference !== undefined
            ? { machineReference: parsed.data.machineReference || null }
            : {}),
          ...(parsed.data.location !== undefined
            ? { location: parsed.data.location || null }
            : {}),
          ...(parsed.data.description !== undefined
            ? { description: parsed.data.description || null }
            : {}),
        },
        select: { id: true, status: true, activityId: true },
      });
      await transaction.auditLog.create({
        data: {
          actorId: user.id,
          entityType: "WorkLog",
          entityId: existing.id,
          action: "UPDATE_WORK_LOG_DRAFT",
        },
      });
      return { updated, notificationIds: [] };
    }, workLogTransactionOptions);
    await dispatchBestEffort(result.notificationIds);
    revalidateWorkLogRoutes();
    return {
      success: true,
      workLogId: result.updated.id,
      status: result.updated.status,
      activityId: result.updated.activityId,
    };
  } catch (error) {
    return toActionFailure(error);
  }
}

export async function resetWorkLogStart(
  input: ResetWorkLogStartInput,
): Promise<WorkLogActionResult> {
  const user = await getCurrentUser();
  if (!user) return { success: false, errorCode: "UNAUTHORIZED" };
  const parsed = resetWorkLogStartInputSchema.safeParse(input);
  if (!parsed.success)
    return validationFailure(parsed.error.flatten().fieldErrors);
  const now = new Date();
  if (
    parsed.data.source === "CONTROL_HORARIO" &&
    !isSharedControlHorarioWorkLogId(parsed.data.workLogId)
  ) {
    return { success: false, errorCode: "NOT_FOUND" };
  }
  try {
    if (isSharedControlHorarioWorkLogId(parsed.data.workLogId)) {
      assertControlHorarioSharedMutationCompatible();
      await assertControlHorarioWriteContract();
      const activityId = await getPrisma().$transaction(async (transaction) => {
        const existing = await getSharedControlHorarioWorkLogForMutation(
          transaction,
          user,
          parsed.data.workLogId,
          "worklog:update",
          parsed.data.source,
        );
        const resetAt = new Date();
        const changed = await resetControlHorarioWorkLogStart(
          createPrismaControlHorarioExecutor(transaction),
          {
            workLogId: existing.workLog.workLogId,
            legacyUserId: existing.identity.legacyUserId,
            now: resetAt,
            workDate: getWorkDate(resetAt, existing.workLog.timezone),
          },
        );
        if (!changed) throw new WorkLogDomainError("CONFLICT");
        const linkedActivityId = existing.link?.activityId ?? null;
        await transaction.auditLog.create({
          data: {
            actorId: user.id,
            entityType: "ControlHorarioWorkLog",
            entityId: parsed.data.workLogId,
            action: "RESET_SHARED_WORK_LOG_START",
            metadata: { activityId: linkedActivityId },
          },
        });
        return linkedActivityId;
      }, workLogTransactionOptions);
      revalidateWorkLogRoutes();
      return {
        success: true,
        workLogId: parsed.data.workLogId,
        status: WorkLogStatus.IN_PROGRESS,
        activityId,
      };
    }
    const result = await getPrisma().$transaction(
      async (transaction) => {
        const existing = await getWorkLogForMutation(
          transaction,
          parsed.data.workLogId,
        );
        if (!existing) throw new WorkLogDomainError("NOT_FOUND");
        await assertOwnerPermission(user.id, existing, "worklog:update");
        if (
          existing.status !== WorkLogStatus.IN_PROGRESS ||
          existing.startResetUsedAt ||
          !isStartResetAllowed(existing.startedAt, now)
        )
          throw new WorkLogDomainError("CONFLICT");
        const updated = await transaction.workLog.update({
          where: { id: existing.id },
          data: {
            startedAt: now,
            workDate: dateOnlyUtc(getWorkDate(now, existing.timezone)),
            startResetUsedAt: now,
          },
          select: { id: true, status: true, activityId: true },
        });
        await transaction.auditLog.create({
          data: {
            actorId: user.id,
            entityType: "WorkLog",
            entityId: existing.id,
            action: "RESET_WORK_LOG_START",
          },
        });
        return updated;
      },
      {
        ...workLogTransactionOptions,
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      },
    );
    revalidateWorkLogRoutes();
    return {
      success: true,
      workLogId: result.id,
      status: result.status,
      activityId: result.activityId,
    };
  } catch (error) {
    return toActionFailure(error);
  }
}

export async function finishWorkLog(
  input: FinishWorkLogInput,
): Promise<WorkLogActionResult> {
  const user = await getCurrentUser();
  if (!user) return { success: false, errorCode: "UNAUTHORIZED" };
  const parsed = finishWorkLogInputSchema.safeParse(input);
  if (!parsed.success)
    return validationFailure(parsed.error.flatten().fieldErrors);
  const now = new Date();
  if (
    parsed.data.source === "CONTROL_HORARIO" &&
    !isSharedControlHorarioWorkLogId(parsed.data.workLogId)
  ) {
    return { success: false, errorCode: "NOT_FOUND" };
  }
  try {
    if (isSharedControlHorarioWorkLogId(parsed.data.workLogId)) {
      assertControlHorarioSharedMutationCompatible();
      await assertControlHorarioWriteContract();
      const result = await getPrisma().$transaction(async (transaction) => {
        const existing = await getSharedControlHorarioWorkLogForMutation(
          transaction,
          user,
          parsed.data.workLogId,
          "worklog:finish",
          parsed.data.source,
        );
        if (
          existing.workLog.status !== "in_progress" ||
          !existing.workLog.activeKey
        ) {
          throw new WorkLogDomainError("CONFLICT");
        }
        const endedAt = new Date();
        const durationMinutes = Math.max(
          0,
          Math.floor(
            (endedAt.getTime() - existing.workLog.startedAt.getTime()) / 60_000,
          ),
        );
        await finishControlHorarioWorkLog(
          createPrismaControlHorarioExecutor(transaction),
          {
            workLogId: existing.workLog.workLogId,
            legacyUserId: existing.identity.legacyUserId,
            endedAt,
            durationMinutes,
          },
        );
        await transaction.auditLog.create({
          data: {
            actorId: user.id,
            entityType: "ControlHorarioWorkLog",
            entityId: parsed.data.workLogId,
            action: "FINISH_SHARED_WORK_LOG",
            metadata: {
              durationMinutes,
              activityId: existing.link?.activityId ?? null,
            },
          },
        });
        const synchronization =
          existing.link &&
          (await synchronizeActivityFromWorkLog({
            transaction,
            activityId: existing.link.activityId,
            workLogId: parsed.data.workLogId,
            actorId: user.id,
            workLogStatus: WorkLogStatus.COMPLETION_PENDING,
            queueActivityNotification,
          }));
        return {
          durationMinutes,
          activityId: existing.link?.activityId ?? null,
          notificationIds: synchronization?.notificationIds ?? [],
        };
      }, workLogTransactionOptions);
      await dispatchBestEffort(result.notificationIds);
      revalidateWorkLogRoutes();
      return {
        success: true,
        workLogId: parsed.data.workLogId,
        status: WorkLogStatus.COMPLETION_PENDING,
        durationMinutes: result.durationMinutes,
        activityId: result.activityId,
      };
    }
    const result = await getPrisma().$transaction(async (transaction) => {
      await transaction.$queryRaw`SELECT id FROM calendar_work_logs WHERE id = ${parsed.data.workLogId} FOR UPDATE`;
      const existing = await getWorkLogForMutation(
        transaction,
        parsed.data.workLogId,
      );
      if (!existing) throw new WorkLogDomainError("NOT_FOUND");
      await assertOwnerPermission(user.id, existing, "worklog:finish");
      if (existing.status !== WorkLogStatus.IN_PROGRESS || !existing.activeKey)
        throw new WorkLogDomainError("CONFLICT");
      const durationMinutes = Math.max(
        0,
        Math.floor((now.getTime() - existing.startedAt.getTime()) / 60_000),
      );
      const updated = await transaction.workLog.update({
        where: { id: existing.id },
        data: {
          endedAt: now,
          durationMinutes,
          status: WorkLogStatus.COMPLETION_PENDING,
          activeKey: existing.activeKey,
        },
        select: {
          id: true,
          status: true,
          activityId: true,
          durationMinutes: true,
        },
      });
      await transaction.auditLog.create({
        data: {
          actorId: user.id,
          entityType: "WorkLog",
          entityId: existing.id,
          action: "FINISH_WORK_LOG",
          metadata: { durationMinutes },
        },
      });
      const synchronization = updated.activityId
        ? await synchronizeActivityFromWorkLog({
            transaction,
            activityId: updated.activityId,
            workLogId: updated.id,
            actorId: user.id,
            workLogStatus: WorkLogStatus.COMPLETION_PENDING,
            queueActivityNotification,
          })
        : null;
      return {
        updated,
        notificationIds: synchronization?.notificationIds ?? [],
      };
    }, workLogTransactionOptions);
    await dispatchBestEffort(result.notificationIds);
    revalidateWorkLogRoutes();
    return {
      success: true,
      workLogId: result.updated.id,
      status: result.updated.status,
      durationMinutes: result.updated.durationMinutes ?? undefined,
      activityId: result.updated.activityId,
    };
  } catch (error) {
    return toActionFailure(error);
  }
}

export async function completeWorkLog(
  input: CompleteWorkLogInput | { workLogId: string; source: "CALENDAR"; useActivities: true },
): Promise<WorkLogActionResult> {
  const user = await getCurrentUser();
  if (!user) return { success: false, errorCode: "UNAUTHORIZED" };
  const useActivities = (input as { useActivities?: unknown } | null)?.useActivities === true;
  const parsed = finishWorkLogInputSchema.safeParse(input);
  const details = completeWorkLogInputSchema.safeParse(input);
  if (!parsed.success)
    return validationFailure(parsed.error.flatten().fieldErrors);
  if (!useActivities && !details.success) return validationFailure(details.error.flatten().fieldErrors);
  if (
    parsed.data.source === "CONTROL_HORARIO" &&
    !isSharedControlHorarioWorkLogId(parsed.data.workLogId)
  ) {
    return { success: false, errorCode: "NOT_FOUND" };
  }
  try {
    if (isSharedControlHorarioWorkLogId(parsed.data.workLogId)) {
      if (useActivities || !details.success) throw new WorkLogDomainError("FORBIDDEN");
      assertControlHorarioSharedMutationCompatible();
      await assertControlHorarioWriteContract();
      const result = await getPrisma().$transaction(async (transaction) => {
        const existing = await getSharedControlHorarioWorkLogForMutation(
          transaction,
          user,
          parsed.data.workLogId,
          "worklog:complete",
          parsed.data.source,
        );
        if (
          existing.workLog.status !== "completion_pending" ||
          !existing.workLog.endedAt
        ) {
          throw new WorkLogDomainError("CONFLICT");
        }
        const attachments = await validateSharedControlHorarioAttachments(
          transaction,
          {
            workLogId: existing.workLog.workLogId,
            legacyUserId: existing.identity.legacyUserId,
            attachmentIds: details.data.attachmentIds,
          },
        );
        const customerDisplay = await validateCustomerReferences(
          transaction,
          details.data,
          { requireCustomer: true },
        );
        const customer = await resolveControlHorarioCustomer(
          details.data.customerId,
        );
        const location = details.data.customerLocationId
          ? await resolveControlHorarioLocation(details.data.customerLocationId)
          : null;
        const completedAt = new Date();
        await completeControlHorarioWorkLog(
          createPrismaControlHorarioExecutor(transaction),
          {
            workLogId: existing.workLog.workLogId,
            legacyUserId: existing.identity.legacyUserId,
            legacyCustomerId: customer.legacyCustomerId,
            legacyLocationId: location?.legacyLocationId ?? null,
            machineReference: details.data.machineReference,
            location: details.data.location || null,
            description: details.data.description,
            completedAt,
          },
        );
        await transaction.auditLog.create({
          data: {
            actorId: user.id,
            entityType: "ControlHorarioWorkLog",
            entityId: parsed.data.workLogId,
            action: "COMPLETE_SHARED_WORK_LOG",
            metadata: { activityId: existing.link?.activityId ?? null },
          },
        });
        const synchronization =
          existing.link &&
          (await synchronizeActivityFromWorkLog({
            transaction,
            activityId: existing.link.activityId,
            workLogId: parsed.data.workLogId,
            actorId: user.id,
            workLogStatus: WorkLogStatus.COMPLETED,
            queueActivityNotification,
          }));
        const workLogNotificationIds = await queueWorkLogNotification(
          transaction,
          {
            eventId: `completed:control_horario:${parsed.data.workLogId}`,
            kind: "WORK_LOG_COMPLETED",
            actorId: user.id,
            sharedWorkLog: sharedNotificationInput({
              user,
              workLogId: parsed.data.workLogId,
              existing: {
                ...existing,
                workLog: {
                  ...existing.workLog,
                  legacyCustomerId: customer.legacyCustomerId,
                  legacyLocationId: location?.legacyLocationId ?? null,
                  machineReference: details.data.machineReference,
                  location: details.data.location || null,
                  description: details.data.description,
                  status: "completed",
                },
              },
              status: WorkLogStatus.COMPLETED,
              customerName: customerDisplay?.name,
              attachments,
              completedAt,
            }),
          },
        );
        return {
          durationMinutes: existing.workLog.durationMinutes ?? undefined,
          activityId: existing.link?.activityId ?? null,
          notificationIds: [
            ...(synchronization?.notificationIds ?? []),
            ...workLogNotificationIds,
          ],
        };
      }, workLogTransactionOptions);
      await dispatchBestEffort(result.notificationIds);
      revalidateWorkLogRoutes();
      return {
        success: true,
        workLogId: parsed.data.workLogId,
        status: WorkLogStatus.COMPLETED,
        durationMinutes: result.durationMinutes,
        activityId: result.activityId,
      };
    }
    const result = await getPrisma().$transaction(async (transaction) => {
      await transaction.$queryRaw`SELECT id FROM calendar_work_logs WHERE id = ${parsed.data.workLogId} FOR UPDATE`;
      const existing = await getWorkLogForMutation(
        transaction,
        parsed.data.workLogId,
      );
      if (!existing) throw new WorkLogDomainError("NOT_FOUND");
      await assertOwnerPermission(user.id, existing, "worklog:complete");
      if (
        existing.status !== WorkLogStatus.COMPLETION_PENDING ||
        !existing.endedAt
      )
        throw new WorkLogDomainError("CONFLICT");
      if (useActivities) {
        const recorded = await transaction.activity.count({
          where: { journeyId: existing.id, status: { code: "COMPLETED" } },
        });
        if (!recorded || existing.activityId) throw new WorkLogDomainError("CONFLICT");
      } else if (details.success) {
        await validateCustomerReferences(transaction, details.data, { requireCustomer: true });
        await validateAttachments(transaction, user.id, existing.id, details.data.attachmentIds);
      }
      const updated = await transaction.workLog.update({
        where: { id: existing.id },
        data: {
          ...(!useActivities && details.success ? {
            customerId: details.data.customerId,
            customerLocationId: details.data.customerLocationId ?? null,
            machineReference: details.data.machineReference,
            location: details.data.location ?? null,
            description: details.data.description,
          } : {}),
          status: WorkLogStatus.COMPLETED,
          completedAt: new Date(),
          activeKey: null,
        },
        select: {
          id: true,
          status: true,
          activityId: true,
          durationMinutes: true,
        },
      });
      await transaction.auditLog.create({
        data: {
          actorId: user.id,
          entityType: "WorkLog",
          entityId: existing.id,
          action: "COMPLETE_WORK_LOG",
        },
      });
      const synchronization = updated.activityId
        ? await synchronizeActivityFromWorkLog({
            transaction,
            activityId: updated.activityId,
            workLogId: updated.id,
            actorId: user.id,
            workLogStatus: WorkLogStatus.COMPLETED,
            queueActivityNotification,
          })
        : null;
      const workLogNotificationIds = await queueWorkLogNotification(
        transaction,
        {
          eventId: `completed:${existing.id}`,
          kind: "WORK_LOG_COMPLETED",
          workLogId: existing.id,
          actorId: user.id,
        },
      );
      return {
        updated,
        notificationIds: [
          ...(synchronization?.notificationIds ?? []),
          ...workLogNotificationIds,
        ],
      };
    }, workLogTransactionOptions);
    await dispatchBestEffort(result.notificationIds);
    revalidateWorkLogRoutes();
    return {
      success: true,
      workLogId: result.updated.id,
      status: result.updated.status,
      durationMinutes: result.updated.durationMinutes ?? undefined,
      activityId: result.updated.activityId,
    };
  } catch (error) {
    return toActionFailure(error);
  }
}

export async function cancelWorkLog(
  input: CancelWorkLogInput,
): Promise<WorkLogActionResult> {
  const user = await getCurrentUser();
  if (!user) return { success: false, errorCode: "UNAUTHORIZED" };
  const parsed = cancelWorkLogInputSchema.safeParse(input);
  if (!parsed.success)
    return validationFailure(parsed.error.flatten().fieldErrors);
  const now = new Date();

  try {
    const result = await getPrisma().$transaction(async (transaction) => {
      await transaction.$queryRaw`SELECT id FROM calendar_work_logs WHERE id = ${parsed.data.workLogId} FOR UPDATE`;
      const existing = await getWorkLogForMutation(
        transaction,
        parsed.data.workLogId,
      );
      if (!existing) throw new WorkLogDomainError("NOT_FOUND");
      await assertOwnerPermission(user.id, existing, "worklog:update");
      if (
        existing.status !== WorkLogStatus.IN_PROGRESS &&
        existing.status !== WorkLogStatus.COMPLETION_PENDING
      ) {
        throw new WorkLogDomainError("CONFLICT");
      }

      const linkedActivity = existing.activityId
        ? await transaction.activity.findUnique({
            where: { id: existing.activityId },
            select: {
              id: true,
              createdById: true,
              startsAt: true,
              workLogStatusOverrideAt: true,
            },
          })
        : null;
      const restoreDecision = getActivityStatusRestoreDecision({
        previousStatusId: existing.activityStatusBeforeStartId,
        hasPersistentOverride: Boolean(linkedActivity?.workLogStatusOverrideAt),
      });

      if (linkedActivity && restoreDecision.kind === "RESTORE") {
        await transaction.activity.update({
          where: { id: linkedActivity.id },
          data: { statusId: restoreDecision.statusId },
        });
        await transaction.auditLog.create({
          data: {
            actorId: user.id,
            entityType: "Activity",
            entityId: linkedActivity.id,
            action: "RESTORE_ACTIVITY_STATUS_AFTER_WORK_LOG_CANCELLATION",
            metadata: {
              workLogId: existing.id,
              statusId: restoreDecision.statusId,
            },
          },
        });
      } else if (
        linkedActivity &&
        restoreDecision.kind === "SKIPPED_BY_OVERRIDE"
      ) {
        await transaction.auditLog.create({
          data: {
            actorId: user.id,
            entityType: "Activity",
            entityId: linkedActivity.id,
            action: "SKIP_ACTIVITY_STATUS_RESTORE_BY_OVERRIDE",
            metadata: { workLogId: existing.id },
          },
        });
      }

      const updated = await transaction.workLog.update({
        where: { id: existing.id },
        data: {
          status: WorkLogStatus.CANCELLED,
          activeKey: null,
          activityId: null,
          cancelledAt: now,
        },
        select: { id: true, status: true, activityId: true },
      });
      await transaction.auditLog.create({
        data: {
          actorId: user.id,
          entityType: "WorkLog",
          entityId: existing.id,
          action: "CANCEL_WORK_LOG",
          metadata: {
            reason: parsed.data.reason,
            previousActivityId: existing.activityId,
            restoredActivityStatus:
              restoreDecision.kind === "RESTORE"
                ? restoreDecision.statusId
                : null,
            activityOverrideBlockedRestore:
              restoreDecision.kind === "SKIPPED_BY_OVERRIDE",
          },
        },
      });
      if (linkedActivity) {
        await createWorkLogInAppNotification(transaction, {
          eventId: `cancelled:${existing.id}`,
          kind: "WORK_LOG_CANCELLED",
          workLogId: existing.id,
          source: "CALENDAR",
          actorId: user.id,
          recipients: [linkedActivity.createdById],
          title: "Registro de tarea cancelado",
          body: "Se canceló el registro de tarea asociado a una actividad.",
        });
      }
      return updated;
    }, workLogTransactionOptions);
    revalidateWorkLogRoutes();
    return {
      success: true,
      workLogId: result.id,
      status: result.status,
      activityId: result.activityId,
    };
  } catch (error) {
    return toActionFailure(error);
  }
}

export async function unlinkWorkLog(
  input: UnlinkWorkLogInput,
): Promise<WorkLogActionResult> {
  const user = await getCurrentUser();
  if (!user) return { success: false, errorCode: "UNAUTHORIZED" };
  const parsed = unlinkWorkLogInputSchema.safeParse(input);
  if (!parsed.success)
    return validationFailure(parsed.error.flatten().fieldErrors);

  try {
    const result = await getPrisma().$transaction(async (transaction) => {
      const existing = await getWorkLogForMutation(
        transaction,
        parsed.data.workLogId,
      );
      if (!existing) throw new WorkLogDomainError("NOT_FOUND");
      await assertOwnerPermission(user.id, existing, "worklog:update");
      if (
        !existing.activityId ||
        (existing.status !== WorkLogStatus.IN_PROGRESS &&
          existing.status !== WorkLogStatus.COMPLETION_PENDING)
      ) {
        throw new WorkLogDomainError("CONFLICT");
      }

      const linkedActivity = await transaction.activity.findUnique({
        where: { id: existing.activityId },
        select: { id: true, workLogStatusOverrideAt: true },
      });
      const restoreDecision = getActivityStatusRestoreDecision({
        previousStatusId: existing.activityStatusBeforeStartId,
        hasPersistentOverride: Boolean(linkedActivity?.workLogStatusOverrideAt),
      });
      if (linkedActivity && restoreDecision.kind === "RESTORE") {
        await transaction.activity.update({
          where: { id: linkedActivity.id },
          data: { statusId: restoreDecision.statusId },
        });
        await transaction.auditLog.create({
          data: {
            actorId: user.id,
            entityType: "Activity",
            entityId: linkedActivity.id,
            action: "RESTORE_ACTIVITY_STATUS_AFTER_WORK_LOG_UNLINK",
            metadata: {
              workLogId: existing.id,
              statusId: restoreDecision.statusId,
            },
          },
        });
      }

      const updated = await transaction.workLog.update({
        where: { id: existing.id },
        data: { activityId: null },
        select: { id: true, status: true, activityId: true },
      });
      await transaction.auditLog.create({
        data: {
          actorId: user.id,
          entityType: "WorkLog",
          entityId: existing.id,
          action: "UNLINK_WORK_LOG_ACTIVITY",
          metadata: {
            previousActivityId: existing.activityId,
            restoredActivityStatus:
              restoreDecision.kind === "RESTORE"
                ? restoreDecision.statusId
                : null,
            activityOverrideBlockedRestore:
              restoreDecision.kind === "SKIPPED_BY_OVERRIDE",
          },
        },
      });
      if (linkedActivity && restoreDecision.kind === "SKIPPED_BY_OVERRIDE") {
        await transaction.auditLog.create({
          data: {
            actorId: user.id,
            entityType: "Activity",
            entityId: linkedActivity.id,
            action: "SKIP_ACTIVITY_STATUS_RESTORE_BY_OVERRIDE",
            metadata: { workLogId: existing.id },
          },
        });
      }
      return updated;
    }, workLogTransactionOptions);
    revalidateWorkLogRoutes();
    return {
      success: true,
      workLogId: result.id,
      status: result.status,
      activityId: result.activityId,
    };
  } catch (error) {
    return toActionFailure(error);
  }
}

export async function adminUpdateWorkLog(
  input: AdminUpdateWorkLogInput,
): Promise<WorkLogActionResult> {
  const user = await getCurrentUser();
  if (!user) return { success: false, errorCode: "UNAUTHORIZED" };
  const parsed = adminUpdateWorkLogInputSchema.safeParse(input);
  if (!parsed.success)
    return validationFailure(parsed.error.flatten().fieldErrors);
  try {
    const result = await getPrisma().$transaction(async (transaction) => {
      const existing = await getWorkLogForMutation(
        transaction,
        parsed.data.workLogId,
      );
      if (!existing) throw new WorkLogDomainError("NOT_FOUND");
      await requirePermission(
        user.id,
        "worklog:admin-update",
        resource(existing.countryId, existing.teamId),
      );
      if (existing.status !== WorkLogStatus.IN_PROGRESS)
        throw new WorkLogDomainError("CONFLICT");
      await validateCustomerReferences(transaction, parsed.data);
      await validateAttachments(
        transaction,
        user.id,
        existing.id,
        parsed.data.attachmentIds,
      );
      const updated = await transaction.workLog.update({
        where: { id: existing.id },
        data: {
          ...(parsed.data.customerId !== undefined
            ? { customerId: parsed.data.customerId ?? null }
            : {}),
          ...(parsed.data.customerLocationId !== undefined
            ? { customerLocationId: parsed.data.customerLocationId ?? null }
            : {}),
          ...(parsed.data.machineReference !== undefined
            ? { machineReference: parsed.data.machineReference || null }
            : {}),
          ...(parsed.data.location !== undefined
            ? { location: parsed.data.location || null }
            : {}),
          ...(parsed.data.description !== undefined
            ? { description: parsed.data.description || null }
            : {}),
        },
        select: { id: true, status: true, activityId: true },
      });
      await transaction.auditLog.create({
        data: {
          actorId: user.id,
          entityType: "WorkLog",
          entityId: existing.id,
          action: "ADMIN_UPDATE_WORK_LOG",
        },
      });
      const notificationIds = await queueWorkLogNotification(transaction, {
        eventId: `admin-update:${existing.id}:${user.id}:${Date.now()}`,
        kind: "WORK_LOG_ADMIN_UPDATED",
        workLogId: existing.id,
        actorId: user.id,
      });
      return { updated, notificationIds };
    }, workLogTransactionOptions);
    await dispatchBestEffort(result.notificationIds);
    revalidateWorkLogRoutes();
    return {
      success: true,
      workLogId: result.updated.id,
      status: result.updated.status,
      activityId: result.updated.activityId,
    };
  } catch (error) {
    return toActionFailure(error);
  }
}

export async function deleteWorkLog(
  input: DeleteWorkLogInput,
): Promise<WorkLogActionResult> {
  const user = await getCurrentUser();
  if (!user) return { success: false, errorCode: "UNAUTHORIZED" };
  const parsed = deleteWorkLogInputSchema.safeParse(input);
  if (!parsed.success)
    return validationFailure(parsed.error.flatten().fieldErrors);
  try {
    const permissions = await getEffectivePermissions(user.id);
    if (
      !permissions.roles.includes("ADMIN") ||
      !permissions.can("worklog:delete")
    )
      throw new WorkLogDomainError("FORBIDDEN");
    const attachmentKeys = await getPrisma().$transaction(
      async (transaction) => {
        const existing = await transaction.workLog.findUnique({
          where: { id: parsed.data.workLogId },
          select: { id: true, attachments: { select: { objectKey: true } } },
        });
        if (!existing) throw new WorkLogDomainError("NOT_FOUND");
        await transaction.auditLog.create({
          data: {
            actorId: user.id,
            entityType: "WorkLog",
            entityId: existing.id,
            action: "DELETE_WORK_LOG",
          },
        });
        await transaction.workLog.delete({ where: { id: existing.id } });
        return existing.attachments.map(({ objectKey }) => objectKey);
      },
      workLogTransactionOptions,
    );
    try {
      await deleteR2Objects(attachmentKeys);
    } catch (error) {
      console.error("Work log attachment cleanup failed", error);
    }
    revalidateWorkLogRoutes();
    return {
      success: true,
      workLogId: parsed.data.workLogId,
      status: WorkLogStatus.COMPLETED,
    };
  } catch (error) {
    return toActionFailure(error);
  }
}
