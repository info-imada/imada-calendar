import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  sendEmail: vi.fn(),
  updateMany: vi.fn(),
  findUnique: vi.fn(),
  findMany: vi.fn(),
  findAttachments: vi.fn(),
  transaction: vi.fn(),
  update: vi.fn(),
}));

vi.mock("@/lib/email/config", () => ({
  getEmailConfig: () => ({ appUrl: "https://calendar.example.com" }),
}));
vi.mock("@/lib/email/resend", () => ({ sendEmail: mocks.sendEmail }));
vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({
    emailNotification: {
      updateMany: mocks.updateMany,
      findUnique: mocks.findUnique,
      findMany: mocks.findMany,
      update: mocks.update,
    },
    workLogAttachment: { findMany: mocks.findAttachments },
    $transaction: mocks.transaction,
  }),
}));

import { dispatchNotificationIds } from "@/lib/notifications/dispatcher";

const row = {
  id: "email-1",
  kind: "ACTIVITY_CREATED",
  entityType: "Activity",
  entityId: "activity-1",
  payload: {
    kind: "ACTIVITY_CREATED",
    activity: {
      id: "activity-1",
      title: "Visita",
      startsAt: "2026-08-13T12:00:00.000Z",
      endsAt: "2026-08-13T13:00:00.000Z",
      allDay: false,
      country: "Panamá",
      type: "Visita técnica",
      status: "Planificada",
      priority: "Media",
    },
  },
  dedupeKey: "audit-1:ACTIVITY_CREATED",
  toRecipients: ["tech@example.com"],
  ccRecipients: ["admin@example.com", "leader@example.com"],
  status: "PENDING",
  attemptCount: 0,
  nextAttemptAt: new Date(),
  lockedAt: null,
  sentAt: null,
  providerId: null,
  lastError: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe("email notification dispatcher", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.updateMany.mockResolvedValue({ count: 1 });
    mocks.findUnique.mockResolvedValue(row);
    mocks.update.mockResolvedValue(row);
    mocks.transaction.mockImplementation(async (callback: (transaction: unknown) => unknown) => callback({
      $queryRawUnsafe: vi.fn().mockResolvedValue([]),
      $executeRawUnsafe: vi.fn(),
    }));
  });

  it("sends one provider message with the operational recipient and supervisor cc", async () => {
    mocks.sendEmail.mockResolvedValue({ success: true, id: "resend-1" });
    await expect(dispatchNotificationIds([row.id])).resolves.toEqual({ claimed: 1, sent: 1, failed: 0, skipped: 0 });
    expect(mocks.sendEmail).toHaveBeenCalledTimes(1);
    expect(mocks.sendEmail).toHaveBeenCalledWith(expect.objectContaining({
      to: ["tech@example.com"],
      cc: ["admin@example.com", "leader@example.com"],
    }));
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: "SENT", providerId: "resend-1" }),
    }));
  });

  it("applies the E2E recipient override immediately before each provider dispatch", async () => {
    process.env.E2E_EMAIL_RECIPIENT_OVERRIDE = "it1@combilift.es";
    mocks.sendEmail.mockResolvedValue({ success: true, id: "resend-e2e" });

    await expect(dispatchNotificationIds([row.id])).resolves.toEqual({ claimed: 1, sent: 1, failed: 0, skipped: 0 });

    expect(mocks.sendEmail).toHaveBeenCalledWith(expect.objectContaining({
      to: ["it1@combilift.es"],
      cc: [],
    }));
  });

  it("does not call Resend when another worker already claimed the row", async () => {
    mocks.updateMany.mockResolvedValue({ count: 0 });
    await expect(dispatchNotificationIds([row.id])).resolves.toEqual({ claimed: 0, sent: 0, failed: 0, skipped: 0 });
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it("attaches a PDF for a numeric shared work log without querying calendar attachments", async () => {
    mocks.findUnique.mockResolvedValue({
      ...row,
      id: "email-shared-71",
      kind: "WORK_LOG_COMPLETED",
      entityId: "71",
      payload: {
        kind: "WORK_LOG_COMPLETED",
        workLog: {
          source: "CONTROL_HORARIO",
          id: "71",
          technician: "Anyelo",
          technicianEmail: "it1@combilift.es",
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
        },
      },
    });
    mocks.sendEmail.mockResolvedValue({ success: true, id: "resend-shared-71" });

    await dispatchNotificationIds(["email-shared-71"]);

    expect(mocks.findAttachments).not.toHaveBeenCalled();
    expect(mocks.sendEmail).toHaveBeenCalledWith(expect.objectContaining({
      attachments: [expect.objectContaining({
        filename: "registro-de-tarea.pdf",
        contentType: "application/pdf",
      })],
    }));
  });
});
