import "server-only";

import { AccessStatus, type NotificationKind, type Prisma } from "@prisma/client";

import { resolveEffectivePermissions } from "@/lib/authorization/effective-permissions";
import type { NotificationRecipient } from "@/lib/notifications/types";

type RecipientStore = Prisma.TransactionClient;

const supervisorAuthorizationSelect = {
  id: true,
  email: true,
  name: true,
  roleAssignments: {
    select: {
      scopeType: true,
      countryId: true,
      teamId: true,
      role: {
        select: {
          key: true,
          priority: true,
          permissions: { select: { permission: { select: { key: true } } } },
        },
      },
    },
  },
  permissionOverrides: {
    select: {
      effect: true,
      countryId: true,
      teamId: true,
      permission: { select: { key: true } },
    },
  },
} satisfies Prisma.UserSelect;

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

/**
 * Normalizes delivery lists at the final application boundary. A recipient in
 * `to` is never repeated in `cc`; this prevents duplicate mail while keeping
 * the event's primary audience explicit.
 */
export function dedupeRecipients(input: { to: readonly string[]; cc: readonly string[] }) {
  const normalizeList = (items: readonly string[]) => [...new Set(
    items
      .filter((item): item is string => typeof item === "string")
      .map(normalizeEmail)
      .filter((email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)),
  )];
  const to = normalizeList(input.to);
  const toSet = new Set(to);
  return {
    to,
    cc: normalizeList(input.cc).filter((email) => !toSet.has(email)),
  };
}

/**
 * E2E containment is deliberately resolved at dispatch time rather than when
 * an outbox row is created. That makes retries just as safe as first sends.
 * The variable is server-only: this module is imported only by server code.
 */
export function getE2eEmailRecipientOverride(): string | null {
  const value = process.env.E2E_EMAIL_RECIPIENT_OVERRIDE?.trim();
  if (!value) return null;
  const email = normalizeEmail(value);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

export function resolveEffectiveEmailRecipients(input: { to: string[]; cc: string[] }) {
  const override = getE2eEmailRecipientOverride();
  return override ? { to: [override], cc: [] } : input;
}

export function composeEmailRecipients(input: {
  directRecipients: NotificationRecipient[];
  supervisors: NotificationRecipient[];
}): { to: string[]; cc: string[] } {
  const direct = input.directRecipients
    .flatMap((item) => (item.email ? [normalizeEmail(item.email)] : []));
  const supervisors = input.supervisors
    .flatMap((item) => (item.email ? [normalizeEmail(item.email)] : []));
  const uniqueDirect = dedupeRecipients({ to: direct, cc: [] }).to;
  const uniqueSupervisors = dedupeRecipients({ to: supervisors, cc: [] }).to;
  const primary = uniqueDirect[0] ?? uniqueSupervisors[0];
  if (!primary) return { to: [], cc: [] };
  return dedupeRecipients({ to: [primary], cc: [...uniqueDirect.slice(1), ...uniqueSupervisors] });
}

export function notificationDedupeKey(
  eventId: string,
  kind: NotificationKind,
) {
  return `${eventId}:${kind}`;
}

export async function resolveActivitySupervisors(
  transaction: RecipientStore,
  resource: { countryId: string; teamId?: string | null },
): Promise<NotificationRecipient[]> {
  const candidates = await transaction.user.findMany({
    where: { accessStatus: AccessStatus.ACTIVE, email: { not: null } },
    select: supervisorAuthorizationSelect,
  });
  return candidates
    .map((candidate) => ({
      candidate: { id: candidate.id, email: candidate.email, name: candidate.name },
      effective: resolveEffectivePermissions({
        assignments: candidate.roleAssignments.map((assignment) => ({
          scopeType: assignment.scopeType,
          countryId: assignment.countryId,
          teamId: assignment.teamId,
          role: {
            key: assignment.role.key,
            priority: assignment.role.priority,
            permissions: assignment.role.permissions.map(({ permission }) => permission.key),
          },
        })),
        overrides: candidate.permissionOverrides.map((override) => ({
          permissionKey: override.permission.key,
          effect: override.effect,
          countryId: override.countryId,
          teamId: override.teamId,
        })),
        resource,
      }),
    }))
    .filter(
      ({ effective }) =>
        effective.can("activity:read") &&
        (effective.can("activity:assign") || effective.can("team:manage")),
    )
    .map(({ candidate }) => candidate);
}

/** Active administrators whose ADMIN role applies to the work-log scope. */
export async function resolveWorkLogAdministrators(
  transaction: RecipientStore,
  resource: { countryId: string; teamId?: string | null },
): Promise<NotificationRecipient[]> {
  const candidates = await transaction.user.findMany({
    where: { accessStatus: AccessStatus.ACTIVE, email: { not: null } },
    select: supervisorAuthorizationSelect,
  });
  return candidates
    .filter((candidate) => resolveEffectivePermissions({
      assignments: candidate.roleAssignments.map((assignment) => ({
        scopeType: assignment.scopeType,
        countryId: assignment.countryId,
        teamId: assignment.teamId,
        role: {
          key: assignment.role.key,
          priority: assignment.role.priority,
          permissions: assignment.role.permissions.map(({ permission }) => permission.key),
        },
      })),
      overrides: candidate.permissionOverrides.map((override) => ({
        permissionKey: override.permission.key,
        effect: override.effect,
        countryId: override.countryId,
        teamId: override.teamId,
      })),
      resource,
    }).roles.includes("ADMIN"))
    .map((candidate) => ({ id: candidate.id, email: candidate.email, name: candidate.name }));
}

export async function resolveAccessSupervisors(
  transaction: RecipientStore,
  resource?: { countryId?: string | null; teamId?: string | null },
): Promise<NotificationRecipient[]> {
  const candidates = await transaction.user.findMany({
    where: { accessStatus: AccessStatus.ACTIVE, email: { not: null } },
    select: supervisorAuthorizationSelect,
  });
  return candidates
    .map((candidate) => ({
      candidate: { id: candidate.id, email: candidate.email, name: candidate.name },
      effective: resolveEffectivePermissions({
        assignments: candidate.roleAssignments.map((assignment) => ({
          scopeType: assignment.scopeType,
          countryId: assignment.countryId,
          teamId: assignment.teamId,
          role: {
            key: assignment.role.key,
            priority: assignment.role.priority,
            permissions: assignment.role.permissions.map(({ permission }) => permission.key),
          },
        })),
        overrides: candidate.permissionOverrides.map((override) => ({
          permissionKey: override.permission.key,
          effect: override.effect,
          countryId: override.countryId,
          teamId: override.teamId,
        })),
        resource: resource
          ? { countryId: resource.countryId ?? undefined, teamId: resource.teamId ?? undefined }
          : undefined,
      }),
    }))
    .filter(({ effective }) => effective.can("team:manage"))
    .map(({ candidate }) => candidate);
}
