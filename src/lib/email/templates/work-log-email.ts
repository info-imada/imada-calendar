import { formatWorkLogDateTime } from "@/lib/work-logs/time";
import { buildBaseEmail, type EmailContent } from "@/lib/email/templates/base-email";
import type { WorkLogNotificationPayload } from "@/lib/notifications/types";
import { escapeHtml } from "@/lib/email/escape-html";
import { buildEmailAttachmentUrl } from "@/lib/storage/email-attachment-capability";
import { IMADA_BRAND } from "@/lib/brand/imada";

const copy = {
  WORK_LOG_DRAFT: ["Registro de tarea iniciado", "Se guardó un borrador de trabajo en Calendar."],
  WORK_LOG_COMPLETED: ["Registro de tarea completado", "Se completó un registro de trabajo en Calendar."],
  WORK_LOG_ADMIN_UPDATED: ["Registro de tarea actualizado", "Un administrador actualizó un registro de trabajo."],
} as const;

export function buildWorkLogEmail(payload: WorkLogNotificationPayload, appUrl: string): EmailContent {
  const [title, intro] = copy[payload.kind];
  const workLogUrl = new URL(`/work-logs?workLog=${encodeURIComponent(payload.workLog.id)}`, appUrl).toString();
  const workLog = payload.workLog;
  const gallery = workLog.attachments.map((attachment) => {
    const url = buildEmailAttachmentUrl(appUrl, workLog.id, attachment.id, workLog.source ?? "CALENDAR");
    const name = escapeHtml(attachment.originalName);
    return attachment.mimeType.startsWith("image/")
      ? `<a href="${escapeHtml(url)}" style="display:inline-block;margin:12px 8px 0 0"><img src="${escapeHtml(url)}" alt="${name}" width="140" height="100" style="display:block;width:140px;height:100px;object-fit:cover;border-radius:8px;border:1px solid #E0E0E0"></a>`
      : attachment.mimeType.startsWith("video/")
        ? `<a href="${escapeHtml(url)}" style="display:inline-block;margin:12px 8px 0 0;color:#679436;font-size:13px;font-weight:600;text-decoration:none">Abrir vídeo: ${name}</a>`
        : `<a href="${escapeHtml(url)}" style="display:inline-block;margin:12px 8px 0 0;color:#679436;font-size:13px">Abrir archivo: ${name}</a>`;
  }).join("");
  const base = buildBaseEmail({
    title,
    intro,
    details: [
      { label: "Técnico", value: workLog.technician },
      { label: "Cliente", value: workLog.customer },
      { label: "Ubicación", value: [workLog.location, workLog.country, workLog.team].filter(Boolean).join(" · ") },
      { label: "Referencia", value: workLog.reference },
      { label: "Inicio", value: formatWorkLogDateTime(workLog.startedAt, workLog.timezone) },
      { label: "Fin", value: workLog.endedAt ? formatWorkLogDateTime(workLog.endedAt, workLog.timezone) : null },
      { label: "Duración", value: workLog.durationMinutes === null ? null : `${workLog.durationMinutes} min` },
      { label: "Estado", value: workLog.status },
      { label: "Descripción", value: workLog.description },
    ],
    actionLabel: "Ver registro",
    actionUrl: workLogUrl,
    note: `Zona horaria: ${workLog.timezone}`,
    logoUrl: IMADA_BRAND.absoluteLogoUrl(appUrl),
    contentHtml: gallery ? `<h2 style="margin:24px 0 0;font-size:15px;color:#212121">Adjuntos</h2><div>${gallery}</div>` : undefined,
  });
  return { subject: `${title}: ${workLog.customer ?? "Trabajo"}`, ...base };
}
