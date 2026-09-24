import { buildBaseEmail, type EmailContent } from "@/lib/email/templates/base-email";
import type { WorkLogNotificationPayload } from "@/lib/notifications/types";
import { escapeHtml } from "@/lib/email/escape-html";
import { buildEmailAttachmentUrl } from "@/lib/storage/email-attachment-capability";
import { IMADA_BRAND } from "@/lib/brand/imada";
import { formatDate, formatDateTime, formatDuration, formatWorkLogStatus, normalizeCustomerDisplayName } from "@/lib/presentation/formatters";

const copy = {
  WORK_LOG_DRAFT: ["Registro de tarea iniciado", "Se inició un registro de tarea."],
  WORK_LOG_COMPLETED: ["Registro de tarea completado", "La jornada fue completada correctamente."],
  WORK_LOG_ADMIN_UPDATED: ["Registro de tarea actualizado", "Un administrador actualizó un registro de trabajo."],
} as const;

export function buildWorkLogEmail(payload: WorkLogNotificationPayload, appUrl: string): EmailContent {
  const [title, intro] = copy[payload.kind];
  const workLog = payload.workLog;
  const sourceKey = workLog.source === "CONTROL_HORARIO" ? "control_horario" : "calendar";
  const workLogUrl = new URL(`/work-logs?record=${encodeURIComponent(`${sourceKey}:${workLog.id}`)}`, appUrl).toString();
  const gallery = workLog.attachments.map((attachment) => {
    const url = buildEmailAttachmentUrl(appUrl, workLog.id, attachment.id, workLog.source ?? "CALENDAR");
    const name = escapeHtml(attachment.originalName);
    const size = formatFileSize(attachment.sizeBytes);
    return attachment.mimeType.startsWith("image/")
      ? `<a href="${escapeHtml(url)}" style="display:inline-block;margin:12px 8px 0 0;color:#177b58;text-decoration:none"><img src="${escapeHtml(url)}" alt="${name}" width="140" height="100" style="display:block;width:140px;height:100px;object-fit:cover;border-radius:8px;border:1px solid #E0E0E0"><span style="display:block;max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:5px;font-size:12px">${name}${size ? ` · ${size}` : ""}</span></a>`
      : attachment.mimeType.startsWith("video/")
        ? `<a href="${escapeHtml(url)}" style="display:inline-block;margin:12px 8px 0 0;color:#177b58;font-size:13px;font-weight:600;text-decoration:none">Vídeo adjunto<br><span style="font-weight:400">${name}${size ? ` · ${size}` : ""}</span><br>Ver vídeo</a>`
        : `<a href="${escapeHtml(url)}" style="display:inline-block;margin:12px 8px 0 0;color:#177b58;font-size:13px">Archivo adjunto<br>${name}${size ? ` · ${size}` : ""}<br><strong>Abrir archivo</strong></a>`;
  }).join("");
  const base = buildBaseEmail({
    title,
    intro,
    details: [
      { label: "Técnico", value: workLog.technician },
      { label: "Cliente", value: normalizeCustomerDisplayName(workLog.customer) },
      { label: "Ubicación", value: [workLog.location, workLog.country, workLog.team].filter(Boolean).join(" · ") },
      { label: "Referencia", value: workLog.reference },
      { label: "Fecha", value: formatDate(workLog.workDate, workLog.timezone) },
      { label: "Inicio", value: formatDateTime(workLog.startedAt, workLog.timezone) },
      { label: "Fin", value: workLog.endedAt ? formatDateTime(workLog.endedAt, workLog.timezone) : null },
      { label: "Duración", value: formatDuration(workLog.durationMinutes) },
      { label: "Estado", value: formatWorkLogStatus(workLog.status) },
      { label: "Descripción", value: workLog.description },
    ],
    actionLabel: "Ver registro",
    actionUrl: workLogUrl,
    note: `Zona horaria: ${workLog.timezone}`,
    logoUrl: IMADA_BRAND.absoluteLogoUrl(appUrl),
    contentHtml: gallery ? `<h2 style="margin:24px 0 0;font-size:15px;color:#212121">Archivos</h2><div>${gallery}</div>` : undefined,
  });
  return { subject: `${title}: ${workLog.customer ?? "Trabajo"}`, ...base };
}

function formatFileSize(value?: number | null) {
  if (!value || value < 1) return null;
  if (value < 1024 * 1024) return `${Math.ceil(value / 1024)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}
