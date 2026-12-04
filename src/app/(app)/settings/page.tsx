import type { Prisma } from "@prisma/client";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AdministrationPage,
  type AdministrationModel,
} from "@/features/administration/administration-page";
import { getCurrentUser } from "@/lib/auth";
import {
  canAccessUserAdministration,
  requireAdministrationAccess,
} from "@/lib/permissions";
import { getPrisma } from "@/lib/prisma";
import { presentPermission } from "@/lib/presentation/formatters";
import { UserDirectory } from "@/features/team/user-directory";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return (
      <main className="page-shell">
        <Alert>
          <AlertTitle>Acceso no disponible</AlertTitle>
          <AlertDescription>
            Tu sesión no tiene permisos de administración.
          </AlertDescription>
        </Alert>
      </main>
    );
  }
  const [canManageCatalog, canManageUsers, params] = await Promise.all([
    requireAdministrationAccess(currentUser.id).then(
      () => true,
      () => false,
    ),
    canAccessUserAdministration(currentUser.id),
    searchParams,
  ]);
  if (!canManageCatalog && !canManageUsers) {
    return (
      <main className="page-shell">
        <Alert>
          <AlertTitle>Acceso restringido</AlertTitle>
          <AlertDescription>
            Tu cuenta no tiene acceso a Administración.
          </AlertDescription>
        </Alert>
      </main>
    );
  }

  const initialSection =
    canManageCatalog && params?.tab === "permissions"
      ? "permissions"
      : canManageCatalog && params?.tab === "customers"
        ? "customers"
        : canManageUsers
          ? "users"
          : "customers";
  const users =
    initialSection === "users" ? (
      <UserDirectory currentUser={currentUser} params={params} />
    ) : undefined;
  if (!canManageCatalog)
    return (
      <AdministrationPage
        canManageUsers
        initialSection={initialSection}
        users={users}
      />
    );

  const prisma = getPrisma();
  const query =
    typeof params?.q === "string" ? params.q.trim().slice(0, 160) : "";
  const status =
    params?.status === "active" || params?.status === "inactive"
      ? params.status
      : "all";
  const requestedPage =
    typeof params?.page === "string" && /^\d{1,9}$/.test(params.page)
      ? Number(params.page)
      : 1;
  const pageSize = 20;
  const where: Prisma.CustomerWhereInput = {
    ...(status === "all" ? {} : { isActive: status === "active" }),
    ...(query
      ? {
          OR: [
            { name: { contains: query } },
            { code: { contains: query } },
            { locations: { some: { name: { contains: query } } } },
          ],
        }
      : {}),
  };
  const total = await prisma.customer.count({ where });
  const page = Math.min(
    Math.max(requestedPage, 1),
    Math.max(1, Math.ceil(total / pageSize)),
  );
  const [customers, roles, permissions, actorAssignment, overallTotal] =
    await Promise.all([
      prisma.customer.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: [{ name: "asc" }, { id: "asc" }],
        select: {
          id: true,
          name: true,
          code: true,
          isActive: true,
          _count: { select: { locations: true } },
          locations: {
            take: 20,
            orderBy: [{ sortOrder: "asc" }, { name: "asc" }, { id: "asc" }],
            select: { id: true, name: true, isActive: true },
          },
        },
      }),
      prisma.role.findMany({
        include: {
          permissions: { select: { permissionId: true } },
          assignments: { distinct: ["userId"], select: { userId: true } },
        },
        orderBy: { priority: "desc" },
      }),
      prisma.permission.findMany({
        orderBy: [{ category: "asc" }, { label: "asc" }],
      }),
      prisma.userRoleAssignment.findFirst({
        where: { userId: currentUser.id, scopeType: "GLOBAL" },
        orderBy: { role: { priority: "desc" } },
        select: { role: { select: { priority: true } } },
      }),
      query || status !== "all"
        ? prisma.customer.count()
        : Promise.resolve(total),
    ]);

  const model: AdministrationModel = {
    actorPriority: actorAssignment?.role.priority ?? 0,
    countries: [],
    customers: customers.map(({ _count, ...customer }) => ({
      ...customer,
      locationCount: _count.locations,
    })),
    customerDirectory: { page, pageSize, query, status, total, overallTotal },
    permissions: permissions.map(presentPermission),
    roles: roles.map((role) => ({
      id: role.id,
      key: role.key,
      name: role.name,
      description: role.description,
      isSystem: role.isSystem,
      priority: role.priority,
      userCount: role.assignments.length,
      permissionIds: role.permissions.map(({ permissionId }) => permissionId),
    })),
  };

  return (
    <AdministrationPage
      canManageUsers={canManageUsers}
      initialSection={initialSection}
      model={model}
      users={users}
    />
  );
}
