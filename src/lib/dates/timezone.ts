export const defaultTimezone = "America/Panama";

export const timezoneOptions = [
  { value: "America/Panama", label: "Panamá" },
  { value: "Europe/Madrid", label: "España peninsular (Madrid)" },
  { value: "Atlantic/Canary", label: "España (Canarias)" },
  { value: "America/Bogota", label: "Colombia (Bogotá)" },
  { value: "America/Costa_Rica", label: "Costa Rica" },
  { value: "America/Guatemala", label: "Guatemala" },
  { value: "America/Lima", label: "Perú (Lima)" },
  { value: "America/Mexico_City", label: "México (Ciudad de México)" },
  { value: "America/Santo_Domingo", label: "República Dominicana" },
  { value: "America/Santiago", label: "Chile (Santiago)" },
  { value: "America/Argentina/Buenos_Aires", label: "Argentina (Buenos Aires)" },
  { value: "UTC", label: "UTC" },
] as const;

export function normalizeTimezone(value: string | null | undefined) {
  const zone = value?.trim();
  if (!zone || !/^(?:UTC|[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)+)$/.test(zone)) return null;
  try {
    const resolved = new Intl.DateTimeFormat("en", { timeZone: zone }).resolvedOptions().timeZone;
    // Preserve modern IANA names even where ICU reports older aliases.
    return timezoneOptions.find(option => option.value.toLowerCase() === zone.toLowerCase())?.value
      ?? resolved;
  } catch {
    return null;
  }
}

export function effectiveTimezone(value: string | null | undefined) {
  return normalizeTimezone(value) ?? defaultTimezone;
}

export function timezoneLabel(zone: string) {
  return timezoneOptions.find(option => option.value === zone)?.label ?? zone;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

export function zonedParts(value: Date | string | number, timeZone: string) {
  const zone = effectiveTimezone(timeZone);
  let formatter = formatters.get(zone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-GB", {
      timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    });
    formatters.set(zone, formatter);
  }
  return Object.fromEntries(formatter.formatToParts(new Date(value)).map(part => [part.type, part.value]));
}

export function civilDateAt(value: Date | string | number, zone: string) {
  const { year, month, day } = zonedParts(value, zone);
  return `${year}-${month}-${day}`;
}

/** Prisma DATE and old serialized DATE payloads carry a UTC date, never a local instant. */
export function civilDateKey(value: Date | string) {
  return typeof value === "string" ? value.slice(0, 10) : value.toISOString().slice(0, 10);
}

export function formatCivilDate(value: Date | string) {
  const [year, month, day] = civilDateKey(value).split("-");
  return `${day}/${month}/${year}`;
}

export function formatUtcOffset(value: Date | string, zone: string) {
  const offset = new Intl.DateTimeFormat("en", {
    timeZone: effectiveTimezone(zone), timeZoneName: "longOffset",
  }).formatToParts(new Date(value)).find(part => part.type === "timeZoneName")?.value ?? "GMT";
  return offset.replace("GMT", "UTC");
}

export function zonedTime(value: Date | string, zone: string) {
  const { hour, minute } = zonedParts(value, zone);
  return `${hour}:${minute}`;
}

export type CivilTimeResolution = "reject" | "earlier" | "later";

/** Find valid instants by round-tripping the offsets on both sides of an IANA transition. */
export function resolveCivilTime(day: string, time: string, zone: string, ambiguity: CivilTimeResolution = "reject") {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{2}:\d{2}(?::\d{2})?$/.test(time)) throw new RangeError("INVALID_CIVIL_TIME");
  const clock = time.length === 5 ? `${time}:00` : time;
  const wall = `${day}T${clock}`;
  const utc = Date.parse(`${wall}Z`);
  if (!Number.isFinite(utc) || new Date(utc).toISOString().slice(0, 19) !== wall) throw new RangeError("INVALID_CIVIL_TIME");

  const clockAt = (instant: number) => {
    const { year, month, day, hour, minute, second } = zonedParts(instant, zone);
    return `${year}-${month}-${day}T${hour}:${minute}:${second}`;
  };
  const offsets = new Set([-36, 0, 36].map(hours => {
    const sample = utc + hours * 3_600_000;
    return Date.parse(`${clockAt(sample)}Z`) - sample;
  }));
  const matches = [...offsets].map(offset => utc - offset)
    .filter(instant => clockAt(instant) === wall)
    .sort((left, right) => left - right);
  if (matches.length === 0) throw new RangeError("NONEXISTENT_CIVIL_TIME");
  if (matches.length > 1 && ambiguity === "reject") throw new RangeError("AMBIGUOUS_CIVIL_TIME");
  return new Date(ambiguity === "later" ? matches.at(-1)! : matches[0]);
}

export function addCivilDays(day: string, count: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return civilDateKey(date);
}
