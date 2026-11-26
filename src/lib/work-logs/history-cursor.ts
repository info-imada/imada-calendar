import { z } from "zod";

const cursorSchema = z.object({
  source: z.enum(["CALENDAR", "CONTROL_HORARIO"]),
  id: z.string().regex(/^(?:[1-9][0-9]{0,19}|c[a-z0-9]{1,40})$/),
  day: z.iso.date(),
  start: z.iso.datetime({ precision: 3 }),
}).refine((cursor) => cursor.source === "CALENDAR" ? cursor.id.startsWith("c")
  : /^[1-9]\d*$/.test(cursor.id) && (cursor.id.length < 20 || cursor.id <= "18446744073709551615"));

export type HistoryCursor = z.infer<typeof cursorSchema>;
export type HistoryBoundary = { cursor: HistoryCursor; backwards: boolean };

export function decodeHistoryCursor(value?: string) {
  if (!value || value.length > 256 || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const parsed = cursorSchema.safeParse(JSON.parse(Buffer.from(value, "base64url").toString("utf8")));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function encodeHistoryCursor(value: HistoryCursor) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

export function compareHistoryRows(left: HistoryCursor, right: HistoryCursor) {
  const dateOrder = right.day.localeCompare(left.day) || right.start.localeCompare(left.start);
  if (dateOrder) return dateOrder;
  if (left.source !== right.source) return left.source === "CALENDAR" ? -1 : 1;
  if (left.source === "CONTROL_HORARIO" && left.id.length !== right.id.length) {
    return right.id.length - left.id.length;
  }
  return right.id.localeCompare(left.id);
}
