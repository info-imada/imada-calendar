import { calendarCivilDay } from "@/lib/dates/activity-time";
import { addCivilDays, civilDateAt, effectiveTimezone } from "@/lib/dates/timezone";
import "server-only";

import { resolveWorkLogStartMode } from "@/lib/work-logs/policy";

import { AccessStatus, Prisma, ScopeType } from "@prisma/client";

import type { ActivityWorkspaceModel } from "@/features/activities/activity-types";
import { getActivityStatusSyncDecision } from "@/lib/activities/work-log-status-sync";
import { getPermissionContext, type PermissionResource } from "@/lib/permissions";
import { getPrisma } from "@/lib/prisma";
import { loadSharedWorkLogSummaries } from "@/lib/activities/shared-work-log-summary";

type ScopeAssignment = {
  scopeType: ScopeType;
  countryId: string | null;
  teamId: string | null;
};

export function buildActivityScopeWhere(
  userId: string,
  assignments: ScopeAssignment[],
): Prisma.ActivityWhereInput {
  if (assignments.some((assignment) => assignment.scopeType === ScopeType.GLOBAL)) return {};

  const countryIds = [...new Set(assignments.flatMap((assignment) => assignment.countryId ? [assignment.countryId] : []))];
  const teamIds = [...new Set(assignments.flatMap((assignment) => assignment.teamId ? [assignment.teamId] : []))];
  const OR: Prisma.ActivityWhereInput[] = [];
  if (countryIds.length) OR.push({ countryId: { in: countryIds } });
  if (teamIds.length) OR.push({ teamId: { in: teamIds } });
  OR.push({ assignedToId: userId }, { createdById: userId });
  return { OR };
}

const activityInclude = {
    country: { select: { id: true, code: true, name: true } },
    team: { select: { id: true, name: true } },
    customer: { select: { id: true, name: true, code: true, isActive: true } },
    customerLocation: { select: { id: true, name: true, isActive: true } },
    type: { select: { id: true, code: true, name: true, color: true } },
    status: { select: { id: true, code: true, name: true, color: true } },
    priority: { select: { id: true, code: true, name: true, color: true, level: true } },
    assignedTo: { select: { id: true, email: true, name: true } },
    createdBy: { select: { id: true, email: true, name: true } },
    journey: { select: { id: true, status: true, userId: true } },
    workLog: { select: { id: true, status: true, userId: true } },
    controlHorarioWorkLogLink: { select: { workLogId: true } },
    series: { include: { recurrenceRule: true } },
  } satisfies Prisma.ActivityInclude;

type ActivityRow = Prisma.ActivityGetPayload<{ include: typeof activityInclude }>;
type ActivityPermissions = Awaited<ReturnType<typeof getPermissionContext>>;

export function authorizedActivityWhere(userId: string, context: ActivityPermissions): Prisma.ActivityWhereInput {
  const overrides = context.overrides.filter(({ permissionKey }) => permissionKey === "activity:read");
  const scopedOverride = (scope: { countryId: string | null; teamId: string | null }): Prisma.ActivityWhereInput =>
    scope.teamId ? { teamId: scope.teamId } : scope.countryId ? { countryId: scope.countryId } : {};
  const grants = overrides.filter(({ effect }) => effect === "GRANT");
  const denies = overrides.filter(({ effect }) => effect === "DENY");
  const allowedRoles = context.assignments.filter(({ role }) => role.permissions.includes("activity:read"));
  if (denies.some(({ countryId, teamId }) => !countryId && !teamId)) return { id: { in: [] } };

  const unrestricted = allowedRoles.some(({ scopeType }) => scopeType === "GLOBAL") ||
    grants.some(({ countryId, teamId }) => !countryId && !teamId);
  const allowed: Prisma.ActivityWhereInput = unrestricted ? {} : { OR: [
    ...allowedRoles.flatMap<Prisma.ActivityWhereInput>(({ scopeType, countryId, teamId }) => {
      if (scopeType === "COUNTRY" && countryId) return [{ countryId }];
      if (scopeType === "TEAM" && teamId) return [{ teamId }];
      return [];
    }),
    ...grants.map(scopedOverride),
  ] };
  const blockedCountries = denies.flatMap(({ countryId, teamId }) => countryId && !teamId ? [countryId] : []);
  const blockedTeams = denies.flatMap(({ teamId }) => teamId ? [teamId] : []);

  return { AND: [
    buildActivityScopeWhere(userId, context.assignments),
    allowed,
    blockedCountries.length ? { countryId: { notIn: blockedCountries } } : {},
    blockedTeams.length ? { OR: [{ teamId: null }, { teamId: { notIn: blockedTeams } }] } : {},
  ] };
}

const activityOrder = [{ startsAt: "desc" }, { createdAt: "desc" }, { id: "desc" }] satisfies Prisma.ActivityOrderByWithRelationInput[];

export async function getActivityWorkspaceModel(userId: string, requestedActivityId?: string): Promise<ActivityWorkspaceModel> {
  const prisma = getPrisma();
  const context = await getPermissionContext(userId, prisma);
  const assignments = context.assignments;
  const activityWhere = authorizedActivityWhere(userId, context);
  const hasGlobalScope = assignments.some((assignment) => assignment.scopeType === ScopeType.GLOBAL);
  const countryIds = assignments.flatMap((assignment) => assignment.countryId ? [assignment.countryId] : []);
  const teamIds = assignments.flatMap((assignment) => assignment.teamId ? [assignment.teamId] : []);
  const countryWhere: Prisma.CountryWhereInput = hasGlobalScope
    ? {}
    : { OR: [{ id: { in: countryIds } }, { teams: { some: { id: { in: teamIds } } } }] };
  const technicianWhere: Prisma.UserWhereInput = hasGlobalScope
    ? { accessStatus: AccessStatus.ACTIVE, roleAssignments: { some: {} } }
    : {
        accessStatus: AccessStatus.ACTIVE,
        roleAssignments: {
          some: {
            OR: [
              { scopeType: ScopeType.GLOBAL },
              { scopeType: ScopeType.COUNTRY, countryId: { in: countryIds } },
              { scopeType: ScopeType.TEAM, teamId: { in: teamIds } },
            ],
          },
        },
      };

  const [activities, countries, technicians, types, statuses, priorities, customers, viewer] = await Promise.all([
    prisma.activity.findMany({
      where: activityWhere,
      include: activityInclude,
      orderBy: activityOrder,
      take: 250,
    }),
    prisma.country.findMany({
      where: countryWhere,
      select: { id: true, code: true, name: true, teams: { select: { id: true, name: true }, orderBy: { name: "asc" } } },
      orderBy: { name: "asc" },
    }),
    prisma.user.findMany({
      where: technicianWhere,
      select: { id: true, email: true, name: true, timezone: true },
      orderBy: [{ name: "asc" }, { email: "asc" }],
    }),
    prisma.activityType.findMany({ where: { isActive: true }, select: { id: true, code: true, name: true, color: true }, orderBy: { sortOrder: "asc" } }),
    prisma.activityStatus.findMany({ where: { isActive: true }, select: { id: true, code: true, name: true, color: true }, orderBy: { sortOrder: "asc" } }),
    prisma.priority.findMany({ where: { isActive: true }, select: { id: true, code: true, name: true, color: true, level: true }, orderBy: { sortOrder: "asc" } }),
    prisma.customer.findMany({
      where: { isActive: true },
      select: {
        id: true, name: true, code: true, isActive: true,
        locations: { where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } },
      },
      orderBy: { name: "asc" },
    }),
    prisma.user.findUnique({ where: { id: userId }, select: { timezone: true } }),
  ]);
  // Calendar's bounded overview must never prevent an authorized deep link.
  if (requestedActivityId && !activities.some(({ id }) => id === requestedActivityId)) {
    const activity = await prisma.activity.findFirst({
      where: { AND: [activityWhere, { id: requestedActivityId }] },
      include: activityInclude,
    });
    if (activity) {
      activities.push(activity);
    }
  }

  const teamCountryById = new Map(
    countries.flatMap((country) =>
      country.teams.map((team) => [team.id, country.id] as const),
    ),
  );
  const createResources: Array<PermissionResource | undefined> = hasGlobalScope
    ? [undefined]
    : assignments.flatMap<PermissionResource>((assignment) => {
        if (assignment.scopeType === ScopeType.COUNTRY && assignment.countryId) {
          return [{ countryId: assignment.countryId }];
        }
        if (assignment.scopeType === ScopeType.TEAM && assignment.teamId) {
          return [{
            countryId: teamCountryById.get(assignment.teamId),
            teamId: assignment.teamId,
          }];
        }
        return [];
      });
  return {
    currentUserId: userId,
    viewerTimezone: effectiveTimezone(viewer?.timezone),
    supportsServerSearch: true,
    canCreate: createResources.some((resource) => context.resolve(resource).can("activity:create")),
    canAssign: createResources.some((resource) => context.resolve(resource).can("activity:assign")),
    showTechnicians: createResources.some((resource) => context.resolve(resource).can("team:manage") || (hasGlobalScope && context.resolve(resource).can("activity:assign"))),
    countries,
    customers,
    technicians,
    types,
    statuses,
    priorities,
    activities: await serializeActivities(userId, context, activities),
  };
}

async function serializeActivities(userId: string, context: ActivityPermissions, activities: ActivityRow[]): Promise<ActivityWorkspaceModel["activities"]> {
  if (!activities.length) return [];
  const sharedIds = activities.flatMap((activity) => activity.controlHorarioWorkLogLink
    ? [activity.controlHorarioWorkLogLink.workLogId.toString()]
    : []);
  const sharedSummaries = await loadSharedWorkLogSummaries(sharedIds);
  const user = await getPrisma().user.findUnique({ where: { id: userId }, select: {
    accessStatus: true, legacyIdentity: { select: { source: true, legacyUserId: true } },
  } });
  const identity = user?.legacyIdentity;
  const mayStart = user && resolveWorkLogStartMode(user) === "IMADA";
  return activities.map(({ controlHorarioWorkLogLink, ...activity }) => {
      const permissions = context.resolve({ countryId: activity.countryId, teamId: activity.teamId });
      const sharedId = controlHorarioWorkLogLink?.workLogId.toString();
      const sharedSummary = sharedId ? sharedSummaries.get(sharedId) : undefined;
      const calendarLog = activity.workLog ?? activity.journey;
      const hasWorkLog = Boolean(calendarLog || sharedId);
      const isOwner = calendarLog?.userId === userId
        || Boolean(sharedSummary && identity?.legacyUserId === sharedSummary.userId);
      const canOpenWorkLog = hasWorkLog && (isOwner || permissions.can("worklog:read"));
      return ({
      ...activity,
      journey: undefined,
      startsAt: activity.startsAt.toISOString(),
      endsAt: activity.endsAt.toISOString(),
      createdAt: activity.createdAt.toISOString(),
      updatedAt: activity.updatedAt.toISOString(),
      series: activity.series ? {
        id: activity.series.id,
        recurrenceRule: activity.series.recurrenceRule ? {
          frequency: activity.series.recurrenceRule.frequency,
          interval: activity.series.recurrenceRule.interval,
          endsAt: activity.series.recurrenceRule.endsAt?.toISOString() ?? null,
          timezone: activity.series.recurrenceRule.timezone,
        } : null,
      } : null,
      comments: [],
      audit: [],
      serverPagedEntries: true,
      capabilities: {
        canComment: permissions.can("activity:comment"),
        canReadAudit: permissions.can("audit:read"),
        canUpdate: permissions.can("activity:update"),
        canCreateWorkLog: Boolean(mayStart) && permissions.can("worklog:create") && !hasWorkLog
          && (!activity.assignedTo || activity.assignedTo.id === userId)
          && !["COMPLETED", "CANCELLED", "BLOCKED"].includes(activity.status.code),
        canOpenWorkLog,
        canContinueWorkLog: isOwner && (calendarLog?.status === "IN_PROGRESS" || calendarLog?.status === "COMPLETION_PENDING"),
        canResynchronizeWorkLog: Boolean(activity.workLog)
          && Boolean(activity.workLogStatusOverrideAt)
          && permissions.roles.includes("ADMIN")
          && permissions.can("worklog:admin-update"),
      },
      workLog: hasWorkLog ? {
        id: calendarLog?.id ?? sharedId!,
        source: calendarLog ? "CALENDAR" as const : "CONTROL_HORARIO" as const,
        status: calendarLog?.status ?? sharedSummary?.status ?? null,
        sync: {
          gateActive: Boolean(activity.workLog && activity.workLogStatusOverrideAt),
          isOutOfSync: (() => {
            if (!activity.workLog || !activity.workLogStatusOverrideAt) return false;
            const decision = getActivityStatusSyncDecision({
              activityStatusCode: activity.status.code,
              workLogStatus: activity.workLog.status,
              hasPersistentOverride: false,
            });
            return decision.kind === "UPDATE";
          })(),
        },
      } : null,
    });
  });
}

type AgendaSearchFilters = {
  query: string;
  country?: string;
  customer?: string;
  technician?: string;
  status?: string;
  priority?: string;
  quickFilter: "all" | "today" | "mine" | "unassigned" | "pending";
  from?: number;
  to?: number;
  page: number;
};

export async function searchAgendaActivities(userId: string, filters: AgendaSearchFilters) {
  const prisma = getPrisma();
  const context = await getPermissionContext(userId, prisma);
  const { query, country, customer, technician, status, priority, quickFilter, from, to } = filters;
  const isPersonalUpcoming = quickFilter === "mine" && from === undefined && to === undefined && !query;
  const quickWhere: Prisma.ActivityWhereInput = {
    all: {},
    mine: { assignedToId: userId },
    unassigned: { assignedToId: null },
    pending: { status: { code: { notIn: ["COMPLETED", "CANCELLED"] } } },
    today: {},
  }[quickFilter];
  const dateFilters: Prisma.ActivityWhereInput[] = [];
  if (quickFilter === "today" || isPersonalUpcoming || from !== undefined || to !== undefined) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { timezone: true } });
    const viewerZone = effectiveTimezone(user?.timezone);
    const today = civilDateAt(new Date(), viewerZone);
    if (isPersonalUpcoming) {
      dateFilters.push({ endsAt: { gt: calendarCivilDay(today, viewerZone) }, status: { code: { not: "CANCELLED" } } });
    }
    const firstDay = from === undefined ? undefined : civilDateAt(from, viewerZone);
    const lastDay = to === undefined ? undefined : civilDateAt(to, viewerZone);
    const lower = quickFilter === "today" && (!firstDay || firstDay < today) ? today : firstDay;
    const upper = quickFilter === "today" && (!lastDay || lastDay > today) ? today : lastDay;
    const range = (zone: string) => ({
      gte: lower ? calendarCivilDay(lower, zone) : undefined,
      lt: upper ? calendarCivilDay(addCivilDays(upper, 1), zone) : undefined,
    });
    const allDayZones = await prisma.activity.findMany({
      where: { AND: [authorizedActivityWhere(userId, context), { allDay: true, schedulingTimezone: { not: null } }] },
      distinct: ["schedulingTimezone"],
      select: { schedulingTimezone: true },
    });
    if (lower || upper) dateFilters.push({ OR: [
      { OR: [{ allDay: false }, { schedulingTimezone: null }], startsAt: range(viewerZone) },
      ...allDayZones.map(({ schedulingTimezone }) => ({
        allDay: true, schedulingTimezone, startsAt: range(effectiveTimezone(schedulingTimezone)),
      })),
    ] });
  }
  const match = { contains: query.replace(/[\\%_]/g, "\\$&") };
  const where: Prisma.ActivityWhereInput = { AND: [
    authorizedActivityWhere(userId, context),
    quickWhere,
    ...dateFilters,
    { countryId: country, customerId: customer, assignedToId: technician, statusId: status, priorityId: priority,
    },
    query ? { OR: [
      { title: match }, { description: match }, { partNumber: match }, { machineReference: match },
      { customer: { name: match } },
      { assignedTo: { OR: [{ name: match }, { email: match }] } },
    ] } : {},
  ] };
  const pageSize = 20;
  const total = await prisma.activity.count({ where });
  const page = Math.min(filters.page, Math.max(1, Math.ceil(total / pageSize)));
  const rows = total ? await prisma.activity.findMany({
    where, include: activityInclude,
    orderBy: isPersonalUpcoming ? [{ startsAt: "asc" }, { id: "asc" }] : activityOrder,
    skip: (page - 1) * pageSize, take: pageSize,
  }) : [];
  return { activities: await serializeActivities(userId, context, rows), total, page, pageSize };
}

export async function readCalendarPeriod(userId: string, start: Date, end: Date) {
  const prisma = getPrisma();
  const context = await getPermissionContext(userId, prisma);
  const rows = await prisma.activity.findMany({
    where: { AND: [authorizedActivityWhere(userId, context), { OR: [
      { startsAt: { lt: end }, endsAt: { gt: start } },
      { allDay: true, schedulingTimezone: { not: null }, startsAt: { lt: new Date(end.getTime() + 2 * 86_400_000) }, endsAt: { gt: new Date(start.getTime() - 2 * 86_400_000) } },
    ] }] },
    include: activityInclude,
    orderBy: activityOrder,
  });
  return serializeActivities(userId, context, rows);
}
