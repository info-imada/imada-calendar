/** Read-only renderer. No database, provider or real recipient is contacted. */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { IMADA_LOGOS } from "../../src/lib/brand/imada";
import { buildAccountEmail, buildPasswordRecoveryEmail } from "../../src/lib/email/templates/account-email";
import { buildActivityEmail } from "../../src/lib/email/templates/activity-email";
import { buildWorkLogEmail } from "../../src/lib/email/templates/work-log-email";
import type { AccountNotificationPayload, ActivityNotificationPayload, WorkLogNotificationPayload } from "../../src/lib/notifications/types";

async function main() {
  const output = process.argv[2];
  if (!output?.startsWith("/tmp/")) throw new Error("Use a /tmp output directory");
  await mkdir(output, { recursive: true });
  const origin = "http://127.0.0.1:39261";
  const logos = await Promise.all(Object.values(IMADA_LOGOS).map(async ({ path, contentId }) => ({
    source: `cid:${contentId}"`,
    preview: `data:image/png;base64,${await readFile(`public${path}`, "base64")}"`,
  })));
  const emails = new Map<string, { html: string; text: string }>();
  const accountKinds: AccountNotificationPayload["kind"][] = ["USER_WELCOME", "PASSWORD_RESET", "USER_ROLE_ASSIGNED", "USER_ROLE_REVOKED", "USER_ACCESS_STATUS_CHANGED"];
  for (const kind of accountKinds) emails.set(kind, buildAccountEmail({ kind, user: { id: "synthetic", name: "Ana · Fixture de revisión", email: "ana@example.invalid" }, roleName: "Técnico", scopeLabel: "Panamá", accessStatus: "ACTIVE" }, origin, kind === "USER_WELCOME" || kind === "PASSWORD_RESET" ? { recoveryUrl: `${origin}/recover-password#${"x".repeat(43)}` } : undefined));
  const activityKinds: ActivityNotificationPayload["kind"][] = ["ACTIVITY_CREATED", "ACTIVITY_UPDATED", "ACTIVITY_REASSIGNED", "ACTIVITY_STATUS_CHANGED", "ACTIVITY_CANCELLED", "ACTIVITY_COMMENTED", "ACTIVITY_REMINDER"];
  for (const kind of activityKinds) emails.set(kind, buildActivityEmail({ kind, actorName: "Coordinación · Fixture", commentExcerpt: "Confirmar los repuestos antes de la visita.", activity: { id: "synthetic", title: "Revisión de sistema hidráulico y mantenimiento preventivo", startsAt: "2026-11-27T13:00:00Z", endsAt: "2026-11-27T15:00:00Z", allDay: false, country: "Panamá", customer: "Cliente de prueba", type: "Mantenimiento", status: "PLANNED", priority: "Media", assignedToName: "Ana · Fixture" } }, origin));
  const workKinds: WorkLogNotificationPayload["kind"][] = ["WORK_LOG_DRAFT", "WORK_LOG_COMPLETED", "WORK_LOG_ADMIN_UPDATED"];
  for (const kind of workKinds) emails.set(kind, buildWorkLogEmail({ kind, workLog: { id: "synthetic", technician: "Ana · Fixture", country: "Panamá", team: "Soporte", customer: "Cliente de prueba", location: "Taller de pruebas", reference: "QA-123", workDate: "2026-11-27", timezone: "America/Panama", startedAt: "2026-11-27T13:00:00Z", endedAt: "2026-11-27T15:00:00Z", durationMinutes: 120, status: "COMPLETED", description: "Revisión y mantenimiento.\nValidación con datos exclusivamente sintéticos.", attachments: [] } }, origin));
  emails.set("RECOVERY", buildPasswordRecoveryEmail(`${origin}/recover-password#${"x".repeat(43)}`));
  for (const [name, email] of emails) {
    const browserPreview = logos.reduce((html, logo) => html.replaceAll(logo.source, logo.preview), email.html);
    await writeFile(`${output}/${name}.html`, browserPreview);
    await writeFile(`${output}/${name}.txt`, email.text);
  }
  console.log(`Rendered ${emails.size} synthetic email variants`);
}
void main();
