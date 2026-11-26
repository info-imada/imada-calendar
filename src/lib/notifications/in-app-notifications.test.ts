import { describe, expect, it, vi } from "vitest";

import {
  buildNotificationHref,
  createInAppNotifications,
  excludeActor,
  getNotificationInbox,
} from "@/lib/notifications/in-app-notifications";

describe("in-app notifications", () => {
  it("creates one deduplicated notification per non-actor recipient", async () => {
    const createMany = vi.fn().mockResolvedValue({ count: 2 });
    const transaction = { notification: { createMany } } as never;

    const result = await createInAppNotifications(transaction, {
      actorId: "actor",
      body: "La actividad fue creada.",
      entityId: "activity-1",
      entityType: "Activity",
      eventId: "audit-1",
      kind: "ACTIVITY_CREATED",
      recipients: ["actor", "assignee", "assignee", "creator"],
      title: "Nueva actividad: Visita técnica",
    });

    expect(result).toBe(2);
    expect(createMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.arrayContaining([
        expect.objectContaining({ userId: "assignee", href: "/activities/activity-1" }),
        expect.objectContaining({ userId: "creator", href: "/activities/activity-1" }),
      ]),
      skipDuplicates: true,
    }));
  });

  it("uses source-qualified work-log links and never treats numeric IDs as CUIDs", () => {
    expect(buildNotificationHref("WorkLog", "71", "CONTROL_HORARIO")).toBe(
      "/work-logs?record=control_horario%3A71",
    );
    expect(buildNotificationHref("WorkLog", "cmabc", "CALENDAR")).toBe(
      "/work-logs?record=calendar%3Acmabc",
    );
  });

  it("allows only safe internal notification destinations", async () => {
    const createMany = vi.fn().mockResolvedValue({ count: 1 });
    const transaction = { notification: { createMany } } as never;

    await createInAppNotifications(transaction, {
      body: "Mensaje de prueba.",
      entityId: "activity-1",
      entityType: "Activity",
      eventId: "audit-safe-link",
      href: "javascript:alert(1)",
      kind: "ACTIVITY_UPDATED",
      recipients: ["recipient"],
      title: "Actividad actualizada",
    });

    expect(createMany).toHaveBeenCalledWith(expect.objectContaining({
      data: [expect.objectContaining({ href: "/activities/activity-1" })],
    }));
  });

  it("excludes the action actor by default", () => {
    expect(excludeActor(["actor", "other", "other"], "actor")).toEqual(["other"]);
  });

  it("queries only the authenticated user's inbox and unread count", async () => {
    const transaction = {
      notification: {
        count: vi.fn().mockResolvedValue(2),
        findMany: vi.fn().mockResolvedValue([]),
      },
    } as never;

    await expect(getNotificationInbox(transaction, "user-1")).resolves.toEqual({ unreadCount: 2, items: [] });
    expect((transaction as { notification: { count: ReturnType<typeof vi.fn>; findMany: ReturnType<typeof vi.fn> } }).notification.count)
      .toHaveBeenCalledWith({ where: { userId: "user-1", readAt: null } });
    expect((transaction as { notification: { count: ReturnType<typeof vi.fn>; findMany: ReturnType<typeof vi.fn> } }).notification.findMany)
      .toHaveBeenCalledWith(expect.objectContaining({ where: { userId: "user-1" } }));
  });

  it("sanitizes unsafe destinations persisted before the href guard existed", async () => {
    const transaction = {
      notification: {
        count: vi.fn().mockResolvedValue(1),
        findMany: vi.fn().mockResolvedValue([{
          id: "notification-1",
          title: "Actividad actualizada",
          body: "Mensaje de prueba.",
          href: "https://attacker.example.invalid/redirect",
          readAt: null,
          createdAt: new Date("2026-09-24T12:00:00.000Z"),
        }]),
      },
    } as never;

    await expect(getNotificationInbox(transaction, "user-1")).resolves.toMatchObject({
      unreadCount: 1,
      items: [expect.objectContaining({ href: "/calendar?view=agenda" })],
    });
  });
});
