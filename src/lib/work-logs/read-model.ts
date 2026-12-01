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
import { canDeleteWorkLog, resolveWorkLogStartMode } from "@/lib/work-logs/policy";
import { compareHistoryRows, decodeHistoryCursor, encodeHistoryCursor, type HistoryBoundary } from "@/lib/work-logs/history-cursor";
import { getEffectivePermissions, getPermissionContext } from "@/lib/permissions";
import { getControlHorarioConfig } from "@/lib/control-horario/connection";
import { getPrisma } from "@/lib/prisma";
import {
  CONTROL_HORARIO_SOURCE,
  isLegacySchemaUnavailableError,
  readLegacyActiveWorkLog,
  readLegacyHistory,
  type LegacyWorkLog,
} from "@/lib/legacy-control-horario/reader";

import { authorizedActivityWhere } from "@/lib/activities/read-model";
import { asJourneyActivity, journeyActivitySelect } from "./journey-activities";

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
  activityWhere?: Prisma.ActivityWhereInput,
): Prisma.WorkLogWhereInput {
  const AND: Prisma.WorkLogWhereInput[] = [scopeWhere];
  if (filters.dateFrom || filters.dateTo) {
    AND.push({ workDate: { gte: filters.dateFrom, lte: filters.dateTo } });
  }
  if (filters.userId) AND.push({ userId: filters.userId });
  if (filters.customerId) AND.push(activityWhere ? { OR: [
    { customerId: filters.customerId }, { recordedActivities: { some: { AND: [activityWhere, { customerId: filters.customerId }] } } },
  ] } : { customerId: filters.customerId });
  const reference = filters.reference?.trim();
  if (reference) AND.push(activityWhere ? { OR: [
    { machineReference: { contains: reference } }, { recordedActivities: { some: { AND: [activityWhere, { OR: [
      { partNumber: { contains: reference } }, { title: { contains: reference } }, { description: { contains: reference } },
    ] }] } } },
  ] } : { machineReference: { contains: reference } });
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
    startResetUsedAt: workLog.startResetUsedAt ?? null,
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
  recordedActivities: { select: journeyActivitySelect, orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
  country: { select: { id: true, code: true, name: true } },
  team: { select: { id: true, name: true } },
  customer: { select: { id: true, name: true, code: true, isActive: true } },
  customerLocation: { select: { id: true, name: true, isActive: true } },
  attachments: {
    where: { activityId: null },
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
  const [capabilities, activityPermissions] = await Promise.all([
    getWorkLogCapabilities(userId, workLog),
    workLog.recordedActivities?.length ? getEffectivePermissions(userId, { countryId: workLog.country.id, teamId: workLog.team?.id }) : null,
  ]);
  return {
    ...serializeWorkLog(workLog, capabilities),
    ...(activityPermissions?.can("activity:read") ? { recordedActivities: workLog.recordedActivities.map(asJourneyActivity) } : {}),
  };
}

export async function getWorkLogWorkspaceModel(
  userId: string,
  options: { initialActivityId?: string } = {},
): Promise<WorkLogWorkspaceModel> {
  const prisma = getPrisma();
  const [user, activeWorkLog, legacyIdentity] = await Promise.all([
    prisma.user.findUnique({ select: { id: true, name: true, email: true, timezone: true, credentialAuthority: true }, where: { id: userId } }),
    prisma.workLog.findFirst({ where: { userId, activeKey: { not: null } }, include: workLogInclude, orderBy: { startedAt: "desc" } }),
    prisma.legacyIdentity.findUnique({ where: { userId }, select: { legacyUserId: true, source: true } }),
  ]);
  if (!user) throw new Error("NOT_FOUND");

  const context = await getPermissionContext(userId);
  const globalPermissions = context.resolve();
  const { writesEnabled } = getControlHorarioConfig();
  const startMode = resolveWorkLogStartMode({ ...user, legacyIdentity }, writesEnabled);

  const now = new Date();
  const [customers, activities] = await Promise.all([
    prisma.customer.findMany({
      where: { isActive: true },
      select: {
        id: true,
        name: true,
        code: true,
        isActive: true,
        legacyId: true,
        legacySource: true,
        locations: { where: { isActive: true }, select: { id: true, name: true, isActive: true, legacyId: true, legacySource: true }, orderBy: { name: "asc" } },
      },
      orderBy: { name: "asc" },
    }),
    prisma.activity.findMany({
      where: {
        workLog: null,
        journeyId: null,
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

  const permittedActivities = activities.map((activity) => {
    const permissions = context.resolve({ countryId: activity.country.id, teamId: activity.team?.id });
    if (!permissions.can("worklog:create")) return null;
    return {
      ...activity,
      startsAt: activity.startsAt.toISOString(),
      endsAt: activity.endsAt.toISOString(),
    } satisfies WorkLogActivityOption;
  }).filter((activity): activity is WorkLogActivityOption => Boolean(activity));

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
        journeyId: true,
        workLog: { select: { id: true } },
        controlHorarioWorkLogLink: { select: { id: true } },
      },
    });
    if (
      initialActivity &&
      !initialActivity.workLog &&
      !initialActivity.journeyId &&
      !initialActivity.controlHorarioWorkLogLink &&
      !["COMPLETED", "CANCELLED", "BLOCKED"].includes(initialActivity.status.code)
    ) {
      const permissions = context.resolve({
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
  const linkedToControlHorario = legacyIdentity?.source === CONTROL_HORARIO_SOURCE && user.credentialAuthority !== "IMADA_MIGRATED";
  if (!activePresentation && linkedToControlHorario && legacyIdentity.legacyUserId && /^\d+$/.test(legacyIdentity.legacyUserId)) {
    const legacyActive = await readLegacyActiveWorkLog(legacyIdentity.legacyUserId).catch((error: unknown) => {
      if (isLegacySchemaUnavailableError(error)) return null;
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
      const customer = customers.find((item) => item.legacySource === CONTROL_HORARIO_SOURCE && item.legacyId === legacyActive.customer?.id);
      const location = customer?.locations.find((item) => item.legacySource === CONTROL_HORARIO_SOURCE && item.legacyId === legacyActive.customerLocation?.id);
      const record = link
        ? await serializeLinkedSharedActiveWorkLog(userId, legacyActive, link)
        : serializeLegacyWorkLog(legacyActive);
      activePresentation = {
        ...record,
        customer: customer ? { id: customer.id, name: customer.name, code: customer.code, isActive: customer.isActive } : link?.activity.customer ?? null,
        customerLocation: location ? { id: location.id, name: location.name, isActive: location.isActive } : null,
        capabilities: link ? record.capabilities : {
          ...record.capabilities,
          canUpdate: globalPermissions.can("worklog:update") && legacyActive.status !== "COMPLETED",
          canFinish: globalPermissions.can("worklog:finish") && legacyActive.status === "IN_PROGRESS",
          canComplete: globalPermissions.can("worklog:complete") && legacyActive.status === "COMPLETION_PENDING",
        },
      };
    }
  }

  const sharedReadOnly = activePresentation?.source === "CONTROL_HORARIO" && !writesEnabled;
  if (activePresentation && sharedReadOnly) {
    activePresentation.capabilities = {
      ...activePresentation.capabilities,
      canUpdate: false, canFinish: false, canComplete: false, canCancel: false, canUnlink: false,
    };
  }
  const manualTerritories: NonNullable<WorkLogWorkspaceModel["manualTerritories"]> = [];
  const canStartFromActivity = startMode === "IMADA" || startMode === "SHARED_ACTIVITY";
  const startsInControlHorario = startMode === "CONTROL_HORARIO" || startMode === "SHARED_ACTIVITY";
  if (!activePresentation && startMode === "IMADA") {
    const countries = await prisma.country.findMany({
      select: { id: true, name: true, teams: { select: { id: true, name: true }, orderBy: { name: "asc" } } },
      orderBy: { name: "asc" },
    });
    for (const country of countries) {
      const candidates = [
        { countryId: country.id, label: country.name },
        ...country.teams.map((team) => ({ countryId: country.id, teamId: team.id, label: `${country.name} · ${team.name}` })),
      ];
      for (const candidate of candidates) {
        const permissions = context.resolve(candidate);
        if (permissions.can("worklog:create")) manualTerritories.push(candidate);
      }
    }
  }

  const journeyPermissions = activeWorkLog?.status === "IN_PROGRESS" && !activeWorkLog.legacySource
    ? await getEffectivePermissions(userId, { countryId: activeWorkLog.country.id, teamId: activeWorkLog.team?.id })
    : null;
  let journeyActivityCatalog: WorkLogWorkspaceModel["journeyActivityCatalog"];
  if (journeyPermissions?.can("activity:read") && journeyPermissions.can("activity:update") &&
      journeyPermissions.can("worklog:update") && journeyPermissions.sources["activity:create"]?.effect !== "DENY") {
    const [types, priorities] = await Promise.all([
      prisma.activityType.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
      prisma.priority.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { level: "asc" } }),
    ]);
    journeyActivityCatalog = { types, priorities };
  }
  return {
    journeyActivityCatalog,
    serverNow: now.toISOString(),
    currentUser: user,
    activeWorkLog: activePresentation,
    customers: customers.map(({ id, name, code, isActive, locations }) => ({
      id, name, code, isActive,
      locations: locations.map((location) => ({ id: location.id, name: location.name, isActive: location.isActive })),
    })),
    activities: canStartFromActivity ? permittedActivities : [],
    startsInControlHorario,
    manualTerritories,
    sharedReadOnly,
    capabilities: {
      canRead: globalPermissions.can("worklog:read"),
      canCreate: (canStartFromActivity && permittedActivities.length > 0) || manualTerritories.length > 0,
      canUpdate: globalPermissions.can("worklog:update"),
      canFinish: globalPermissions.can("worklog:finish"),
      canComplete: globalPermissions.can("worklog:complete"),
      canAdminUpdate: globalPermissions.can("worklog:admin-update"),
      canDelete: globalPermissions.can("worklog:delete") && globalPermissions.roles.includes("ADMIN"),
    },
  };
}

function calendarBoundaryWhere(boundary: HistoryBoundary | undefined): Prisma.WorkLogWhereInput {
  if (!boundary) return {};
  const { cursor, backwards } = boundary;
  const range = backwards ? "gt" : "lt";
  const workDate = new Date(`${cursor.day}T00:00:00.000Z`);
  const startedAt = new Date(cursor.start);
  const equal: Prisma.WorkLogWhereInput[] = cursor.source === "CALENDAR"
    ? [{ workDate, startedAt, id: { [range]: cursor.id } }]
    : backwards ? [{ workDate, startedAt }] : [];
  return { OR: [{ workDate: { [range]: workDate } }, { workDate, startedAt: { [range]: startedAt } }, ...equal] };
}

export async function getWorkLogHistoryModel(
  userId: string,
  filters: WorkLogFilters = {},
  options: {
    page?: number;
    pageSize?: number;
    after?: string;
    before?: string;
    /** Kept for existing Calendar-only links. New links must use highlightedRecord. */
    highlightedWorkLogId?: string;
    highlightedRecord?: { source: WorkLogSource; id: string };
    allowUnavailableLegacyHistory?: boolean;
    excludeLegacy?: boolean;
  } = {},
): Promise<WorkLogHistoryModel> {
  const prisma = getPrisma();
  const [assignments, globalPermissions, legacyIdentity] = await Promise.all([
    getUserAssignments(userId),
    getEffectivePermissions(userId),
    prisma.legacyIdentity.findUnique({ where: { userId }, select: { legacyUserId: true, source: true } }),
  ]);
  const isAdministrator = globalPermissions.roles.includes("ADMIN") && globalPermissions.can("worklog:read");
  const baseScope = isAdministrator ? buildWorkLogScopeWhere(userId, assignments) : { OR: [{ userId }] };
  // A global read grant already applies to each resource. Only the scoped
  // DENY overrides can remove it. Team overrides take precedence over country
  // in the applicability calculation, as in resolveEffectivePermissions.
  const overrides = isAdministrator ? await prisma.userPermissionOverride.findMany({
    where: { userId, effect: "DENY", permission: { key: "worklog:read" } },
    select: { countryId: true, teamId: true },
  }) : [];
  const countries = [...new Set(overrides.flatMap(({ countryId, teamId }) => countryId && !teamId ? [countryId] : []))];
  const teams = [...new Set(overrides.flatMap(({ teamId }) => teamId ? [teamId] : []))];
  const visibleTerritory: Prisma.WorkLogWhereInput = {
    ...(countries.length ? { countryId: { notIn: countries } } : {}),
    ...(teams.length ? { OR: [{ teamId: null }, { teamId: { notIn: teams } }] } : {}),
  };
  const authorizedScope: Prisma.WorkLogWhereInput = countries.length || teams.length
    ? { AND: [baseScope, { OR: [{ userId }, visibleTerritory] }] } : baseScope;
  const sharedTerritory = isAdministrator && (countries.length || teams.length) ? {
    countries, teams,
    exemptOwner: legacyIdentity?.source === CONTROL_HORARIO_SOURCE ? legacyIdentity.legacyUserId : undefined,
  } : undefined;
  const where = buildWorkLogHistoryWhere(userId, {
    ...filters,
    userId: isAdministrator ? filters.userId : userId,
  }, authorizedScope, filters.customerId || filters.reference?.trim() ? authorizedActivityWhere(userId, await getPermissionContext(userId)) : undefined);
  const pageSize = Number.isSafeInteger(options.pageSize)
    ? Math.min(100, Math.max(1, options.pageSize ?? 50)) : 50;
  const cursor = decodeHistoryCursor(options.before ?? options.after);
  const boundary = cursor ? { cursor, backwards: Boolean(options.before) } : undefined;
  const page = boundary && Number.isSafeInteger(options.page) ? Math.max(1, options.page ?? 1) : 1;
  const direction = boundary?.backwards ? "asc" : "desc";
  const totalCalendar = await prisma.workLog.count({ where });
  const windowSize = pageSize + 1;
  const [mappedCustomer, filteredLegacyUser] = await Promise.all([
    filters.customerId ? prisma.customer.findUnique({
      where: { id: filters.customerId }, select: { legacyId: true, legacySource: true },
    }) : null,
    isAdministrator && filters.userId ? prisma.legacyIdentity.findUnique({
      where: { userId: filters.userId }, select: { legacyUserId: true, source: true },
    }) : null,
  ]);
  const canReadLegacy = !options.excludeLegacy && (isAdministrator || legacyIdentity?.source === CONTROL_HORARIO_SOURCE);
  const mappedOwner = filteredLegacyUser?.source === CONTROL_HORARIO_SOURCE ? filteredLegacyUser.legacyUserId : undefined;
  const mappedClient = mappedCustomer?.legacySource === CONTROL_HORARIO_SOURCE ? mappedCustomer.legacyId : null;
  const includeLegacy = canReadLegacy && filters.status !== "CANCELLED"
    && (!filters.customerId || Boolean(mappedClient))
    && (!isAdministrator || !filters.userId || Boolean(mappedOwner));
  const calendarHighlightedId = options.highlightedRecord?.source === "CALENDAR"
    ? options.highlightedRecord.id
    : options.highlightedWorkLogId;
  const legacyHighlightedId = options.highlightedRecord?.source === "CONTROL_HORARIO"
    ? options.highlightedRecord.id
    : undefined;
  function unavailableHistory(error: unknown) {
    if (!options.allowUnavailableLegacyHistory && !isLegacySchemaUnavailableError(error)) throw error;
    return { items: [], total: 0, unavailable: true } as const;
  }
  const [records, highlightedRecord, legacyResult, highlightedLegacyResult] = await Promise.all([
    totalCalendar ? prisma.workLog.findMany({
      where: { AND: [where, calendarBoundaryWhere(boundary)] },
      include: workLogInclude,
      orderBy: [{ workDate: direction }, { startedAt: direction }, { id: direction }],
      take: Math.min(windowSize, totalCalendar),
    }) : Promise.resolve([]),
    calendarHighlightedId
      ? prisma.workLog.findFirst({
          where: { AND: [authorizedScope, { id: calendarHighlightedId }] },
          include: workLogInclude,
        })
      : Promise.resolve(null),
    includeLegacy
      ? readLegacyHistory({
          legacyUserId: isAdministrator ? mappedOwner : legacyIdentity?.legacyUserId,
          legacyCustomerId: mappedClient ?? undefined,
          deniedTerritory: sharedTerritory,
          boundary,
          dateFrom: filters.dateFrom?.toISOString().slice(0, 10),
          dateTo: filters.dateTo?.toISOString().slice(0, 10),
          reference: filters.reference,
          status: filters.status === "CANCELLED" ? undefined : filters.status,
          take: windowSize,
        }).catch(unavailableHistory)
      : Promise.resolve({ items: [], total: 0 }),
    canReadLegacy && legacyHighlightedId
      ? readLegacyHistory({
          legacyUserId: isAdministrator ? undefined : legacyIdentity?.legacyUserId,
          workLogId: legacyHighlightedId,
          deniedTerritory: sharedTerritory,
          take: 1,
        }).catch(unavailableHistory)
      : Promise.resolve({ items: [], total: 0 }),
  ]);
  const sharedHighlight = highlightedLegacyResult.items[0];
  const highlightedItem = sharedHighlight ? serializeLegacyWorkLog(sharedHighlight)
    : highlightedRecord ? await serializeWorkLogRecord(userId, highlightedRecord) : null;
  const entries = [
    ...records.map((record) => ({
      cursor: { source: "CALENDAR" as const, id: record.id, day: record.workDate.toISOString().slice(0, 10), start: record.startedAt.toISOString() },
      presentation: () => serializeWorkLogRecord(userId, record),
    })),
    ...legacyResult.items.map((record) => ({
      cursor: { source: "CONTROL_HORARIO" as const, id: record.id, day: record.workDate, start: record.startedAt },
      presentation: async () => serializeLegacyWorkLog(record),
    })),
  ].sort((left, right) => (boundary?.backwards ? -1 : 1) * compareHistoryRows(left.cursor, right.cursor));
  const selected = entries.slice(0, pageSize);
  if (boundary?.backwards) selected.reverse();

  const items = await Promise.all(selected.map((item) => item.presentation()));
  const first = selected[0], last = selected.at(-1);
  const hasNextPage = boundary?.backwards ? Boolean(last) : entries.length > pageSize;
  const hasPreviousPage = boundary?.backwards ? entries.length > pageSize : Boolean(boundary);

  return {
    items,
    highlightedItem,
    highlightedHistoryId: highlightedItem?.historyId ?? null,
    highlightedWorkLogId: highlightedRecord?.id ?? null,
    page,
    pageSize,
    total: totalCalendar + legacyResult.total,
    legacyUnavailable: "unavailable" in legacyResult || "unavailable" in highlightedLegacyResult,
    hasNextPage,
    nextCursor: hasNextPage && last ? encodeHistoryCursor(last.cursor) : null,
    previousCursor: hasPreviousPage && first ? encodeHistoryCursor(first.cursor) : null,
  };
}
