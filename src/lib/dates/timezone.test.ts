import { describe, expect, it } from "vitest";
import { activityCalendarWindow, activityCivilDay, calendarCivilDay } from "./activity-time";
import { civilDateAt, formatCivilDate, formatUtcOffset, normalizeTimezone, resolveCivilTime, zonedTime } from "./timezone";
import { buildOccurrenceWindows } from "@/lib/activities/schedule";
import { workLogTemporalDisplay } from "@/lib/work-logs/time";

describe("civil dates and UTC instants", () => {
  it("uses the work zone to choose the date and preserves SQL DATE when displaying it", () => {
    const instant = "2026-12-02T02:30:00Z";
    expect(civilDateAt(instant, "America/Panama")).toBe("2026-12-01");
    expect(civilDateAt(instant, "Europe/Madrid")).toBe("2026-12-02");
    expect(formatCivilDate(new Date("2026-12-02T00:00:00Z"))).toBe("02/12/2026");
    expect(formatCivilDate("2026-12-02")).toBe("02/12/2026");
  });

  it("validates IANA zones and does not accept numeric offsets as preferences", () => {
    expect(normalizeTimezone(" europe/madrid ")).toBe("Europe/Madrid");
    expect(normalizeTimezone("America/Lima")).toBe("America/Lima");
    expect(normalizeTimezone("UTC")).toBe("UTC");
    expect(normalizeTimezone("UTC-5")).toBeNull();
    expect(normalizeTimezone("Mars/Olympus")).toBeNull();
    expect(normalizeTimezone(undefined)).toBeNull();
  });

  it("rejects the spring gap and resolves both instants in the autumn fold explicitly", () => {
    expect(() => resolveCivilTime("2026-03-29", "02:30", "Europe/Madrid")).toThrow("NONEXISTENT_CIVIL_TIME");
    expect(() => resolveCivilTime("2026-10-25", "02:30", "Europe/Madrid")).toThrow("AMBIGUOUS_CIVIL_TIME");
    expect(resolveCivilTime("2026-10-25", "02:30", "Europe/Madrid", "earlier").toISOString()).toBe("2026-10-25T00:30:00.000Z");
    expect(resolveCivilTime("2026-10-25", "02:30", "Europe/Madrid", "later").toISOString()).toBe("2026-10-25T01:30:00.000Z");
    expect(formatUtcOffset("2026-01-02T08:00:00Z", "Europe/Madrid")).toBe("UTC+01:00");
    expect(formatUtcOffset("2026-07-02T07:00:00Z", "Europe/Madrid")).toBe("UTC+02:00");
  });

  it.each([
    ["2026-03-29", "2026-03-29T00:30:00Z", "2026-03-29T01:30:00Z", "UTC+01:00", "UTC+02:00"],
    ["2026-10-25", "2026-10-25T00:30:00Z", "2026-10-25T01:30:00Z", "UTC+02:00", "UTC+01:00"],
  ])("keeps elapsed duration and endpoint offsets during the transition on %s", (workDate, startedAt, endedAt, startOffset, endOffset) => {
    const durationMinutes = (Date.parse(endedAt) - Date.parse(startedAt)) / 60_000;
    const display = workLogTemporalDisplay({ workDate, startedAt, endedAt, timezone: "Europe/Madrid", durationMinutes });
    expect(display.duration).toBe("1 h");
    expect(display.start).toContain(startOffset);
    expect(display.end).toContain(endOffset);
  });

  it.each([
    ["2026-03-28T08:00:00Z", "2026-03-29T07:00:00.000Z"],
    ["2026-10-24T07:00:00Z", "2026-10-25T08:00:00.000Z"],
  ])("keeps a Madrid daily activity at 09:00 across both transitions", (first, next) => {
    const startsAt = new Date(first);
    const windows = buildOccurrenceWindows({
      startsAt, endsAt: new Date(startsAt.getTime() + 3_600_000), schedulingTimezone: "Europe/Madrid",
      recurrence: { frequency: "DAILY", interval: 1, endsAt: new Date(next) },
    });
    expect(windows.map(window => zonedTime(window.startsAt, "Europe/Madrid"))).toEqual(["09:00", "09:00"]);
    expect(windows[1].startsAt.toISOString()).toBe(next);
  });

  it("keeps the civil date of a Madrid all-day activity in a Panama view", () => {
    const zone = "Europe/Madrid";
    const activity = {
      allDay: true, schedulingTimezone: zone,
      startsAt: calendarCivilDay("2026-03-29", zone), endsAt: calendarCivilDay("2026-03-30", zone),
    };
    const window = activityCalendarWindow(activity, "America/Panama");
    expect(activityCivilDay(activity, "America/Panama")).toBe("2026-03-29");
    expect(window.start.toISOString()).toBe("2026-03-29T00:00:00.000-05:00");
    expect(window.end.toISOString()).toBe("2026-03-30T00:00:00.000-05:00");
    expect((activity.endsAt.getTime() - activity.startsAt.getTime()) / 3_600_000).toBe(23);
  });
  it("keeps the civil day when a Chilean all-day recurrence crosses a midnight gap", () => {
    const zone = "America/Santiago";
    const windows = buildOccurrenceWindows({
      startsAt: calendarCivilDay("2026-09-05", zone),
      endsAt: calendarCivilDay("2026-09-06", zone),
      allDay: true, schedulingTimezone: zone,
      recurrence: {
        frequency: "DAILY", interval: 1, endsAt: new Date("2026-09-06T12:00:00Z"),
      },
    });
    expect(windows).toHaveLength(2);
    expect(civilDateAt(windows[1].startsAt, zone)).toBe("2026-09-06");
    expect(zonedTime(windows[1].startsAt, zone)).toBe("01:00");
    expect(civilDateAt(windows[1].endsAt, zone)).toBe("2026-09-07");
    expect(zonedTime(windows[1].endsAt, zone)).toBe("00:00");
  });

  it("preserves the civil span of a monthly event when the start is clamped", () => {
    const zone = "Europe/Madrid";
    const windows = buildOccurrenceWindows({
      startsAt: calendarCivilDay("2026-01-30", zone),
      endsAt: calendarCivilDay("2026-01-31", zone),
      allDay: true,
      schedulingTimezone: zone,
      recurrence: { frequency: "MONTHLY", interval: 1, endsAt: new Date("2026-02-28T12:00:00Z") },
    });
    expect(windows).toHaveLength(2);
    expect(civilDateAt(windows[1].startsAt, zone)).toBe("2026-02-28");
    expect(civilDateAt(windows[1].endsAt, zone)).toBe("2026-03-01");
  });

  it("restores the original day after leap February in a monthly all-day series", () => {
    const zone = "Europe/Madrid";
    const windows = buildOccurrenceWindows({
      startsAt: calendarCivilDay("2028-01-31", zone), endsAt: calendarCivilDay("2028-02-01", zone),
      schedulingTimezone: zone, allDay: true,
      recurrence: { frequency: "MONTHLY", interval: 1, endsAt: new Date("2028-03-31T12:00:00Z") },
    });
    expect(windows.map(({ startsAt, endsAt }) => [civilDateAt(startsAt, zone), civilDateAt(endsAt, zone)])).toEqual([
      ["2028-01-31", "2028-02-01"], ["2028-02-29", "2028-03-01"], ["2028-03-31", "2028-04-01"],
    ]);
  });

  it("keeps a two-week Madrid recurrence at local time across the DST change", () => {
    const zone = "Europe/Madrid";
    const windows = buildOccurrenceWindows({
      startsAt: new Date("2026-03-20T08:00:00Z"), endsAt: new Date("2026-03-20T09:00:00Z"),
      schedulingTimezone: zone,
      recurrence: { frequency: "WEEKLY", interval: 2, endsAt: new Date("2026-04-17T23:00:00Z") },
    });
    expect(windows.map(({ startsAt }) => startsAt.toISOString())).toEqual([
      "2026-03-20T08:00:00.000Z", "2026-04-03T07:00:00.000Z", "2026-04-17T07:00:00.000Z",
    ]);
    expect(windows.every(({ startsAt, endsAt }) => endsAt.getTime() - startsAt.getTime() === 60 * 60 * 1000)).toBe(true);
  });

});
