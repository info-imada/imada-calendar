import "server-only";

import type { Prisma } from "@prisma/client";
import type { getPermissionContext } from "@/lib/permissions";

type Context = Awaited<ReturnType<typeof getPermissionContext>>;
type Catalog = { id: string; name: string; teams: { id: string; name: string }[] }[];
type WorkContext = { countryId: string; teamId?: string; key: string; label: string };

export function authorizedWorkContexts(
  countries: Catalog,
  context: Context,
  permission: string,
): WorkContext[] {
  return countries.flatMap(country => [
    { countryId: country.id, key: `COUNTRY:${country.id}`, label: country.name },
    ...country.teams.map(team => ({
      countryId: country.id, teamId: team.id, key: `TEAM:${team.id}`, label: `${country.name} · ${team.name}`,
    })),
  ]).filter(scope => context.resolve(scope).can(permission));
}

export function resolveWorkContext(
  countries: Catalog,
  context: Context,
  permission: string,
  preference?: string | null,
) {
  const candidates = authorizedWorkContexts(countries, context, permission);
  if (preference) return candidates.find(scope => scope.key === preference);
  const countryScopes = new Set(candidates.flatMap(scope => scope.teamId ? [] : [scope.countryId]));
  const distinctContexts = candidates.filter(scope =>
    !scope.teamId ||
    !countryScopes.has(scope.countryId) ||
    context.assignments.some(assignment =>
      assignment.teamId === scope.teamId && assignment.role.permissions.includes(permission),
    ) ||
    context.overrides.some(override =>
      override.teamId === scope.teamId && override.effect === "GRANT" && override.permissionKey === permission,
    ),
  );
  return distinctContexts.length === 1 ? distinctContexts[0] : undefined;
}

export function readWorkContextCatalog(transaction: Pick<Prisma.TransactionClient, "country">) {
  return transaction.country.findMany({
    select: { id: true, name: true, teams: { select: { id: true, name: true } } },
  });
}
