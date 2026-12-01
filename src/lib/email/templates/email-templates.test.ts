import { describe, expect, it } from "vitest";

import { buildAccountEmail } from "@/lib/email/templates/account-email";
import { buildActivityEmail } from "@/lib/email/templates/activity-email";

describe("email templates", () => {
  it("renders a responsive escaped activity email with plain text fallback", () => {
    const content = buildActivityEmail({
      kind: "ACTIVITY_CREATED",
      activity: { id: "act-1", title: "Revisión <urgente>", startsAt: "2026-08-13T12:00:00.000Z", endsAt: "2026-08-13T13:00:00.000Z", allDay: false, country: "Panamá", type: "Visita", status: "Planificada", priority: "Media", assignedToName: "Ana" },
      actorName: "Coordinador",
    }, "https://calendar.example.com");

    expect(content.html).toContain('name="viewport"');
    expect(content.html).toContain("max-width:640px");
    expect(content.html).toContain("background-color:#7CBB3B");
    expect(content.html).toMatch(/background-color:#f5f5f5/i);
    expect(content.html).toContain("color:#424242");
    expect(content.html).toContain("color:#212121");
    expect(content.html).not.toContain("background-color:#212121");
    expect(content.html).toContain("Registro de Tarea IMADA");
    expect(content.html).toContain("min-height:44px");
    expect(content.html).toContain("Revisión &lt;urgente&gt;");
    expect(content.text).toContain("https://calendar.example.com/activities/act-1");
    expect(content.html).toContain('src="https://calendar.example.com/imada-logo.jpg"');
    expect(content.html).toContain('alt="IMADA"');
    expect(content.html).toContain("© 2026 IMADA. Todos los derechos reservados.");
    expect(content.html).not.toContain("© 2026 Combilift. Todos los derechos reservados.");
    expect(content.html).not.toContain("res.cloudinary.com");
  });

  it("renders a welcome recovery link without exposing a legacy temporary password field", () => {
    const content = buildAccountEmail({ kind: "USER_WELCOME", user: { id: "u1", email: "ana@example.com", name: "Ana" }, temporaryPassword: "Combi-temporal9!" }, "https://calendar.example.com", { recoveryUrl: `https://calendar.example.com/recover-password#${"x".repeat(43)}` });
    expect(content.text).not.toContain("Combi-temporal9!");
    expect(content.text).toContain("Elige tu contraseña");
    expect(content.text).toContain("20 minutos");
    expect(content.html).toContain("/recover-password#");
    expect(content.text).toContain("Cuenta local");
    expect(content.html).toContain('src="https://calendar.example.com/imada-logo.jpg"');
    expect(content.html).toContain('alt="IMADA"');
  });
});
