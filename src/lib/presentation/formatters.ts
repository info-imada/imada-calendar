import { effectiveTimezone } from "@/lib/dates/timezone";

const permissionLabels: Record<string, { label: string; category: string }> = {
  "activity:read": { label: "Consultar tareas", category: "Calendario" },
  "activity:create": { label: "Agendar tareas", category: "Calendario" },
  "activity:update": { label: "Editar tareas", category: "Calendario" },
  "activity:assign": { label: "Asignar tareas", category: "Calendario" },
  "activity:comment": { label: "Comentar tareas", category: "Calendario" },
  "catalog:manage": { label: "Gestionar clientes y catálogo", category: "Clientes" },
  "team:manage": { label: "Gestionar usuarios", category: "Usuarios" },
};

export function presentPermission<T extends { key: string; label: string; category: string }>(permission: T) {
  return { ...permission, ...permissionLabels[permission.key] };
}

const activityStatusLabels: Record<string, string> = {
  PLANNED: "Planificada",
  IN_PROGRESS: "En progreso",
  COMPLETED: "Completada",
  CANCELLED: "Cancelada",
  BLOCKED: "Bloqueada",
};

const workLogStatusLabels: Record<string, string> = {
  IN_PROGRESS: "En progreso",
  COMPLETION_PENDING: "Pendiente de completar",
  COMPLETED: "Completada",
  CANCELLED: "Cancelada",
};

export type WorkLogIndicatorTone = "danger" | "neutral" | "success" | "warning";

export type WorkLogIndicatorPresentation = {
  label: string;
  tone: WorkLogIndicatorTone;
};

function normalizedCode(value: string | null | undefined) {
  return value?.trim().toUpperCase() ?? "";
}

function validDate(value: Date | string) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new RangeError("La fecha no es válida.");
  return date;
}

export function formatActivityStatus(value: string | null | undefined) {
  const code = normalizedCode(value);
  return activityStatusLabels[code] ?? (value?.trim() || "Sin estado");
}

export function formatWorkLogStatus(value: string | null | undefined) {
  const code = normalizedCode(value);
  return workLogStatusLabels[code] ?? (value?.trim() || "Sin estado");
}

export function formatWorkLogIndicator(
  value: string | null | undefined,
  isOutOfSync = false,
): WorkLogIndicatorPresentation {
  if (isOutOfSync) return { label: "Registro desincronizado", tone: "danger" };

  switch (normalizedCode(value)) {
    case "COMPLETED":
      return { label: "Registro completado", tone: "success" };
    case "CANCELLED":
      return { label: "Registro cancelado", tone: "danger" };
    case "COMPLETION_PENDING":
    case "IN_PROGRESS":
      return { label: "Registro en curso", tone: "warning" };
    default:
      return { label: "Registro disponible", tone: "neutral" };
  }
}

export function formatDate(value: Date | string, timezone = "America/Panama") {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split("-");
    return `${day}/${month}/${year}`;
  }
  const parts = new Intl.DateTimeFormat("en-US", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: effectiveTimezone(timezone),
  }).formatToParts(validDate(value));
  const byType = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${byType.day}/${byType.month}/${byType.year}`;
}

export function formatDateTime(value: Date | string, timezone = "America/Panama") {
  const parts = new Intl.DateTimeFormat("en-US", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: effectiveTimezone(timezone),
  }).formatToParts(validDate(value));
  const byType = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const dayPeriod = byType.dayPeriod?.trim().toLowerCase();
  const period = dayPeriod === "am" || dayPeriod === "a. m." || dayPeriod === "a. m."
    ? "a. m."
    : "p. m.";
  return `${byType.day}/${byType.month}/${byType.year} · ${byType.hour}:${byType.minute} ${period}`;
}

export function formatDuration(minutes: number | null | undefined) {
  if (minutes === null || minutes === undefined || minutes < 0) return "—";
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  if (!hours) return `${remainingMinutes} min`;
  if (!remainingMinutes) return `${hours} h`;
  return `${hours} h ${remainingMinutes} min`;
}

export function normalizeCustomerDisplayName(value: string | null | undefined) {
  if (!value) return value ?? null;
  return value.replace(/\s+—\s+Control Horario\s*$/iu, "").trim() || value;
}

/** Remove transition branding from user-facing copy without changing persisted data. */
export function normalizePresentationText(value: string | null | undefined) {
  if (!value) return value ?? null;
  return value
    .replace(/IMADA\s*—\s*Control Horario/giu, "IMADA")
    .replace(/\bControl Horario\b/giu, "IMADA");
}

export function normalizeActivityTitle(value: string | null | undefined) {
  return normalizePresentationText(value);
}
