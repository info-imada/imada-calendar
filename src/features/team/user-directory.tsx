import type { Prisma } from "@prisma/client";
import { redirect } from "next/navigation";

import {
  TeamWorkspace,
  type TeamDirectory,
  type TeamMember,
  type TeamWorkspaceModel,
} from "@/features/team/team-workspace";
import { authorizedWorkContexts, resolveWorkContext } from "@/lib/authorization/work-context";
import { presentPermission } from "@/lib/presentation/formatters";
import { resolveEffectivePermissions } from "@/lib/authorization/effective-permissions";
import {
  getEffectivePermissions,
  type EffectivePermissions,
  canAccessUserAdministration,
  type PermissionResource,
} from "@/lib/permissions";
import { getPrisma } from "@/lib/prisma";

function scopeLabel(input: {
  scopeType?: string;
  country?: { name: string } | null;
  team?: { name: string; country?: { name: string } } | null;
}) {
  if (input.scopeType === "GLOBAL") return "Global";
  if (input.team) {
    return input.team.country
      ? `${input.team.country.name} · ${input.team.name}`
      : input.team.name;
  }
  return input.country?.name ?? "Alcance sin definir";
}

export async function UserDirectory({ currentUser, params }: {
  currentUser: { id: string };
  params?: Record<string, string | string[] | undefined>;
}) {
  if (!await canAccessUserAdministration(currentUser.id)) redirect("/calendar");
  const prisma = getPrisma();
  const actorAssignments = await prisma.userRoleAssignment.findMany({
    where: { userId: currentUser.id },
    include: {
      role: { select: { priority: true } },
      team: { select: { countryId: true } },
    },
  });
  const hasGlobalScope = actorAssignments.some(
    (assignment) => assignment.scopeType === "GLOBAL",
  );
  const countryScopeIds = new Set(
    actorAssignments.flatMap((assignment) =>
      assignment.scopeType === "COUNTRY" && assignment.countryId
        ? [assignment.countryId]
        : [],
    ),
  );
  const visibleCountryIds = new Set(
    actorAssignments.flatMap((assignment) => {
      const countryId = assignment.countryId ?? assignment.team?.countryId;
      return countryId ? [countryId] : [];
    }),
  );
  const teamIds = new Set(
    actorAssignments.flatMap((assignment) =>
      assignment.teamId ? [assignment.teamId] : [],
    ),
  );
  const permissionResources: Array<PermissionResource | undefined> = hasGlobalScope
    ? [undefined]
    : [
        ...[...countryScopeIds].map((countryId) => ({ countryId })),
        ...actorAssignments.flatMap((assignment) =>
          assignment.teamId
            ? [{
                countryId: assignment.team?.countryId,
                teamId: assignment.teamId,
              }]
            : [],
        ),
      ];
  const actorPermissionSets = await Promise.all(
    permissionResources.map((resource) =>
      getEffectivePermissions(currentUser.id, resource),
    ),
  );
  if (
    !actorPermissionSets.some((permissions) =>
      permissions.can("availability:read"),
    )
  ) {
    redirect("/calendar");
  }

  const usersWhere: Prisma.UserWhereInput | undefined = hasGlobalScope
    ? undefined
    : {
        OR: [
          { id: currentUser.id },
          {
            roleAssignments: {
              some: {
                OR: [
                  ...(countryScopeIds.size
                    ? [
                        { countryId: { in: [...countryScopeIds] } },
                        { team: { countryId: { in: [...countryScopeIds] } } },
                      ]
                    : []),
                  ...(teamIds.size
                    ? [{ teamId: { in: [...teamIds] } }]
                    : []),
                ],
              },
            },
          },
        ],
      };
  const countriesWhere: Prisma.CountryWhereInput | undefined = hasGlobalScope
    ? undefined
    : { id: { in: [...visibleCountryIds] } };
  const mergedActorPermissions: EffectivePermissions = {
    roles: [...new Set(actorPermissionSets.flatMap(({ roles }) => roles))],
    permissions: new Set(
      actorPermissionSets.flatMap(({ permissions }) => [...permissions]),
    ),
    sources: Object.assign(
      {},
      ...actorPermissionSets.map(({ sources }) => sources),
    ),
    can(permission) {
      return this.permissions.has(permission);
    },
  };
  const globalActorPermissions = hasGlobalScope
    ? actorPermissionSets[0]
    : null;

  const query = typeof params?.q === "string" ? params.q.trim().slice(0, 160) : "";
  const roleId = hasGlobalScope && typeof params?.role === "string" && /^[a-zA-Z0-9_-]{1,191}$/.test(params.role)
    ? params.role : undefined;
  const status = params?.status === "ACTIVE" || params?.status === "PENDING" || params?.status === "SUSPENDED" ? params.status : "ALL";
  const order = params?.order === "asc" || params?.order === "desc" ? params.order : "original";
  const requestedPage = typeof params?.page === "string" && /^\d{1,9}$/.test(params.page) ? Number(params.page) : 1;
  const pageSize = 20;
  const searchWhere: Prisma.UserWhereInput = query ? {
    OR: [
      { name: { contains: query } },
      { email: { contains: query } },
    ],
  } : {};
  const directoryWhere: Prisma.UserWhereInput = {
    AND: [
      usersWhere ?? {}, searchWhere, status === "ALL" ? {} : { accessStatus: status },
      roleId ? { roleAssignments: { some: { roleId } } } : {},
    ],
  };
  const now = new Date();
  const total = await prisma.user.count({ where: directoryWhere });
  const page = Math.min(Math.max(requestedPage, 1), Math.max(1, Math.ceil(total / pageSize)));
  const directory: TeamDirectory = { query, status, order, page, pageSize, total, roleId };
  const [users, roles, countries, permissions, overallTotal] = await Promise.all([
      prisma.user.findMany({
        where: directoryWhere,
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          name: true,
          email: true,
          accessStatus: true,
          timezone: true,
          defaultWorkScope: true,
          credential: { select: { userId: true } },
          _count: { select: { assignedActivities: { where: { startsAt: { gte: now } } } } },
          availability: {
            where: { endsAt: { gte: new Date() } },
            orderBy: { startsAt: "asc" },
            take: 1,
            select: { startsAt: true },
          },
          roleAssignments: {
            include: {
              role: {
                include: {
                  permissions: {
                    include: { permission: true },
                  },
                },
              },
              country: { select: { id: true, name: true } },
              team: {
                select: {
                  id: true,
                  name: true,
                  countryId: true,
                  country: { select: { name: true } },
                },
              },
            },
            orderBy: { role: { priority: "desc" } },
          },
          permissionOverrides: {
            include: {
              permission: true,
              country: { select: { name: true } },
              team: {
                select: {
                  name: true,
                  country: { select: { name: true } },
                },
              },
            },
            orderBy: { createdAt: "desc" },
          },
        },
        orderBy: order === "original" ? [{ accessStatus: "asc" }, { name: "asc" }, { id: "asc" }] : [{ name: order }, { id: "asc" }],
      }),
      prisma.role.findMany({ orderBy: { priority: "desc" } }),
      prisma.country.findMany({
        where: countriesWhere,
        include: {
          teams: {
            orderBy: { name: "asc" },
          },
        },
        orderBy: { name: "asc" },
      }),
      prisma.permission.findMany({
        orderBy: [{ category: "asc" }, { label: "asc" }],
      }),
      query || roleId || status !== "ALL" ? prisma.user.count({ where: usersWhere }) : Promise.resolve(total),
    ]);

  const members: TeamMember[] = users.map((user) => {
    const assignments = user.roleAssignments.map((assignment) => ({
      id: assignment.id,
      roleId: assignment.roleId,
      roleKey: assignment.role.key,
      roleName: assignment.role.name,
      rolePriority: assignment.role.priority,
      scopeType: assignment.scopeType,
      countryId: assignment.countryId ?? assignment.team?.countryId ?? null,
      teamId: assignment.teamId,
      scopeLabel: scopeLabel(assignment),
    }));
    const rawAssignments = user.roleAssignments.map((assignment) => ({
      scopeType: assignment.scopeType,
      countryId: assignment.countryId,
      teamId: assignment.teamId,
      role: {
        key: assignment.role.key,
        priority: assignment.role.priority,
        permissions: assignment.role.permissions.map(
          ({ permission }) => permission.key,
        ),
      },
    }));
    const rawOverrides = user.permissionOverrides.map((override) => ({
      permissionKey: override.permission.key,
      effect: override.effect,
      countryId: override.countryId,
      teamId: override.teamId,
    }));
    const registrationContext = {
      assignments: rawAssignments, overrides: rawOverrides,
      resolve: (resource?: PermissionResource) => resolveEffectivePermissions({ assignments: rawAssignments, overrides: rawOverrides, resource }),
    };
    const registrationOptions = globalActorPermissions?.roles.includes("ADMIN") && globalActorPermissions.can("catalog:manage")
      ? [...new Map(["worklog:create", "activity:create"].flatMap(permission =>
        authorizedWorkContexts(countries, registrationContext, permission).map(scope => [scope.key, scope.label] as const),
      ))].map(([key, label]) => ({ key, label }))
      : [];
    const registrationNeedsSetup = registrationOptions.length > 0
      && !resolveWorkContext(countries, registrationContext, "worklog:create", user.defaultWorkScope);
    const scopeEntries = new Map<
      string,
      { label: string; countryId?: string | null; teamId?: string | null }
    >([["GLOBAL", { label: "Global" }]]);
    for (const assignment of user.roleAssignments) {
      const key = assignment.teamId
        ? `TEAM:${assignment.teamId}`
        : assignment.countryId
          ? `COUNTRY:${assignment.countryId}`
          : "GLOBAL";
      scopeEntries.set(key, {
        label: scopeLabel(assignment),
        countryId: assignment.countryId ?? assignment.team?.countryId,
        teamId: assignment.teamId,
      });
    }
    const permissionScopes = [...scopeEntries.entries()]
      .map(([key, scope]) => {
        const resolved = resolveEffectivePermissions({
          assignments: rawAssignments,
          overrides: rawOverrides,
          resource:
            key === "GLOBAL"
              ? undefined
              : { countryId: scope.countryId, teamId: scope.teamId },
        });
        return {
          key,
          label: scope.label,
          permissions: permissions
            .filter((permission) => resolved.can(permission.key))
            .map(({ key, label, category }) => ({
              ...presentPermission({ key, label, category }),
              source:
                (resolved.sources[key]?.grants ?? 0) > 0
                  ? ("override" as const)
                  : ("role" as const),
            })),
        };
      })
      .filter((scope) => scope.permissions.length > 0);

    return {
      id: user.id,
      name: user.name ?? "Sin nombre",
      timezone: user.timezone,
      defaultWorkScope: user.defaultWorkScope,
      registrationOptions,
      registrationNeedsSetup,
      email: user.email ?? "Sin correo",
      accessStatus: user.accessStatus,
      hasLocalCredential: Boolean(user.credential),
      activities: user._count.assignedActivities,
      nextAbsence: user.availability[0]
        ? user.availability[0].startsAt.toLocaleDateString("es-PA", {
            day: "2-digit",
            month: "short",
          })
        : null,
      assignments,
      permissionScopes,
      overrides: user.permissionOverrides.map((override) => ({
        id: override.id,
        permissionId: override.permissionId,
        permissionKey: override.permission.key,
        permissionLabel: presentPermission(override.permission).label,
        category: override.permission.category,
        effect: override.effect,
        scopeLabel: scopeLabel({
          scopeType:
            override.teamId ? "TEAM" : override.countryId ? "COUNTRY" : "GLOBAL",
          country: override.country,
          team: override.team,
        }),
      })),
    };
  });

  const actorPriority = Math.max(0, ...actorAssignments.map(({ role }) => role.priority));
  const model: TeamWorkspaceModel = {
    currentUserId: currentUser.id,
    canManageUsers: mergedActorPermissions.can("team:manage"),
    isGlobalAdmin:
      Boolean(globalActorPermissions?.roles.includes("ADMIN")) &&
      Boolean(globalActorPermissions?.can("catalog:manage")),
    actorPriority,
    directory: { ...directory, overallTotal },
    members,
    roles: roles.map((role) => ({
      id: role.id,
      key: role.key,
      name: role.name,
      priority: role.priority,
    })),
    permissions: permissions.map(({ id, key, label, category }) => presentPermission({ id, key, label, category })),
    countries: countries.map((country) => ({
      id: country.id,
      name: country.name,
      teams: country.teams
        .filter(
          (team) =>
            hasGlobalScope ||
            countryScopeIds.has(country.id) ||
            teamIds.has(team.id),
        )
        .map((team) => ({ id: team.id, name: team.name })),
    })),
  };

  return <TeamWorkspace model={model} embedded />;
}
