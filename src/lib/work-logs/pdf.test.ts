// @vitest-environment node

import { PDFDict, PDFDocument, PDFName } from "pdf-lib";
import { describe, expect, it } from "vitest";

import { buildWorkLogPdf } from "@/lib/work-logs/pdf";
import type { WorkLogPresentation } from "@/features/work-logs/work-log-types";
import { toWorkLogDocumentView } from "@/lib/work-logs/shared-view-model";

const workLog = {
  id: "log-1", historyId: "calendar:log-1", source: "CALENDAR", userId: "user-1", technician: { id: "user-1", name: "Ana", email: "ana@example.com" }, activityId: null, activity: null, country: { id: "country-1", code: "PA", name: "Panamá" }, team: null, customer: { id: "customer-1", name: "IMADA", code: null, isActive: false }, customerLocation: { id: "location-1", name: "FINCA", isActive: true }, workDate: "2026-08-31", timezone: "America/Panama", startedAt: "2026-08-31T06:30:00.000Z", endedAt: "2026-08-31T07:30:00.000Z", durationMinutes: 60, status: "COMPLETED", startResetUsedAt: null, completedAt: "2026-08-31T07:30:00.000Z", cancelledAt: null, draftNotifiedAt: null, machineReference: "IMADA-123", location: null, description: "Revisión general", attachments: [], createdAt: "2026-08-31T06:30:00.000Z", updatedAt: "2026-08-31T07:30:00.000Z", capabilities: { canUpdate: false, canFinish: false, canComplete: false, canAdminUpdate: false, canCancel: false, canUnlink: false, canDelete: false },
} satisfies WorkLogPresentation;

describe("work log PDF", () => {
  it("generates an A4 PDF only for completed records", async () => {
    const bytes = await buildWorkLogPdf(workLog);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPages()[0].node.Resources()?.has(PDFName.of("XObject"))).toBe(true);
    await expect(buildWorkLogPdf({ ...workLog, status: "IN_PROGRESS" })).rejects.toThrow("PDF_REQUIRES_COMPLETED_WORK_LOG");
  });

  it("adds an actual link annotation for video evidence instead of printing a raw URL", async () => {
    const bytes = await buildWorkLogPdf(workLog, [{
      originalName: "revision.mp4",
      mimeType: "video/mp4",
      url: "https://calendar.example.com/api/email/work-logs/log-1/attachments/video-1",
    }]);
    const pdf = await PDFDocument.load(bytes);

    expect(pdf.getPages()[0].node.Annots()?.size()).toBeGreaterThan(0);
  });

  it("embeds supported image evidence without losing its aspect-ratio resource", async () => {
    const png = Uint8Array.from(Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAIAAAA2iEnWAAAAEElEQVR4nGOo2W0NRAwoFABcqQiteFx7MQAAAABJRU5ErkJggg==",
      "base64",
    ));
    const bytes = await buildWorkLogPdf(workLog, [{
      originalName: "evidence.png",
      mimeType: "image/png",
      sizeBytes: png.length,
      bytes: png,
      url: "https://calendar.example.com/api/email/work-logs/log-1/attachments/image-1",
    }]);
    const pdf = await PDFDocument.load(bytes);

    const resources = pdf.getPages()[0].node.Resources();
    expect(resources?.lookup(PDFName.of("XObject"), PDFDict).keys()).toHaveLength(2);
    expect(pdf.getPages()[0].node.Annots()?.size()).toBeGreaterThan(0);
  });

  it("paginates a long description instead of truncating it", async () => {
    const bytes = await buildWorkLogPdf({
      ...workLog,
      description: Array.from({ length: 600 }, () => "Descripción extensa de la jornada realizada.").join(" "),
    });
    const pdf = await PDFDocument.load(bytes);

    expect(pdf.getPageCount()).toBeGreaterThan(1);
  });

  it("generates the completed shared-work-log PDF from a numeric source-qualified view", async () => {
    const bytes = await buildWorkLogPdf(toWorkLogDocumentView({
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
    }));

    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
  });
});
