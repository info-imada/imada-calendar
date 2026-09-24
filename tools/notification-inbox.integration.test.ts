import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import { queueActivityNotification } from "@/lib/notifications/activity-notifications";
import { getNotificationInbox } from "@/lib/notifications/in-app-notifications";
import { getPrisma } from "@/lib/prisma";

const marker = "[E2E CALENDAR IMADA DEV]";
const runDevelopmentIntegration = process.env.RUN_CALENDAR_DEV_INTEGRATION === "true";
const describeDevelopment = runDevelopmentIntegration ? describe : describe.skip;

function assertDevelopmentDatabase() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl || !new URL(databaseUrl).pathname.endsWith("/sys_control_horario_calendar_dev")) {
    throw new Error("This opt-in test may only run against sys_control_horario_calendar_dev.");
  }
}

/**
 * Deliberately opt-in integration check for the Calendar-owned notification
 * flow. It never dispatches mail, touches no Laravel table, and preserves its
 * E2E rows as auditable development evidence.
 */
describeDevelopment("development notification inbox flow", () => {
  it("creates activity events, isolates the inbox, and updates read state", async () => {
    assertDevelopmentDatabase();
    const prisma = getPrisma();
    const [assignee, actor, country, customer, type, planned, inProgress, priority] = await Promise.all([
      prisma.user.findFirstOrThrow({ where: { email: "it1@combilift.es", accessStatus: "ACTIVE" }, select: { id: true } }),
      prisma.user.findFirstOrThrow({ where: { email: { not: "it1@combilift.es" }, accessStatus: "ACTIVE" }, select: { id: true } }),
      prisma.country.findFirstOrThrow({ orderBy: { name: "asc" }, select: { id: true } }),
      prisma.customer.findFirstOrThrow({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true } }),
      prisma.activityType.findFirstOrThrow({ where: { isActive: true }, orderBy: { sortOrder: "asc" }, select: { id: true } }),
      prisma.activityStatus.findUniqueOrThrow({ where: { code: "PLANNED" }, select: { id: true } }),
      prisma.activityStatus.findUniqueOrThrow({ where: { code: "IN_PROGRESS" }, select: { id: true } }),
      prisma.priority.findFirstOrThrow({ where: { isActive: true }, orderBy: { sortOrder: "asc" }, select: { id: true } }),
    ]);
    const stamp = `${Date.now()}-${randomUUID().slice(0, 8)}`;
    const startsAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const endsAt = new Date(startsAt.getTime() + 60 * 60 * 1000);

    // Each application action opens its own short transaction. Mirror that
    // boundary here: a single artificial transaction containing a complete
    // activity lifecycle can exceed Prisma's five-second interactive timeout
    // on the remote development database.
    const result = await prisma.$transaction(async (transaction) => {
      const activity = await transaction.activity.create({
        data: {
          title: `${marker} Bandeja ${stamp}`,
          description: "Validación controlada de notificaciones in-app y outbox.",
          startsAt,
          endsAt,
          countryId: country.id,
          customerId: customer.id,
          typeId: type.id,
          statusId: planned.id,
          priorityId: priority.id,
          assignedToId: assignee.id,
          createdById: actor.id,
        },
        select: { id: true },
      });
      const createdAudit = await transaction.auditLog.create({
        data: { actorId: actor.id, entityType: "Activity", entityId: activity.id, action: "E2E_DEV_ACTIVITY_CREATED" },
        select: { id: true },
      });
      await queueActivityNotification(transaction, {
        eventId: createdAudit.id,
        kind: "ACTIVITY_CREATED",
        activityId: activity.id,
        actorId: actor.id,
      });

      return { activityId: activity.id, actorId: actor.id };
    }, { timeout: 15_000 });

    await prisma.$transaction(async (transaction) => {
      await transaction.activity.update({
        where: { id: result.activityId },
        data: { description: "Validación controlada actualizada." },
      });
      const updatedAudit = await transaction.auditLog.create({
        data: { actorId: actor.id, entityType: "Activity", entityId: result.activityId, action: "E2E_DEV_ACTIVITY_UPDATED" },
        select: { id: true },
      });
      await queueActivityNotification(transaction, {
        eventId: updatedAudit.id,
        kind: "ACTIVITY_UPDATED",
        activityId: result.activityId,
        actorId: actor.id,
      });
    }, { timeout: 15_000 });

    await prisma.$transaction(async (transaction) => {
      await transaction.activity.update({ where: { id: result.activityId }, data: { statusId: inProgress.id } });
      const statusAudit = await transaction.auditLog.create({
        data: { actorId: actor.id, entityType: "Activity", entityId: result.activityId, action: "E2E_DEV_ACTIVITY_STATUS_CHANGED" },
        select: { id: true },
      });
      await queueActivityNotification(transaction, {
        eventId: statusAudit.id,
        kind: "ACTIVITY_STATUS_CHANGED",
        activityId: result.activityId,
        actorId: actor.id,
        previousStatus: "Planificada",
      });
    }, { timeout: 15_000 });

    await prisma.$transaction(async (transaction) => {
      await transaction.activityComment.create({
        data: { activityId: result.activityId, authorId: actor.id, body: `${marker} Comentario de validación.` },
      });
      const commentAudit = await transaction.auditLog.create({
        data: { actorId: actor.id, entityType: "Activity", entityId: result.activityId, action: "E2E_DEV_ACTIVITY_COMMENTED" },
        select: { id: true },
      });
      await queueActivityNotification(transaction, {
        eventId: commentAudit.id,
        kind: "ACTIVITY_COMMENTED",
        activityId: result.activityId,
        actorId: actor.id,
        commentExcerpt: `${marker} Comentario de validación.`,
      });
    }, { timeout: 15_000 });

    const inbox = await getNotificationInbox(prisma as never, assignee.id, 20);
    const entries = inbox.items.filter((item) => item.href === `/activities/${result.activityId}`);
    expect(entries).toHaveLength(4);
    expect(entries.every((item) => item.readAt === null)).toBe(true);
    expect(entries.every((item) => item.href?.startsWith("/activities/") ?? false)).toBe(true);

    const actorInbox = await getNotificationInbox(prisma as never, result.actorId, 20);
    expect(actorInbox.items.some((item) => item.href === `/activities/${result.activityId}`)).toBe(false);

    const readResult = await prisma.notification.updateMany({
      where: { id: entries[0].id, userId: assignee.id, readAt: null },
      data: { readAt: new Date() },
    });
    expect(readResult.count).toBe(1);
    const foreignReadResult = await prisma.notification.updateMany({
      where: { id: entries[1].id, userId: result.actorId, readAt: null },
      data: { readAt: new Date() },
    });
    expect(foreignReadResult.count).toBe(0);

    const allReadResult = await prisma.notification.updateMany({
      where: { id: { in: entries.map((entry) => entry.id) }, userId: assignee.id, readAt: null },
      data: { readAt: new Date() },
    });
    expect(allReadResult.count).toBe(3);

    const outbox = await prisma.emailNotification.findMany({
      where: { entityType: "Activity", entityId: result.activityId },
      select: { id: true, kind: true, dedupeKey: true },
    });
    expect(outbox).toHaveLength(4);
    expect(new Set(outbox.map((row) => row.dedupeKey)).size).toBe(4);
  }, 60_000);
});
