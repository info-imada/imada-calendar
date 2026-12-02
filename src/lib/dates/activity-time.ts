import { TZDate } from "@date-fns/tz";
import { civilDateAt, effectiveTimezone } from "./timezone";

type Schedule = {
  startsAt: string | Date;
  endsAt: string | Date;
  allDay: boolean;
  schedulingTimezone?: string | null;
};

export function calendarCivilDay(day: string, zone: string, hour = 0) {
  const [year, month, date] = day.split("-").map(Number);
  return new TZDate(year, month - 1, date, hour, 0, 0, 0, zone);
}

export function pickerCivilDay(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function activityCivilDay(activity: Schedule, viewerZone: string) {
  return civilDateAt(activity.startsAt, activity.allDay && activity.schedulingTimezone
    ? effectiveTimezone(activity.schedulingTimezone)
    : viewerZone);
}

/** All-day dates follow their scheduling zone, while timed events are real instants. */
export function activityCalendarWindow(activity: Schedule, viewerZone: string) {
  if (activity.allDay && activity.schedulingTimezone) {
    const zone = effectiveTimezone(activity.schedulingTimezone);
    return {
      start: calendarCivilDay(civilDateAt(activity.startsAt, zone), viewerZone),
      end: calendarCivilDay(civilDateAt(activity.endsAt, zone), viewerZone),
    };
  }
  return {
    start: new TZDate(new Date(activity.startsAt).getTime(), viewerZone),
    end: new TZDate(new Date(activity.endsAt).getTime(), viewerZone),
  };
}
