import { calendarCivilDay } from "@/lib/dates/activity-time";
import { civilDateAt, effectiveTimezone, resolveCivilTime, zonedParts } from "@/lib/dates/timezone";
import type { ActivityInput } from "@/lib/validations/activity";

export type OccurrenceWindow = {
  startsAt: Date;
  endsAt: Date;
};

const MAX_OCCURRENCES = 60;

function civilDayValue(day: string) {
  return new Date(`${day}T00:00:00Z`);
}

function futureDay(day: string, frequency: NonNullable<ActivityInput["recurrence"]>["frequency"], step: number) {
  const civil = civilDayValue(day);
  if (frequency === "MONTHLY") {
    const dayOfMonth = civil.getUTCDate();
    civil.setUTCDate(1);
    civil.setUTCMonth(civil.getUTCMonth() + step);
    const lastDay = new Date(Date.UTC(civil.getUTCFullYear(), civil.getUTCMonth() + 1, 0)).getUTCDate();
    civil.setUTCDate(Math.min(dayOfMonth, lastDay));
  } else {
    civil.setUTCDate(civil.getUTCDate() + step * (frequency === "WEEKLY" ? 7 : 1));
  }
  return civil.toISOString().slice(0, 10);
}

function occurrenceAt(day: string, clock: ReturnType<typeof zonedParts>, zone: string, allDay?: boolean) {
  if (allDay) return new Date(calendarCivilDay(day, zone).getTime());
  return resolveCivilTime(day, `${clock.hour}:${clock.minute}:${clock.second}`, zone, "earlier");
}

export function buildOccurrenceWindows(
  input: Pick<ActivityInput, "startsAt" | "endsAt" | "recurrence" | "schedulingTimezone"> & { allDay?: boolean },
): OccurrenceWindow[] {
  const first = { startsAt: input.startsAt, endsAt: input.endsAt };
  const rule = input.recurrence;
  if (!rule) return [first];
  const zone = effectiveTimezone(input.schedulingTimezone ?? rule.timezone);
  const windows = [first];
  const throughDay = civilDateAt(rule.endsAt, zone);
  const firstDay = civilDateAt(first.startsAt, zone);
  const lastDay = civilDateAt(first.endsAt, zone);
  const startClock = zonedParts(first.startsAt, zone);
  const endClock = zonedParts(first.endsAt, zone);
  // UTC midnights here encode civil dates, so seasonal clock changes cannot alter the day count.
  const civilDaySpan = (civilDayValue(lastDay).getTime() - civilDayValue(firstDay).getTime()) / 86_400_000;
  for (let index = 1; windows.at(-1)!.startsAt < rule.endsAt; index++) {
    const startDay = futureDay(firstDay, rule.frequency, index * rule.interval);
    if (startDay > throughDay) break;
    const startsAt = occurrenceAt(startDay, startClock, zone, input.allDay);
    if (startsAt > rule.endsAt) break;
    if (windows.length >= MAX_OCCURRENCES) throw new Error("RECURRENCE_LIMIT");
    const endDay = futureDay(startDay, "DAILY", civilDaySpan);
    const endsAt = occurrenceAt(endDay, endClock, zone, input.allDay);
    if (endsAt <= startsAt) throw new RangeError("INVALID_CIVIL_TIME");
    windows.push({ startsAt, endsAt });
  }
  return windows;
}

export function hasInternalScheduleOverlap(windows: OccurrenceWindow[]) {
  return windows.some((window, index) => {
    const next = windows[index + 1];
    return Boolean(next && next.startsAt < window.endsAt);
  });
}
