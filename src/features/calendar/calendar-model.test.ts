import { describe, expect, it } from "vitest";

import type { ActivityWorkspaceModel } from "@/features/activities/activity-types";
import {
  buildCalendarEvents,
  buildTechnicianResources,
  clearCalendarFilters,
  countCalendarFilters,
  matchesCalendarSearch,
  calendarEventsOnDay,
  isOutsideOperatingHours,
  parseCalendarNavigation,
  storeCalendarNavigation,
  UNASSIGNED_RESOURCE_ID,
  weeklyTimeBlocks,
} from "@/features/calendar/calendar-model";

it("packs intersecting events into one readable block and retains exact event times", () => {
  const [base] = buildCalendarEvents(model, clearCalendarFilters());
  const make = (id: string, sh: number, sm: number, eh: number, em: number) => ({
    ...base, id, start: new Date(2026, 6, 13, sh, sm), end: new Date(2026, 6, 13, eh, em), allDay: false,
  });
  const first = make("first", 6, 58, 7, 2);
  const second = make("second", 7, 1, 7, 25);
  const adjacent = make("adjacent", 7, 25, 7, 28);
  const invisible = make("night", 1, 0, 2, 5);
  const groups = weeklyTimeBlocks([second, adjacent, first, invisible], new Date(2026, 6, 13), [7, 20]);
  expect(groups).toHaveLength(2);
  expect(groups[0]).toMatchObject({ start: new Date(2026, 6, 13, 7), end: second.end, occurrences: [first, second] });
  expect(groups[1]).toMatchObject({ start: adjacent.start, end: adjacent.end, occurrences: undefined });
  expect(weeklyTimeBlocks([invisible], new Date(2026, 6, 13))).toHaveLength(1);
});

const model: ActivityWorkspaceModel = {
  currentUserId: "tech-pa",
  canCreate: true,
  countries: [
    { id: "country-pa", code: "PA", name: "Panamá", teams: [] },
    { id: "country-mx", code: "MX", name: "México", teams: [] },
  ],
  technicians: [
    { id: "tech-pa", name: "Ana Torres", email: "ana@example.com" },
    { id: "tech-mx", name: "Luis Vega", email: "luis@example.com" },
  ],
  types: [{ id: "type-1", code: "VISIT", name: "Visita", color: "#34b27b" }],
  statuses: [{ id: "status-1", code: "PLANNED", name: "Planificada", color: "#3b82f6" }],
  priorities: [{ id: "priority-1", code: "HIGH", name: "Alta", color: "#f59e0b", level: 30 }],
  activities: [
    {
      id: "activity-pa",
      title: "Mantenimiento Panamá",
      description: null,
      startsAt: "2026-07-15T13:00:00.000Z",
      endsAt: "2026-07-15T15:00:00.000Z",
      allDay: false,
      country: { id: "country-pa", code: "PA", name: "Panamá" },
      team: null,
      type: { id: "type-1", code: "VISIT", name: "Visita", color: "#34b27b" },
      status: { id: "status-1", code: "PLANNED", name: "Planificada", color: "#3b82f6" },
      priority: { id: "priority-1", code: "HIGH", name: "Alta", color: "#f59e0b", level: 30 },
      assignedTo: { id: "tech-pa", name: "Ana Torres", email: "ana@example.com" },
      createdBy: { id: "tech-pa", name: "Ana Torres", email: "ana@example.com" },
      series: null,
      comments: [],
      audit: [],
      createdAt: "2026-07-14T13:00:00.000Z",
      updatedAt: "2026-07-14T13:00:00.000Z",
      capabilities: { canComment: true, canUpdate: true },
    },
    {
      id: "activity-mx",
      title: "Visita México",
      description: null,
      startsAt: "2026-07-16T13:00:00.000Z",
      endsAt: "2026-07-16T15:00:00.000Z",
      allDay: false,
      country: { id: "country-mx", code: "MX", name: "México" },
      team: null,
      type: { id: "type-1", code: "VISIT", name: "Visita", color: "#34b27b" },
      status: { id: "status-1", code: "PLANNED", name: "Planificada", color: "#3b82f6" },
      priority: { id: "priority-1", code: "HIGH", name: "Alta", color: "#f59e0b", level: 30 },
      assignedTo: null,
      createdBy: { id: "tech-pa", name: "Ana Torres", email: "ana@example.com" },
      series: null,
      comments: [],
      audit: [],
      createdAt: "2026-07-14T13:00:00.000Z",
      updatedAt: "2026-07-14T13:00:00.000Z",
      capabilities: { canComment: true, canUpdate: true },
    },
  ],
};

describe("calendar model", () => {
  it("rejects impossible query dates and unsupported views without losing safe defaults", () => {
    const fallback = new Date(2026, 6, 15);
    const state = parseCalendarNavigation("date=2026-02-31&view=invalid", fallback, "week");
    expect(state.date).toEqual(fallback);
    expect(state.mode).toBe("week");
    expect(parseCalendarNavigation("date=not-a-date", fallback, "month").date).toEqual(fallback);
  });

  it("roundtrips date and filters while preserving unrelated deep-link keys", () => {
    const state = { date: new Date(2026, 6, 20, 12), mode: "week" as const, filters: { countryId: "country-pa", technicianId: "tech-pa", search: "cliente & equipo" } };
    const params = storeCalendarNavigation("activityId=activity-pa&legacySource=control_horario", state);
    expect(params.get("activityId")).toBe("activity-pa");
    expect(params.get("legacySource")).toBe("control_horario");
    expect(parseCalendarNavigation(params.toString(), new Date(), "agenda")).toEqual(state);
  });
  it("includes overnight work on each occupied day but excludes its midnight end", () => {
    const event = buildCalendarEvents(model, { countryId: "ALL", technicianId: "ALL" })[0];
    const overnight = { ...event, start: new Date(2026, 6, 15, 23), end: new Date(2026, 6, 17, 0) };
    expect(calendarEventsOnDay([overnight], new Date(2026, 6, 16))).toHaveLength(1);
    expect(calendarEventsOnDay([overnight], new Date(2026, 6, 17))).toHaveLength(0);
  });

  it("identifies timed work beyond 07:00–20:00 without flagging all-day activities", () => {
    const event = buildCalendarEvents(model, { countryId: "ALL", technicianId: "ALL" })[0];
    const early = { ...event, start: new Date(2026, 6, 15, 6), end: new Date(2026, 6, 15, 8) };
    expect(isOutsideOperatingHours(early)).toBe(true);
    expect(isOutsideOperatingHours({ ...early, allDay: true })).toBe(false);
    expect(isOutsideOperatingHours({ ...event, start: new Date(2026, 6, 15, 7), end: new Date(2026, 6, 15, 20) })).toBe(false);
    expect(isOutsideOperatingHours({ ...early, start: new Date(2026, 6, 15, 19), end: new Date(2026, 6, 16, 8) })).toBe(true);
  });
  it("converts persisted activities into real Date events", () => {
    const events = buildCalendarEvents(model, { countryId: "ALL", technicianId: "ALL" });

    expect(events).toHaveLength(2);
    expect(events[0].start).toBeInstanceOf(Date);
    expect(events[0].end).toBeInstanceOf(Date);
    expect(events[0].resourceId).toBe("tech-pa");
    expect(events[1].resourceId).toBe(UNASSIGNED_RESOURCE_ID);
    expect(events[0].activity.id).toBe("activity-pa");
  });

  it("applies country and technician filters without mutating the read model", () => {
    const original = structuredClone(model.activities);
    const events = buildCalendarEvents(model, { countryId: "country-mx", technicianId: UNASSIGNED_RESOURCE_ID });

    expect(events.map((event) => event.id)).toEqual(["activity-mx"]);
    expect(model.activities).toEqual(original);
  });

  it("builds named technician resources plus an unassigned lane", () => {
    expect(buildTechnicianResources(model)).toEqual([
      { id: "tech-pa", title: "Ana Torres" },
      { id: "tech-mx", title: "Luis Vega" },
      { id: UNASSIGNED_RESOURCE_ID, title: "Sin asignar" },
    ]);
  });

  it("keeps the calendar filter state serializable and clears only active filters", () => {
    expect(countCalendarFilters({
      countryId: "country-pa",
      technicianId: "ALL",
      search: "mantenimiento",
    })).toBe(2);
    expect(clearCalendarFilters()).toEqual({
      countryId: "ALL",
      technicianId: "ALL",
      search: "",
    });
  });

  it("matches activity search across title, customer and technician without mutating data", () => {
    expect(matchesCalendarSearch(model.activities[0], "panamá")).toBe(true);
    expect(matchesCalendarSearch(model.activities[0], "ana@example.com")).toBe(true);
    expect(matchesCalendarSearch(model.activities[0], "sin coincidencia")).toBe(false);
    expect(matchesCalendarSearch(model.activities[0], "")).toBe(true);
  });
});
