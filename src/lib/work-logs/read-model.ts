import "server-only";

import type { Prisma, ScopeType } from "@prisma/client";

import type {
  WorkLogActivityOption,
  WorkLogFilters,
  WorkLogHistoryModel,
  WorkLogPresentation,
  WorkLogSource,
  WorkLogWorkspaceModel,
} from "@/features/work-logs/work-log-types";
import { canDeleteWorkLog, canReadWorkLog } from "@/lib/work-logs/policy";
import { getEffectivePermissions } from "@/lib/permissions";
import { getPrisma } from "@/lib/prisma";
import {
  CONTROL_HORARIO_SOURCE,
  readLegacyActiveWorkLog,
  readLegacyHistory,
  type LegacyWorkLog,
} from "@/lib/legacy-control-horario/reader";

type ScopeAssignment = {
  scopeType: ScopeType | "GLOBAL" | "COUNTRY" | "TEAM";
  countryId: string | null;
  teamId: string | null;
};

export function buildWorkLogScopeWhere(
  userId: string,
  assignments: ScopeAssignment[],
): Prisma.WorkLogWhereInput {
  if (assignments.some((assignment) => assignment.scopeType === "GLOBAL")) return {};

  const countryIds = [...new Set(assignments.flatMap((assignment) => assignment.countryId ? [assignment.countryId] : []))];
  const teamIds = [...new Set(assignments.flatMap((assignment) => assignment.teamId ? [assignment.teamId] : []))];
  const OR: Prisma.WorkLogWhereInput[] = [{ userId }];
  if (countryIds.length) OR.push({ countryId: { in: countryIds } });
  if (teamIds.length) OR.push({ teamId: { in: teamIds } });
  if (OR.length === 1 && !countryIds.length && !teamIds.length) {
    return { id: { equals: "__work-log-scope-denied__" } };
  }
  return { OR };
}

export function buildWorkLogHistoryWhere(
  userId: string,
  filters: WorkLogFilters,
  scopeWhere: Prisma.WorkLogWhereInput = { OR: [{ userId }] },
): Prisma.WorkLogWhereInput {
  const AND: Prisma.WorkLogWhereInput[] = [scopeWhere];
  if (filters.dateFrom || filters.dateTo) {
    AND.push({ workDate: { gte: filters.dateFrom, lte: filters.dateTo } });
  }
  if (filters.userId) AND.push({ userId: filters.userId });
  if (filters.customerId) AND.push({ customerId: filters.customerId });
  const reference = filters.reference?.trim();
  if (reference) AND.push({ machineReference: { contains: reference } });
  if (filters.status) AND.push({ status: filters.status });
  return { AND };
}

type WorkLogReadRecord = {
  id: string;
  userId: string;
  activityId: string | null;
  workDate: Date;
  timezone: string;
  startedAt: Date;
  endedAt: Date | null;
  durationMinutes: number | null;
  status: "IN_PROGRESS" | "COMPLETION_PENDING" | "COMPLETED" | "CANCELLED";
  startResetUsedAt: Date | null;
  completedAt: Date | null;
  cancelledAt: Date | null;
  draftNotifiedAt: Date | null;
  machineReference: string | null;
  location: string | null;
  description: string | null;
  createdAt: Date;
  updatedAt: Date;
  user: { id: string; name: string | null; email: string | null };
  activity: { id: string; title: string } | null;
  country: { id: string; code: string; name: string };
  team: { id: string; name: string } | null;
  customer: { id: string; name: string; code: string | null; isActive: boolean } | null;
  customerLocation: { id: string; name: string; isActive: boolean } | null;
  attachments: {
    id: string;
    uploadUuid: string;
    originalName: string;
    mimeType: string;
    sizeBytes: number;
    referenceUrl: string | null;
  }[];
};

type WorkLogCapabilitySet = {
  canUpdate: boolean;
  canFinish: boolean;
  canComplete: boolean;
  canAdminUpdate: boolean;
  canDelete: boolean;
  canCancel: boolean;
  canUnlink: boolean;
};

export function serializeWorkLog(
  workLog: WorkLogReadRecord,
  capabilities: WorkLogCapabilitySet,
): WorkLogPresentation {
  return {
    id: workLog.id,
    historyId: `calendar:${workLog.id}`,
    source: "CALENDAR",
    userId: workLog.userId,
    technician: workLog.user,
    activityId: workLog.activityId,
    activity: workLog.activity,
    country: workLog.country,
    team: workLog.team,
    customer: workLog.customer,
    customerLocation: workLog.customerLocation,
    workDate: workLog.workDate.toISOString().slice(0, 10),
    timezone: workLog.timezone,
    startedAt: workLog.startedAt.toISOString(),
    endedAt: workLog.endedAt?.toISOString() ?? null,
    durationMinutes: workLog.durationMinutes,
    status: workLog.status,
    startResetUsedAt: workLog.startResetUsedAt?.toISOString() ?? null,
    completedAt: workLog.completedAt?.toISOString() ?? null,
    cancelledAt: workLog.cancelledAt?.toISOString() ?? null,
    draftNotifiedAt: workLog.draftNotifiedAt?.toISOString() ?? null,
    machineReference: workLog.machineReference,
    location: workLog.location,
    description: workLog.description,
    attachments: workLog.attachments,
    createdAt: workLog.createdAt.toISOString(),
    updatedAt: workLog.updatedAt.toISOString(),
    capabilities,
  };
}

function serializeLegacyWorkLog(workLog: LegacyWorkLog): WorkLogPresentation {
  return {
    id: workLog.id,
    historyId: `${CONTROL_HORARIO_SOURCE}:${workLog.id}`,
    source: "CONTROL_HORARIO",
    userId: `legacy:${workLog.legacyUserId}`,
    technician: { id: `legacy:${workLog.legacyUserId}`, ...workLog.technician },
    activityId: null,
    activity: null,
    country: { id: "legacy", code: "LEGACY", name: "Sin alcance asignado" },
    team: null,
    customer: workLog.customer ? { ...workLog.customer, code: null, isActive: true } : null,
    customerLocation: workLog.customerLocation ? { ...workLog.customerLocation, isActive: true } : null,
    workDate: workLog.workDate,
    timezone: workLog.timezone,
    startedAt: workLog.startedAt,
    endedAt: workLog.endedAt,
    durationMinutes: workLog.durationMinutes,
    status: workLog.status,
    startResetUsedAt: null,
    completedAt: workLog.completedAt,
    cancelledAt: null,
    draftNotifiedAt: null,
    machineReference: workLog.machineReference,
    location: workLog.location,
    description: workLog.description,
    attachments: workLog.attachments.map((attachment) => ({
      id: attachment.id,
      uploadUuid: `legacy:${attachment.id}`,
      originalName: attachment.originalName,
      mimeType: attachment.mimeType,
      sizeBytes: attachment.sizeBytes,
      referenceUrl: attachment.referenceUrl,
    })),
    createdAt: workLog.createdAt,
    updatedAt: workLog.updatedAt,
    capabilities: {
      canUpdate: false,
      canFinish: false,
      canComplete: false,
      canAdminUpdate: false,
      canDelete: false,
      canCancel: false,
      canUnlink: false,
    },
  };
}

async function serializeLinkedSharedActiveWorkLog(
  userId: string,
  workLog: LegacyWorkLog,
  link: {
    activityId: string;
    activity: {
      id: string;
      title: string;
      country: { id: string; code: string; name: string };
      team: { id: string; name: string } | null;
      customer: { id: string; name: string; code: string | null; isActive: boolean } | null;
    };
  },
): Promise<WorkLogPresentation> {
  const permissions = await getEffectivePermissions(userId, {
    countryId: link.activity.country.id,
    teamId: link.activity.team?.id,
  });
  const status = workLog.status;
  const isInProgress = status === "IN_PROGRESS";
  const isCompletionPending = status === "COMPLETION_PENDING";
  return {
    ...serializeLegacyWorkLog(workLog),
    activityId: link.activityId,
    activity: { id: link.activity.id, title: link.activity.title },
    country: link.activity.country,
    team: link.activity.team,
    customer: link.activity.customer,
    capabilities: {
      canUpdate: permissions.can("worklog:update") && (isInProgress || isCompletionPending),
      canFinish: permissions.can("worklog:finish") && isInProgress,
      canComplete: permissions.can("worklog:complete") && isCompletionPending,
      canAdminUpdate: false,
      canDelete: false,
      // The Laravel work_logs cancellation contract has not been confirmed;
      // do not expose a Calendar-only cancellation for a shared row.
      canCancel: false,
      canUnlink: false,
    },
  };
}

const workLogInclude = {
  user: { select: { id: true, name: true, email: true } },
  activity: { select: { id: true, title: true } },
  country: { select: { id: true, code: true, name: true } },
  team: { select: { id: true, name: true } },
  customer: { select: { id: true, name: true, code: true, isActive: true } },
  customerLocation: { select: { id: true, name: true, isActive: true } },
  attachments: {
    select: {
      id: true,
      uploadUuid: true,
      originalName: true,
      mimeType: true,
      sizeBytes: true,
      referenceUrl: true,
    },
    orderBy: { createdAt: "asc" as const },
  },
} satisfies Prisma.WorkLogInclude;

type WorkLogWithRelations = Prisma.WorkLogGetPayload<{ include: typeof workLogInclude }>;

async function getUserAssignments(userId: string) {
  const prisma = getPrisma();
  return prisma.userRoleAssignment.findMany({
    where: { userId },
    select: { scopeType: true, countryId: true, teamId: true },
  });
}

async function getWorkLogCapabilities(userId: string, workLog: WorkLogReadRecord): Promise<WorkLogCapabilitySet> {
  const permissions = await getEffectivePermissions(userId, {
    countryId: workLog.country.id,
    teamId: workLog.team?.id,
  });
  const isOwner = userId === workLog.userId;
  const isGlobalAdministrator = permissions.roles.includes("ADMIN") && permissions.can("worklog:delete");
  return {
    canUpdate: isOwner && permissions.can("worklog:update") && workLog.status !== "COMPLETED",
    canFinish: isOwner && permissions.can("worklog:finish") && workLog.status === "IN_PROGRESS",
    canComplete: isOwner && permissions.can("worklog:complete") && workLog.status === "COMPLETION_PENDING",
  canAdminUpdate: permissions.can("worklog:admin-update") && workLog.status === "IN_PROGRESS" && Boolean(workLog.draftNotifiedAt),
  canDelete: canDeleteWorkLog({ hasDeletePermission: permissions.can("worklog:delete"), isGlobalAdministrator }),
  canCancel: isOwner && permissions.can("worklog:update") && ["IN_PROGRESS", "COMPLETION_PENDING"].includes(workLog.status),
  canUnlink: isOwner && permissions.can("worklog:update") && Boolean(workLog.activityId) && ["IN_PROGRESS", "COMPLETION_PENDING"].includes(workLog.status),
  };
}

async function serializeWorkLogRecord(userId: string, workLog: WorkLogWithRelations) {
  return serializeWorkLog(workLog, await getWorkLogCapabilities(userId, workLog));
}

export async function getWorkLogWorkspaceModel(
  userId: string,
  options: { initialActivityId?: string } = {},
): Promise<WorkLogWorkspaceModel> {
  const prisma = getPrisma();
  const [user, activeWorkLog, legacyIdentity] = await Promise.all([
    prisma.user.findUnique({ select: { id: true, name: true, email: true, timezone: true }, where: { id: userId } }),
    prisma.workLog.findFirst({ where: { userId, activeKey: { not: null } }, include: workLogInclude, orderBy: { startedAt: "desc" } }),
    prisma.legacyIdentity.findUnique({ where: { userId }, select: { legacyUserId: true } }),
  ]);
  if (!user) throw new Error("NOT_FOUND");

  const globalPermissions = await getEffectivePermissions(userId);

  const now = new Date();
  const [customers, activities] = await Promise.all([
    prisma.customer.findMany({
      where: { isActive: true },
      select: {
        id: true,
        name: true,
        code: true,
        isActive: true,
        locations: { where: { isActive: true }, select: { id: true, name: true, isActive: true }, orderBy: { name: "asc" } },
      },
      orderBy: { name: "asc" },
    }),
    prisma.activity.findMany({
      where: {
        workLog: null,
        controlHorarioWorkLogLink: null,
        assignedToId: userId,
        endsAt: { gte: now },
        status: { code: { notIn: ["COMPLETED", "CANCELLED", "BLOCKED"] } },
      },
      select: {
        id: true,
        title: true,
        startsAt: true,
        endsAt: true,
        country: { select: { id: true, code: true, name: true } },
        team: { select: { id: true, name: true } },
        customer: { select: { id: true, name: true, code: true, isActive: true } },
        assignedTo: { select: { id: true, name: true, email: true } },
        status: { select: { code: true, name: true, color: true } },
        priority: { select: { code: true, name: true, color: true, level: true } },
        partNumber: true,
      },
      orderBy: { startsAt: "asc" },
      take: 250,
    }),
  ]);

  const permittedActivities = (await Promise.all(activities.map(async (activity) => {
    const permissions = await getEffectivePermissions(userId, { countryId: activity.country.id, teamId: activity.team?.id });
    if (!permissions.can("worklog:create")) return null;
    return {
      ...activity,
      startsAt: activity.startsAt.toISOString(),
      endsAt: activity.endsAt.toISOString(),
    } satisfies WorkLogActivityOption;
  }))).filter((activity): activity is WorkLogActivityOption => Boolean(activity));

  if (options.initialActivityId && !permittedActivities.some((activity) => activity.id === options.initialActivityId)) {
    const initialActivity = await prisma.activity.findUnique({
      where: { id: options.initialActivityId },
      select: {
        id: true,
        title: true,
        startsAt: true,
        endsAt: true,
        partNumber: true,
        country: { select: { id: true, code: true, name: true } },
        team: { select: { id: true, name: true } },
        customer: { select: { id: true, name: true, code: true, isActive: true } },
        assignedTo: { select: { id: true, name: true, email: true } },
        status: { select: { code: true, name: true, color: true } },
        priority: { select: { code: true, name: true, color: true, level: true } },
        workLog: { select: { id: true } },
        controlHorarioWorkLogLink: { select: { id: true } },
      },
    });
    if (
      initialActivity &&
      !initialActivity.workLog &&
      !initialActivity.controlHorarioWorkLogLink &&
      !["COMPLETED", "CANCELLED", "BLOCKED"].includes(initialActivity.status.code)
    ) {
      const permissions = await getEffectivePermissions(userId, {
        countryId: initialActivity.country.id,
        teamId: initialActivity.team?.id,
      });
      if (permissions.can("worklog:create")) {
        permittedActivities.push({
          ...initialActivity,
          startsAt: initialActivity.startsAt.toISOString(),
          endsAt: initialActivity.endsAt.toISOString(),
        });
      }
    }
  }
  permittedActivities.sort(
    (left, right) =>
      Math.abs(new Date(left.startsAt).getTime() - now.getTime()) -
      Math.abs(new Date(right.startsAt).getTime() - now.getTime()),
  );
  let activePresentation = activeWorkLog ? await serializeWorkLogRecord(userId, activeWorkLog) : null;
  if (!activePresentation && legacyIdentity?.legacyUserId && /^\d+$/.test(legacyIdentity.legacyUserId)) {
    const legacyActive = await readLegacyActiveWorkLog(legacyIdentity.legacyUserId).catch((error: unknown) => {
      if (error instanceof Error && error.message === "LEGACY_DATABASE_URL_REQUIRED") return null;
      throw error;
    });
    if (legacyActive) {
      const link = await prisma.controlHorarioWorkLogLink.findUnique({
        where: { workLogId: BigInt(legacyActive.id) },
        select: {
          activityId: true,
          activity: {
            select: {
              id: true,
              title: true,
              country: { select: { id: true, code: true, name: true } },
              team: { select: { id: true, name: true } },
              customer: { select: { id: true, name: true, code: true, isActive: true } },
            },
          },
        },
      });
      if (link) activePresentation = await serializeLinkedSharedActiveWorkLog(userId, legacyActive, link);
    }
  }

  return {
    serverNow: now.toISOString(),
    currentUser: user,
    activeWorkLog: activePresentation,
    customers,
    activities: permittedActivities,
    capabilities: {
      canRead: globalPermissions.can("worklog:read"),
      canCreate: permittedActivities.length > 0,
      canUpdate: globalPermissions.can("worklog:update"),
      canFinish: globalPermissions.can("worklog:finish"),
      canComplete: globalPermissions.can("worklog:complete"),
      canAdminUpdate: globalPermissions.can("worklog:admin-update"),
      canDelete: globalPermissions.can("worklog:delete") && globalPermissions.roles.includes("ADMIN"),
    },
  };
}

export async function getWorkLogHistoryModel(
  userId: string,
  filters: WorkLogFilters = {},
  options: {
    page?: number;
    pageSize?: number;
    /** Kept for existing Calendar-only links. New links must use highlightedRecord. */
    highlightedWorkLogId?: string;
    highlightedRecord?: { source: WorkLogSource; id: string };
  } = {},
): Promise<WorkLogHistoryModel> {
  const prisma = getPrisma();
  const [assignments, globalPermissions, legacyIdentity] = await Promise.all([
    getUserAssignments(userId),
    getEffectivePermissions(userId),
    prisma.legacyIdentity.findUnique({ where: { userId }, select: { legacyUserId: true } }),
  ]);
  const isAdministrator = globalPermissions.roles.includes("ADMIN");
  const baseScope = isAdministrator ? buildWorkLogScopeWhere(userId, assignments) : { OR: [{ userId }] };
  const where = buildWorkLogHistoryWhere(userId, {
    ...filters,
    userId: isAdministrator ? filters.userId : userId,
  }, baseScope);
  const page = Math.max(1, options.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, options.pageSize ?? 50));
  const windowSize = Math.min(page * pageSize, 1_000);
  const includeCalendar = true;
  const includeLegacy = !filters.customerId
    && filters.status !== "CANCELLED"
    && (isAdministrator || Boolean(legacyIdentity));
  const calendarHighlightedId = options.highlightedRecord?.source === "CALENDAR"
    ? options.highlightedRecord.id
    : options.highlightedWorkLogId;
  const legacyHighlightedId = options.highlightedRecord?.source === "CONTROL_HORARIO"
    ? options.highlightedRecord.id
    : undefined;
  const [records, total, highlightedRecord, legacyResult, highlightedLegacyResult] = await Promise.all([
    includeCalendar ? prisma.workLog.findMany({
      where,
      include: workLogInclude,
      orderBy: [{ workDate: "desc" }, { startedAt: "desc" }],
      take: windowSize,
    }) : Promise.resolve([]),
    includeCalendar ? prisma.workLog.count({ where }) : Promise.resolve(0),
    includeCalendar && calendarHighlightedId
      ? prisma.workLog.findFirst({
          where: { AND: [baseScope, { id: calendarHighlightedId }] },
          include: workLogInclude,
        })
      : Promise.resolve(null),
    includeLegacy
      ? readLegacyHistory({
          legacyUserId: isAdministrator ? undefined : legacyIdentity?.legacyUserId,
          dateFrom: filters.dateFrom?.toISOString().slice(0, 10),
          dateTo: filters.dateTo?.toISOString().slice(0, 10),
          reference: filters.reference,
          status: filters.status === "CANCELLED" ? undefined : filters.status,
          take: windowSize,
        }).catch((error: unknown) => {
          if (error instanceof Error && error.message === "LEGACY_DATABASE_URL_REQUIRED") {
            return { items: [], total: 0 };
          }
          throw error;
        })
      : Promise.resolve({ items: [], total: 0 }),
    includeLegacy && legacyHighlightedId
      ? readLegacyHistory({
          legacyUserId: isAdministrator ? undefined : legacyIdentity?.legacyUserId,
          workLogId: legacyHighlightedId,
          take: 1,
        }).catch((error: unknown) => {
          if (error instanceof Error && error.message === "LEGACY_DATABASE_URL_REQUIRED") {
            return { items: [], total: 0 };
          }
          throw error;
        })
      : Promise.resolve({ items: [], total: 0 }),
  ]);
  const distinctRecords = highlightedRecord && !records.some((record) => record.id === highlightedRecord.id)
    ? [highlightedRecord, ...records]
    : records;
  const visibleRecords = (await Promise.all(distinctRecords.map(async (record) => {
    const resourcePermissions = await getEffectivePermissions(userId, { countryId: record.country.id, teamId: record.team?.id });
    const canRead = canReadWorkLog({
      actorUserId: userId,
      ownerUserId: record.userId,
      hasReadPermission: resourcePermissions.can("worklog:read"),
      scopeAllowed: isAdministrator || record.userId === userId,
    });
    return canRead ? record : null;
  }))).filter((record): record is WorkLogWithRelations => Boolean(record));

  const calendarItems = await Promise.all(visibleRecords.map((record) => serializeWorkLogRecord(userId, record)));
  const legacyItems = [...legacyResult.items, ...highlightedLegacyResult.items]
    .filter((record, index, all) => all.findIndex((candidate) => candidate.id === record.id) === index)
    .map(serializeLegacyWorkLog);
  const merged = [...calendarItems, ...legacyItems]
    .sort((left, right) => new Date(right.startedAt).getTime() - new Date(left.startedAt).getTime());
  const items = merged.slice((page - 1) * pageSize, page * pageSize);

  return {
    items,
    highlightedHistoryId: options.highlightedRecord && merged.some((record) => record.historyId === `${options.highlightedRecord!.source === "CALENDAR" ? "calendar" : CONTROL_HORARIO_SOURCE}:${options.highlightedRecord!.id}`)
      ? `${options.highlightedRecord.source === "CALENDAR" ? "calendar" : CONTROL_HORARIO_SOURCE}:${options.highlightedRecord.id}`
      : null,
    highlightedWorkLogId: visibleRecords.some((record) => record.id === calendarHighlightedId)
      ? calendarHighlightedId ?? null
      : null,
    page,
    pageSize,
    total: total + legacyResult.total,
    hasNextPage: page * pageSize < total + legacyResult.total,
  };
}
