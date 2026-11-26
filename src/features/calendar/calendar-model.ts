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
};

export function clearCalendarFilters(): CalendarFilterState {
  return {
    countryId: ALL_CALENDAR_FILTER,
    technicianId: ALL_CALENDAR_FILTER,
    search: "",
  };
}

export function countCalendarFilters(filters: CalendarFilterState): number {
  return [filters.countryId, filters.technicianId].filter(
    (value) => value !== ALL_CALENDAR_FILTER,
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
};

export type TechnicianResource = {
  id: string;
  title: string;
};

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
      end: new Date(activity.endsAt),
      id: activity.id,
      resourceId: activity.assignedTo?.id ?? UNASSIGNED_RESOURCE_ID,
      start: new Date(activity.startsAt),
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
    })),
    { id: UNASSIGNED_RESOURCE_ID, title: "Sin asignar" },
  ];
}
