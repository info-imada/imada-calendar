import { describe, expect, it, vi } from "vitest";

import { queueActivityNotification } from "@/lib/notifications/activity-notifications";

const activity = {
  id: "activity-1",
  title: "Visita técnica",
  startsAt: new Date("2026-09-24T12:00:00.000Z"),
  endsAt: new Date("2026-09-24T13:00:00.000Z"),
  allDay: false,
  countryId: "country-1",
  teamId: "team-1",
  country: { name: "Panamá" },
  team: { name: "Soporte" },
  customer: { name: "IMADA — Control Horario" },
  partNumber: "IMADA-123",
  partUrl: null,
  type: { name: "Visita técnica" },
  status: { name: "En progreso", code: "IN_PROGRESS" },
  priority: { name: "Media" },
  assignedTo: { id: "technician-1", email: "tech@example.com", name: "Técnico" },
  createdBy: { id: "creator-1", email: "creator@example.com", name: "Creador" },
};

function transaction() {
  return {
    activity: { findUnique: vi.fn().mockResolvedValue(activity) },
    user: {
      findUnique: vi.fn().mockResolvedValue({ name: "Administrador" }),
      findMany: vi.fn().mockResolvedValue([]),
    },
    emailNotification: { upsert: vi.fn().mockResolvedValue({ id: "outbox-1" }) },
    notification: { createMany: vi.fn().mockResolvedValue({ count: 1 }) },
  };
}

describe("activity notification delivery", () => {
  it("sends a created activity to its assignee, excludes its actor from inbox, and uses a stable dedupe key", async () => {
    const db = transaction();
    await queueActivityNotification(db as never, {
      eventId: "activity-create-1",
      kind: "ACTIVITY_CREATED",
      activityId: activity.id,
      actorId: "creator-1",
    });

    expect(db.emailNotification.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({
        toRecipients: ["tech@example.com"],
        ccRecipients: [],
        dedupeKey: "activity-create-1:ACTIVITY_CREATED",
      }),
    }));
    expect(db.notification.createMany).toHaveBeenCalledWith(expect.objectContaining({
      data: [expect.objectContaining({ userId: "technician-1", kind: "ACTIVITY_CREATED" })],
    }));
  });

  it("keeps the creator in cc for a meaningful status update but never duplicates the assignee", async () => {
    const db = transaction();
    await queueActivityNotification(db as never, {
      eventId: "activity-status-1",
      kind: "ACTIVITY_STATUS_CHANGED",
      activityId: activity.id,
      actorId: "technician-1",
    });

    expect(db.emailNotification.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({
        toRecipients: ["tech@example.com"],
        ccRecipients: ["creator@example.com"],
      }),
    }));
    expect(db.notification.createMany).toHaveBeenCalledWith(expect.objectContaining({
      data: [expect.objectContaining({ userId: "creator-1", kind: "ACTIVITY_STATUS_CHANGED" })],
    }));
  });
});
