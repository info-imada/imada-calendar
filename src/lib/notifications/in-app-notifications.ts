import "server-only";

import type { Prisma } from "@prisma/client";

export type InAppNotificationKind = string;

export function excludeActor(recipientIds: readonly string[], actorId?: string | null) {
  return [...new Set(recipientIds.filter((id) => Boolean(id) && id !== actorId))];
}

export function buildNotificationHref(
  entityType: "Activity" | "WorkLog" | "User" | string,
  entityId: string,
  source?: "CALENDAR" | "CONTROL_HORARIO",
) {
  if (entityType === "Activity") return `/activities/${encodeURIComponent(entityId)}`;
  if (entityType === "WorkLog") {
    const prefix = source === "CONTROL_HORARIO" ? "control_horario" : "calendar";
    return `/work-logs?record=${encodeURIComponent(`${prefix}:${entityId}`)}`;
  }
  if (entityType === "User") return "/team";
  return "/calendar?view=agenda";
}

/**
 * Notification links are rendered as navigable UI elements. Keep their
 * destination within the small set of Calendar resources rather than
 * persisting an arbitrary protocol, external origin, or internal route.
 */
export function safeNotificationHref(value: string | undefined, fallback: string) {
  if (!value) return fallback;
  try {
    const url = new URL(value, "https://calendar.invalid");
    if (url.origin !== "https://calendar.invalid") return fallback;
    const allowed = url.pathname === "/calendar"
      || url.pathname === "/team"
      || url.pathname.startsWith("/activities/")
      || url.pathname === "/work-logs";
    return allowed ? `${url.pathname}${url.search}${url.hash}` : fallback;
  } catch {
    return fallback;
  }
}

export async function createInAppNotifications(
  transaction: Prisma.TransactionClient,
  input: {
    eventId: string;
    kind: InAppNotificationKind;
    entityType: "Activity" | "WorkLog" | "User" | string;
    entityId: string;
    title: string;
    body: string;
    recipients: readonly string[];
    actorId?: string | null;
    source?: "CALENDAR" | "CONTROL_HORARIO";
    href?: string;
  },
) {
  const recipients = excludeActor(input.recipients, input.actorId);
  if (!recipients.length) return 0;
  const fallbackHref = buildNotificationHref(input.entityType, input.entityId, input.source);
  const href = safeNotificationHref(input.href, fallbackHref);
  const result = await transaction.notification.createMany({
    data: recipients.map((userId) => ({
      userId,
      kind: input.kind,
      entityType: input.entityType,
      entityId: input.entityId,
      href,
      // One event can inform several users; each row needs a unique key.
      dedupeKey: `${input.eventId}:${input.kind}:${userId}`,
      title: input.title,
      body: input.body,
    })),
    skipDuplicates: true,
  });
  return result.count;
}

export type NotificationInboxItem = {
  id: string;
  title: string;
  body: string;
  href: string | null;
  readAt: string | null;
  createdAt: string;
};

export async function getNotificationInbox(
  transaction: Prisma.TransactionClient,
  userId: string,
  limit = 8,
  page?: number,
): Promise<{ unreadCount: number; items: NotificationInboxItem[]; page?: number; hasNextPage?: boolean }> {
  const take = Math.min(Math.max(limit, 1), 20);
  const [unreadCount, items] = await Promise.all([
    transaction.notification.count({ where: { userId, readAt: null } }),
    transaction.notification.findMany({
      where: { userId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      ...(page === undefined ? {} : { skip: (page - 1) * take }),
      take: page === undefined ? take : take + 1,
      select: { id: true, title: true, body: true, href: true, readAt: true, createdAt: true },
    }),
  ]);
  return {
    unreadCount,
    ...(page === undefined ? {} : { page, hasNextPage: items.length > take }),
    items: items.slice(0, take).map((item) => ({
      ...item,
      // A notification may predate the href guard. Sanitize again at the
      // presentation boundary so persisted historical data cannot turn the
      // inbox into an external or script navigation vector.
      href: item.href ? safeNotificationHref(item.href, "/calendar?view=agenda") : null,
      readAt: item.readAt?.toISOString() ?? null,
      createdAt: item.createdAt.toISOString(),
    })),
  };
}
