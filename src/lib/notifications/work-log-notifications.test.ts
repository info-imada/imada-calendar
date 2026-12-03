import { describe, expect, it, vi } from "vitest";

import {
  createWorkLogInAppNotification,
  queueWorkLogNotification,
} from "@/lib/notifications/work-log-notifications";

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
      notification: { createMany: vi.fn().mockResolvedValue({ count: 1 }) },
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
    expect(transaction.notification.createMany).toHaveBeenCalledWith(expect.objectContaining({
      data: [expect.objectContaining({ userId: "technician-1", kind: "WORK_LOG_COMPLETED" })],
    }));
  });

  it("queues a numeric shared work log without looking it up in calendar_work_logs", async () => {
    const transaction = {
      workLog: { findUnique: vi.fn() },
      user: { findMany: vi.fn().mockResolvedValue([]) },
      notification: { createMany: vi.fn().mockResolvedValue({ count: 1 }) },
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

  it("leaves shared completion email to PHP when it owns delivery", async () => {
    vi.stubEnv("CONTROL_HORARIO_COMPLETION_EMAIL_OWNER", "php");
    const transaction = {
      user: { findMany: vi.fn().mockResolvedValue([]) },
      notification: { createMany: vi.fn().mockResolvedValue({ count: 1 }) },
      emailNotification: { upsert: vi.fn() },
    };
    try {
      await expect(queueWorkLogNotification(transaction as never, {
        eventId: "completed:71", kind: "WORK_LOG_COMPLETED", actorId: "technician-1",
        sharedWorkLog: {
          source: "CONTROL_HORARIO", id: "71",
          technician: { id: "technician-1", name: "Técnico", email: "tech@example.com" },
          country: "Panamá", team: null, customer: "IMADA", location: null, reference: null,
          workDate: "2026-09-24", timezone: "America/Panama", startedAt: "2026-09-24T12:00:00.000Z",
          endedAt: "2026-09-24T13:00:00.000Z", durationMinutes: 60, status: "COMPLETED",
          description: null, attachments: [], resource: { countryId: "country-1", teamId: null },
        },
      })).resolves.toEqual([]);
      expect(transaction.emailNotification.upsert).not.toHaveBeenCalled();
      expect(transaction.notification.createMany).toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("adds a source-qualified started notice to the inbox without an email row", async () => {
    const transaction = {
      notification: { createMany: vi.fn().mockResolvedValue({ count: 1 }) },
    };

    await expect(createWorkLogInAppNotification(transaction as never, {
      eventId: "started:71",
      kind: "WORK_LOG_STARTED",
      workLogId: "71",
      source: "CONTROL_HORARIO",
      actorId: "technician-1",
      recipients: ["activity-owner-1", "technician-1"],
      title: "Registro de tarea iniciado",
      body: "Se inició un registro de tarea para una actividad asignada.",
    })).resolves.toBe(1);

    expect(transaction.notification.createMany).toHaveBeenCalledWith(expect.objectContaining({
      data: [expect.objectContaining({
        userId: "activity-owner-1",
        kind: "WORK_LOG_STARTED",
        href: "/work-logs?record=control_horario%3A71",
      })],
    }));
  });
});

it("omits supervisors without work-log read access when a PDF contains recorded activities", async () => {
  const workLog = {
    id: "journey", userId: "owner", user: { id: "owner", name: "Technician", email: "owner@example.invalid" },
    status: "COMPLETED", workDate: new Date(), startedAt: new Date(), countryId: "pa", country: { name: "Panamá" },
    recordedActivities: [{ title: "Internal work", updatedAt: new Date("2026-12-03T13:00:00Z"), journeyEvidence: [], status: { name: "Completada" }, priority: { name: "Media" } }],
    attachments: [],
  };
  const adminRole = { key: "ADMIN", priority: 500, permissions: [{ permission: { key: "activity:read" } }] };
  const transaction = {
    workLog: { findUnique: vi.fn().mockResolvedValue(workLog) },
    user: { findMany: vi.fn().mockResolvedValue([{
      id: "supervisor", name: "Supervisor", email: "supervisor@example.invalid",
      roleAssignments: [{ scopeType: "GLOBAL", role: adminRole }], permissionOverrides: [],
    }]) },
    userRoleAssignment: { findMany: vi.fn().mockResolvedValue([{ scopeType: "GLOBAL", role: adminRole }]) },
    userPermissionOverride: { findMany: vi.fn().mockResolvedValue([]) },
    notification: { createMany: vi.fn().mockResolvedValue({ count: 1 }) },
    emailNotification: { upsert: vi.fn().mockResolvedValue({ id: "outbox" }) },
  };
  await queueWorkLogNotification(transaction as never, {
    eventId: "completed:journey", kind: "WORK_LOG_COMPLETED", workLogId: "journey",
  });
  expect(transaction.emailNotification.upsert).toHaveBeenCalledWith(expect.objectContaining({
    create: expect.objectContaining({
      toRecipients: ["owner@example.invalid"], ccRecipients: [],
      payload: expect.objectContaining({
        workLog: expect.objectContaining({ activities: [expect.objectContaining({ title: "Internal work" })] }),
      }),
    }),
  }));
});
