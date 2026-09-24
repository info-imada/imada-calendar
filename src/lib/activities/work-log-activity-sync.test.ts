import { describe, expect, it, vi } from "vitest";

import { synchronizeActivityFromWorkLog } from "@/lib/activities/work-log-activity-sync";

describe("synchronizeActivityFromWorkLog", () => {
  it("persists the derived activity state and queues one activity notification", async () => {
    const transaction = {
      activity: {
        findUnique: vi.fn().mockResolvedValue({
          id: "activity-1",
          statusId: "planned-id",
          status: { code: "PLANNED", name: "Planificada" },
          workLogStatusOverrideAt: null,
          startsAt: new Date("2026-09-03T12:00:00.000Z"),
        }),
        update: vi.fn().mockResolvedValue({ id: "activity-1" }),
      },
      activityStatus: {
        findUnique: vi.fn().mockResolvedValue({
          id: "in-progress-id",
          code: "IN_PROGRESS",
        }),
      },
      auditLog: { create: vi.fn().mockResolvedValue({ id: "audit-1" }) },
      activityReminder: { deleteMany: vi.fn(), createMany: vi.fn() },
    };
    const queueActivityNotification = vi.fn().mockResolvedValue(["email-1"]);

    await expect(
      synchronizeActivityFromWorkLog({
        transaction: transaction as never,
        activityId: "activity-1",
        workLogId: "work-log-1",
        actorId: "technician-1",
        workLogStatus: "IN_PROGRESS",
        queueActivityNotification,
      }),
    ).resolves.toMatchObject({
      statusChanged: true,
      notificationIds: ["email-1"],
      hasPersistentOverride: false,
    });

    expect(transaction.activity.update).toHaveBeenCalledWith({
      where: { id: "activity-1" },
      data: { statusId: "in-progress-id" },
    });
  });

  it("writes traceability but never changes the activity while the persistent gate is active", async () => {
    const transaction = {
      activity: {
        findUnique: vi.fn().mockResolvedValue({
          id: "activity-1",
          statusId: "completed-id",
          status: { code: "COMPLETED", name: "Completada" },
          workLogStatusOverrideAt: new Date("2026-09-03T12:00:00.000Z"),
          startsAt: new Date("2026-09-03T12:00:00.000Z"),
        }),
        update: vi.fn(),
      },
      activityStatus: { findUnique: vi.fn() },
      auditLog: { create: vi.fn().mockResolvedValue({ id: "audit-1" }) },
      activityReminder: { deleteMany: vi.fn(), createMany: vi.fn() },
    };

    await expect(
      synchronizeActivityFromWorkLog({
        transaction: transaction as never,
        activityId: "activity-1",
        workLogId: "work-log-1",
        actorId: "technician-1",
        workLogStatus: "COMPLETED",
        queueActivityNotification: vi.fn(),
      }),
    ).resolves.toMatchObject({
      statusChanged: false,
      hasPersistentOverride: true,
    });

    expect(transaction.activity.update).not.toHaveBeenCalled();
    expect(transaction.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: "SKIP_WORK_LOG_ACTIVITY_STATUS_SYNC" }),
    }));
  });
});
