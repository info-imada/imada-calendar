import { addDays, startOfDay } from "date-fns";
import { activityCalendarWindow, calendarCivilDay } from "@/lib/dates/activity-time";
import type {
  ActivityPresentation,
  ActivityWorkspaceModel,
} from "@/features/activities/activity-types";

export const ALL_CALENDAR_FILTER = "ALL";
export const UNASSIGNED_RESOURCE_ID = "UNASSIGNED";

export type CalendarFilters = {
  countryId: string;
  technicianId: string;
};

export type CalendarFilterState = CalendarFilters & {
  search: string;
  statusId?: string;
  priorityId?: string;
};

export type CalendarMode = "agenda" | "month" | "technician" | "week";
export type CalendarNavigationState = {
  date: Date;
  filters: CalendarFilterState;
  mode: CalendarMode;
};

export function parseCalendarNavigation(search: string, fallbackDate: Date, fallbackMode: CalendarMode, zone?: string): CalendarNavigationState {
  const params = new URLSearchParams(search);
  const rawDate = params.get("date") ?? "";
  let date = fallbackDate;
  if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
    const candidate = zone ? calendarCivilDay(rawDate, zone, 12) : new Date(`${rawDate}T12:00:00`);
    if (!Number.isNaN(candidate.getTime()) && calendarDateKey(candidate) === rawDate) date = candidate;
  }
  const rawMode = params.get("view");
  const mode = rawMode === "agenda" || rawMode === "month" || rawMode === "week" || rawMode === "technician" ? rawMode : fallbackMode;
  return {
    date,
    mode,
    filters: {
      countryId: params.get("countryId") || ALL_CALENDAR_FILTER,
      technicianId: params.get("technicianId") || ALL_CALENDAR_FILTER,
      search: params.get("search") ?? "",
      ...(params.has("statusId") ? { statusId: params.get("statusId") ?? undefined } : {}),
      ...(params.has("priorityId") ? { priorityId: params.get("priorityId") ?? undefined } : {}),
    },
  };
}

function calendarDateKey(date: Date): string {
  return `${String(date.getFullYear()).padStart(4, "0")}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** Updates only client presentation keys; deep-link and provenance parameters remain intact. */
export function storeCalendarNavigation(search: string, state: CalendarNavigationState): URLSearchParams {
  const params = new URLSearchParams(search);
  params.set("view", state.mode);
  params.set("date", calendarDateKey(state.date));
  params.set("countryId", state.filters.countryId);
  params.set("technicianId", state.filters.technicianId);
  if (state.filters.search) params.set("search", state.filters.search);
  else params.delete("search");
  for (const field of ["statusId", "priorityId"] as const) {
    const value = state.filters[field];
    if (value && value !== ALL_CALENDAR_FILTER) params.set(field, value);
    else params.delete(field);
  }
  return params;
}

export function clearCalendarFilters(): CalendarFilterState {
  return {
    countryId: ALL_CALENDAR_FILTER,
    technicianId: ALL_CALENDAR_FILTER,
    search: "",
  };
}

export function countCalendarFilters(filters: CalendarFilterState): number {
  return [filters.countryId, filters.technicianId, filters.statusId, filters.priorityId].filter(
    (value) => Boolean(value && value !== ALL_CALENDAR_FILTER),
  ).length + Number(Boolean(filters.search.trim()));
}

export function matchesCalendarSearch(
  activity: ActivityPresentation,
  search: string,
): boolean {
  const query = search.trim().toLocaleLowerCase("es");
  if (!query) return true;
  return [
    activity.title,
    activity.customer?.name,
    activity.assignedTo?.name,
    activity.assignedTo?.email,
  ].some((value) => value?.toLocaleLowerCase("es").includes(query));
}

export type CalendarEvent = {
  activity: ActivityPresentation;
  allDay: boolean;
  end: Date;
  id: string;
  resourceId: string;
  start: Date;
  title: string;
  occurrences?: CalendarEvent[];
};

export type TechnicianResource = {
  id: string;
  title: string;
  timezone?: string;
};

/** Calendar intervals are half-open: an event ending at midnight does not occupy the next day. */
export function calendarEventsOnDay(events: CalendarEvent[], date: Date): CalendarEvent[] {
  const start = startOfDay(date);
  const end = addDays(start, 1);
  return events
    .filter((event) => event.start < end && event.end > start)
    .sort((left, right) => left.start.getTime() - right.start.getTime());
}

export function isOutsideOperatingHours(event: CalendarEvent): boolean {
  if (event.allDay) return false;
  const start = startOfDay(event.start);
  start.setHours(7, 0, 0, 0);
  const end = startOfDay(event.start);
  end.setHours(20, 0, 0, 0);
  return event.start < start || event.end > end;
}

export function buildCalendarEvents(
  model: ActivityWorkspaceModel,
  filters: CalendarFilters,
): CalendarEvent[] {
  return model.activities
    .filter((activity) => (
      filters.countryId === ALL_CALENDAR_FILTER ||
      activity.country.id === filters.countryId
    ))
    .filter((activity) => {
      if (filters.technicianId === ALL_CALENDAR_FILTER) return true;
      if (filters.technicianId === UNASSIGNED_RESOURCE_ID) return !activity.assignedTo;
      return activity.assignedTo?.id === filters.technicianId;
    })
    .map((activity) => ({
      activity,
      allDay: activity.allDay,
      ...(model.viewerTimezone ? activityCalendarWindow(activity, model.viewerTimezone) : { start: new Date(activity.startsAt), end: new Date(activity.endsAt) }),
      id: activity.id,
      resourceId: activity.assignedTo?.id ?? UNASSIGNED_RESOURCE_ID,
      title: activity.title,
    }));
}

export function buildTechnicianResources(
  model: ActivityWorkspaceModel,
): TechnicianResource[] {
  return [
    ...model.technicians.map((technician) => ({
      id: technician.id,
      title: technician.name || technician.email || "Sin nombre",
      timezone: technician.timezone,
    })),
    { id: UNASSIGNED_RESOURCE_ID, title: "Sin asignar" },
  ];
}

/** One readable lane per day. Collisions become an inspectable interval with the
 * exact original events, rather than horizontal slices of a narrow column. */
export function weeklyTimeBlocks(events: CalendarEvent[], firstDay: Date, hours?: [number, number]): CalendarEvent[] {
  const timed = events.filter(event => !event.allDay);
  const blocks = events.filter(event => event.allDay);
  for (let index = 0; index < 7; index++) {
    const day = addDays(startOfDay(firstDay), index);
    const nextDay = addDays(day, 1);
    const from = startOfDay(day);
    const to = hours ? startOfDay(day) : nextDay;
    if (hours) {
      from.setHours(hours[0]);
      to.setHours(hours[1]);
    }
    let members: CalendarEvent[] = [];
    let start = day;
    let end = day;

    function flush() {
      if (!members.length) return;
      const first = members[0];
      blocks.push({
        ...first,
        id: `${first.id}:${index}`,
        start,
        end,
        occurrences: members.length > 1 ? members : undefined,
      });
      members = [];
    }

    for (const event of calendarEventsOnDay(timed, day)) {
      const segmentStart = event.start < from ? from : event.start;
      const segmentEnd = event.end > to ? to : event.end;
      if (segmentEnd <= segmentStart) continue;
      if (members.length && segmentStart >= end) flush();
      if (members.length === 0) {
        start = segmentStart;
        end = segmentEnd;
      } else if (segmentEnd > end) {
        end = segmentEnd;
      }
      members.push(event);
    }
    flush();
  }
  return blocks;
}
