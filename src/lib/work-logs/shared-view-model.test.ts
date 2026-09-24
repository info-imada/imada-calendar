import { describe, expect, it } from "vitest";

import {
  toWorkLogDocumentView,
  toWorkLogPresentation,
} from "@/lib/work-logs/shared-view-model";

describe("shared work-log view model", () => {
  const shared = {
    source: "CONTROL_HORARIO" as const,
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
  };

  it("keeps a numeric Control Horario ID source-qualified in the document model", () => {
    expect(toWorkLogDocumentView(shared)).toMatchObject({
      source: "CONTROL_HORARIO",
      id: "71",
      technician: { email: "it1@combilift.es" },
      customer: "IMADA",
      completedAt: "2026-09-24T13:00:00.000Z",
    });
  });

  it("never serializes a numeric shared ID as a calendar history key", () => {
    expect(toWorkLogPresentation(shared).historyId).toBe("control_horario:71");
    expect(toWorkLogPresentation(shared).source).toBe("CONTROL_HORARIO");
  });
});
