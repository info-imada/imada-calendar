import { beforeEach, describe, expect, it, vi } from "vitest";

import { buildWorkLogEmail } from "@/lib/email/templates/work-log-email";

describe("work log email", () => {
  beforeEach(() => vi.stubEnv("NEXTAUTH_SECRET", "test-email-capability-secret"));

  it("includes local times, state and a safe detail link", () => {
    const content = buildWorkLogEmail({
      kind: "WORK_LOG_COMPLETED",
      workLog: {
        id: "log-1", technician: "Ana", country: "Panamá", team: "Soporte", customer: "IMADA", location: "FINCA", reference: "IMADA-123", workDate: "2026-08-31", timezone: "America/Panama", startedAt: "2026-08-31T06:30:00.000Z", endedAt: "2026-08-31T07:30:00.000Z", durationMinutes: 60, status: "COMPLETED", description: "Revisión <segura>", attachments: [],
      },
    }, "https://calendar.example.com");
    expect(content.subject).toContain("Registro de tarea completado");
    expect(content.text).toContain("01:30 a. m.");
    expect(content.text).toContain("Estado: Completada");
    expect(content.text).not.toContain("COMPLETED");
    expect(content.html).toContain("/work-logs?record=calendar%3Alog-1");
    expect(content.html).toContain("Revisión &lt;segura&gt;");
    expect(content.html).toContain('src="https://calendar.example.com/imada-logo.jpg"');
    expect(content.html).toContain('alt="IMADA"');
    expect(content.html).toContain("© 2026 IMADA. Todos los derechos reservados.");
  });

  it("renders video evidence as a safe, explicit link rather than an inline image", () => {
    const content = buildWorkLogEmail({
      kind: "WORK_LOG_COMPLETED",
      workLog: {
        id: "log-1", technician: "Ana", country: "Panamá", team: null, customer: "IMADA", location: "FINCA", reference: "IMADA-123", workDate: "2026-08-31", timezone: "America/Panama", startedAt: "2026-08-31T06:30:00.000Z", endedAt: "2026-08-31T07:30:00.000Z", durationMinutes: 60, status: "COMPLETED", description: "Revisión", attachments: [{ id: "video-1", originalName: "revision.mp4", mimeType: "video/mp4" }],
      },
    }, "https://calendar.example.com");

    expect(content.html).toContain("Vídeo adjunto");
    expect(content.html).toContain("Ver vídeo");
    expect(content.html).toContain("/api/email/work-logs/log-1/attachments/video-1");
    expect(content.html).not.toContain('<img src="https://calendar.example.com/api/email/work-logs/log-1/attachments/video-1');
  });
});
