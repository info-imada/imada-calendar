import { describe, expect, it, vi } from "vitest";

import { queueWorkLogNotification } from "@/lib/notifications/work-log-notifications";

describe("queueWorkLogNotification", () => {
  it("uses the technician as recipient and does not duplicate the activity notification", async () => {
    const transaction = {
      workLog: {
        findUnique: vi.fn().mockResolvedValue({
          id: "work-log-1",
          userId: "technician-1",
          status: "COMPLETED",
          timezone: "America/Panama",
          workDate: new Date("2026-09-03T00:00:00.000Z"),
          startedAt: new Date("2026-09-03T12:00:00.000Z"),
          endedAt: new Date("2026-09-03T13:00:00.000Z"),
          durationMinutes: 60,
          machineReference: null,
          location: null,
          description: null,
          user: { id: "technician-1", name: "Técnico", email: "tech@example.com" },
          countryId: "country-1",
          country: { name: "Panamá" },
          team: null,
          customer: null,
          customerLocation: null,
        }),
      },
      user: { findMany: vi.fn().mockResolvedValue([]) },
      emailNotification: { upsert: vi.fn().mockResolvedValue({ id: "notification-1" }) },
    };

    await queueWorkLogNotification(transaction as never, {
      eventId: "completed:work-log-1",
      kind: "WORK_LOG_COMPLETED",
      workLogId: "work-log-1",
    });

    expect(transaction.emailNotification.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({
        toRecipients: ["tech@example.com"],
        ccRecipients: [],
      }),
    }));
  });

  it("queues a numeric shared work log without looking it up in calendar_work_logs", async () => {
    const transaction = {
      workLog: { findUnique: vi.fn() },
      user: { findMany: vi.fn().mockResolvedValue([]) },
      emailNotification: { upsert: vi.fn().mockResolvedValue({ id: "notification-shared" }) },
    };

    await queueWorkLogNotification(transaction as never, {
      eventId: "completed:71",
      kind: "WORK_LOG_COMPLETED",
      actorId: "calendar-user-1",
      sharedWorkLog: {
        source: "CONTROL_HORARIO",
        id: "71",
        technician: { id: "calendar-user-1", name: "Anyelo", email: "it1@combilift.es" },
        country: "Panamá",
        team: "Soporte",
        customer: "IMADA",
        location: "FINCA",
        reference: "[E2E CALENDAR IMADA] IMADA-71",
        workDate: "2026-09-24",
        timezone: "America/Panama",
        startedAt: "2026-09-24T12:00:00.000Z",
        endedAt: "2026-09-24T13:00:00.000Z",
        durationMinutes: 60,
        status: "COMPLETED",
        description: "[E2E CALENDAR IMADA] Jornada compartida",
        attachments: [],
        resource: { countryId: "country-1", teamId: "team-1" },
      },
    });

    expect(transaction.workLog.findUnique).not.toHaveBeenCalled();
    expect(transaction.emailNotification.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({
        entityId: "71",
        toRecipients: ["it1@combilift.es"],
        ccRecipients: [],
      }),
    }));
  });
});
