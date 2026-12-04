import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ActivityWorkspaceModel } from "@/features/activities/activity-types";

const mocks = vi.hoisted(() => ({ isMobile: false }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => mocks.isMobile }));
vi.mock("react-big-calendar", () => ({
  Calendar: ({
    components,
    events,
    onDrillDown,
    onSelectEvent,
    onSelectSlot,
    resourceAccessor,
    resourceIdAccessor,
    resources,
    min,
    max,
    view,
  }: {
    components?: {
      event?: (props: { event: { activity: ActivityWorkspaceModel["activities"][number]; title: string } }) => React.ReactNode;
    };
    events: Array<{ id: string; title: string }>;
    onDrillDown: (date: Date) => void;
    onSelectEvent: (event: { id: string; title: string }) => void;
    onSelectSlot: (slot: {
      action: string;
      end: Date;
      slots: Date[];
      start: Date;
    }) => void;
    resourceAccessor?: string;
    resourceIdAccessor?: string;
    resources?: unknown[];
    min?: Date;
    max?: Date;
    view: string;
  }) => (
    <div
      data-resource-accessor={resourceAccessor}
      data-event-count={events.length}
      data-resource-count={resources?.length ?? 0}
      data-resource-id-accessor={resourceIdAccessor}
      data-min-hour={min?.getHours()}
      data-max-hour={max?.getHours()}
      data-testid="big-calendar"
      data-view={view}
    >
      <button
        onClick={() =>
          onSelectSlot({
            action: "select",
            end: new Date("2026-07-20T16:00:00.000Z"),
            slots: [],
            start: new Date("2026-07-20T14:00:00.000Z"),
          })
        }
        type="button"
      >
        Seleccionar intervalo
      </button>
      <button onClick={() => onSelectEvent(events[0])} type="button">
        Abrir primer evento
      </button>
      <button onClick={() => onDrillDown(new Date("2026-07-20T12:00:00.000Z"))} type="button">
        Abrir día
      </button>
      {events[0] && components?.event
        ? components.event({ event: events[0] as unknown as { activity: ActivityWorkspaceModel["activities"][number]; title: string } })
        : null}
    </div>
  ),
  luxonLocalizer: () => ({}),
}));
vi.mock("@/features/activities/activity-form-panel", () => ({
  ActivityFormPanel: ({
    activity,
    initialEndsAt,
    initialStartsAt,
    open,
  }: {
    activity?: { id: string } | null;
    initialEndsAt?: Date;
    initialStartsAt?: Date;
    open: boolean;
  }) =>
    open ? (
      <div aria-label="Formulario de actividad" role="dialog">
        <span>{activity ? `edit:${activity.id}` : "create"}</span>
        <span>{initialStartsAt?.toISOString()}</span>
        <span>{initialEndsAt?.toISOString()}</span>
      </div>
    ) : null,
}));
vi.mock("@/features/activities/activity-detail-panel", () => ({
  ActivityDetailPanel: ({ activity, open }: { activity?: { id: string } | null; open: boolean }) =>
    open ? <div aria-label="Detalle de tarea" role="dialog">detail:{activity?.id}</div> : null,
}));
vi.mock("@/features/agenda/agenda-view", () => ({
  AgendaView: ({ embedded, initialActivityId }: { embedded?: boolean; initialActivityId?: string }) => (
    <div data-embedded={embedded ? "true" : "false"} data-testid="calendar-agenda">
      Agenda integrada{initialActivityId ? `:${initialActivityId}` : ""}
    </div>
  ),
}));

import { CalendarWorkspace } from "@/features/calendar/calendar-workspace";

const catalog = {
  countries: [{ id: "country-pa", code: "PA", name: "Panamá", teams: [] }],
  technicians: [
    { id: "tech-pa", name: "Ana Torres", email: "ana@example.com" },
  ],
  types: [{ id: "type-1", code: "VISIT", name: "Visita", color: "#34b27b" }],
  statuses: [
    { id: "status-1", code: "PLANNED", name: "Planificada", color: "#3b82f6" },
  ],
  priorities: [
    {
      id: "priority-1",
      code: "HIGH",
      name: "Alta",
      color: "#f59e0b",
      level: 30,
    },
  ],
};

const model: ActivityWorkspaceModel = {
  currentUserId: "tech-pa",
  canCreate: true,
  ...catalog,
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
      type: catalog.types[0],
      status: catalog.statuses[0],
      priority: catalog.priorities[0],
      assignedTo: catalog.technicians[0],
      createdBy: catalog.technicians[0],
      series: null,
      comments: [],
      audit: [],
      createdAt: "2026-07-14T13:00:00.000Z",
      updatedAt: "2026-07-14T13:00:00.000Z",
      capabilities: { canComment: true, canUpdate: true },
    },
  ],
};

describe("CalendarWorkspace", () => {
  afterEach(() => { cleanup(); mocks.isMobile = false; window.history.replaceState(null, "", "/calendar"); });

  it("selects a compact month date and creates on that date without losing the month", async () => {
    mocks.isMobile = true;
    const user = userEvent.setup();
    render(<CalendarWorkspace initialMode="month" model={model} />);
    await user.click(screen.getByRole("button", { name: /jueves.*16 de julio de 2026/i }));
    expect(screen.queryByRole("button", { name: "Mantenimiento Panamá" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /jueves.*16.*julio/i })).toBeVisible();
    await user.click(screen.getAllByRole("button", { name: "Agendar tarea" })[0]);
    expect(screen.getByRole("dialog", { name: "Formulario de actividad" })).toHaveTextContent("2026-07-16");
    expect(screen.getByRole("tab", { name: "Mes" })).toHaveAttribute("aria-selected", "true");
  });

  it("separates unassigned work in the compact technician day agenda", () => {
    mocks.isMobile = true;
    render(<CalendarWorkspace initialMode="technician" model={{ ...model, activities: [model.activities[0], { ...model.activities[0], id: "unassigned", title: "Pendiente de asignación", assignedTo: null }] }} />);
    const unassigned = screen.getByRole("region", { name: "Sin asignar" });
    expect(within(unassigned).getByRole("button", { name: "Pendiente de asignación" })).toBeVisible();
    expect(within(unassigned).queryByRole("button", { name: "Mantenimiento Panamá" })).not.toBeInTheDocument();
  });

  it("warns about events outside operating hours and reveals them on desktop", () => {
    const start = new Date(2026, 6, 15, 5);
    const end = new Date(2026, 6, 15, 6);
    render(<CalendarWorkspace initialMode="week" model={{ ...model, activities: [{ ...model.activities[0], startsAt: start.toISOString(), endsAt: end.toISOString() }] }} />);
    expect(screen.getByRole("status")).toHaveTextContent("1 tarea fuera del horario operativo");
    fireEvent.click(screen.getByRole("button", { name: "Mostrar día completo" }));
    expect(screen.getByRole("region", { name: "Horario semanal" })).toBeVisible();
    expect(screen.getByText("00:00")).toBeVisible();
  });

  it("updates only the supported view query while retaining the activity link", () => {
    window.history.replaceState(null, "", "/calendar?activityId=activity-pa");
    render(<CalendarWorkspace model={model} />);
    fireEvent.click(screen.getByRole("tab", { name: "Mes" }));
    const query = new URLSearchParams(window.location.search);
    expect(query.get("view")).toBe("month");
    expect(query.get("activityId")).toBe("activity-pa");
  });

  it("restores date, view and filters after leaving and remounting the calendar", async () => {
    mocks.isMobile = true;
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/calendar?view=month&date=2026-07-16&countryId=country-pa&technicianId=tech-pa&search=Mantenimiento&activityId=activity-pa&legacySource=calendar");
    const first = render(<CalendarWorkspace model={model} />);
    expect(screen.getByRole("tab", { name: "Mes" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("heading", { name: /jueves.*16.*julio/i })).toBeVisible();
    expect(screen.getByRole("searchbox", { name: "Buscar tareas" })).toHaveValue("Mantenimiento");
    await user.click(screen.getByRole("button", { name: /miércoles.*15 de julio de 2026/i }));
    first.unmount();
    render(<CalendarWorkspace model={model} />);
    expect(screen.getByRole("button", { name: "Mantenimiento Panamá" })).toBeVisible();
    expect(screen.getByRole("searchbox", { name: "Buscar tareas" })).toHaveValue("Mantenimiento");
    const query = new URLSearchParams(window.location.search);
    expect(query.get("date")).toBe("2026-07-15");
    expect(query.get("countryId")).toBe("country-pa");
    expect(query.get("technicianId")).toBe("tech-pa");
    expect(query.get("activityId")).toBe("activity-pa");
    expect(query.get("legacySource")).toBe("calendar");
  });

  it("keeps search visible and secondary calendar filters progressive", async () => {
    const user = userEvent.setup();
    render(<CalendarWorkspace model={model} />);
    await user.click(screen.getByRole("tab", { name: "Mes" }));
    expect(screen.getByRole("searchbox", { name: "Buscar tareas" })).toBeVisible();
    expect(screen.getByRole("button", { name: /filtrar calendario/i })).toBeVisible();
    expect(screen.queryByRole("combobox", { name: "Filtrar calendario por país" })).not.toBeInTheDocument();
    await user.type(screen.getByRole("searchbox", { name: "Buscar tareas" }), "sin coincidencia");
    expect(screen.getByTestId("big-calendar")).toHaveAttribute("data-event-count", "0");
  });

  it("uses Agenda as the operational default and keeps calendar modes in the same workspace", () => {
    render(<CalendarWorkspace initialActivityId="activity-pa" model={model} />);

    expect(
      screen.getByRole("toolbar", { name: "Herramientas del calendario" }),
    ).not.toHaveClass("card-enterprise");
    expect(
      screen.getByRole("heading", { name: "Calendario" }),
    ).toBeVisible();
    expect(screen.getByTestId("calendar-agenda")).toHaveAttribute("data-embedded", "true");
    expect(screen.getByTestId("calendar-agenda")).toHaveTextContent("activity-pa");
    expect(screen.getAllByRole("button", { name: "Agendar tarea" })).toHaveLength(1);

    fireEvent.click(screen.getByRole("tab", { name: "Mes" }));
    expect(screen.getByTestId("big-calendar")).toHaveAttribute(
      "data-view",
      "month",
    );

    fireEvent.click(screen.getByRole("tab", { name: "Semana" }));
    expect(screen.getByRole("region", { name: "Horario semanal" })).toBeVisible();

    fireEvent.click(screen.getByRole("tab", { name: "Técnicos" }));
    expect(screen.queryByTestId("big-calendar")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Tareas por técnico")).toBeVisible();
    expect(screen.getByRole("button", { name: "Mantenimiento Panamá" })).toBeVisible();
  });

  it("opens creation from a selected slot without losing calendar context", () => {
    render(<CalendarWorkspace initialMode="month" model={model} />);

    fireEvent.click(
      screen.getByRole("button", { name: "Seleccionar intervalo" }),
    );

    const form = screen.getByRole("dialog", {
      name: "Formulario de actividad",
    });
    expect(form).toHaveTextContent("create");
    expect(form).toHaveTextContent("2026-07-20T14:00:00.000Z");
    expect(form).toHaveTextContent("2026-07-20T16:00:00.000Z");
    expect(screen.getByTestId("big-calendar")).toBeVisible();
  });

  it("opens an existing event in the shared detail before editing", () => {
    render(<CalendarWorkspace initialMode="month" model={model} />);

    fireEvent.click(
      screen.getByRole("button", { name: "Abrir primer evento" }),
    );

    expect(
      screen.getByRole("dialog", { name: "Detalle de tarea" }),
    ).toHaveTextContent("detail:activity-pa");
  });

  it("drills from a month cell into the weekly operational view", () => {
    render(<CalendarWorkspace initialMode="month" model={model} />);

    fireEvent.click(screen.getByRole("button", { name: "Abrir día" }));

    expect(screen.getByRole("region", { name: "Horario semanal" })).toBeVisible();
    expect(screen.getByRole("tab", { name: "Semana" })).toHaveAttribute("aria-selected", "true");
  });

  it("distinguishes an empty period from a search and keeps one creation action", () => {
    render(<CalendarWorkspace initialMode="month" model={{ ...model, activities: [] }} />);

    expect(screen.getByText("Sin tareas en este periodo")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Limpiar filtros" })).not.toBeInTheDocument();
    expect(screen.getByTestId("big-calendar")).toBeVisible();
    expect(screen.getByRole("button", { name: "Agendar tarea" })).toBeEnabled();

    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar tareas" }), { target: { value: "inspección" } });
    expect(screen.getByText("Sin tareas para estos filtros")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    expect(screen.getByText("Sin tareas en este periodo")).toBeVisible();
  });

  it("does not repeat a permanent status legend", () => {
    render(<CalendarWorkspace initialMode="month" model={model} />);

    expect(screen.queryByLabelText("Leyenda de estados")).not.toBeInTheDocument();
  });

  it("does not show an unavailable shared record as active in calendar events", () => {
    render(<CalendarWorkspace initialMode="month" model={{
      ...model,
      activities: [{
        ...model.activities[0],
        workLog: {
          id: "71",
          source: "CONTROL_HORARIO",
          status: null,
          sync: { gateActive: false, isOutOfSync: false },
        },
      }],
    }} />);

    expect(screen.getByLabelText("Registro disponible")).toBeVisible();
    expect(screen.queryByLabelText("Registro en curso")).not.toBeInTheDocument();
  });

  it("uses a grouped agenda instead of the calendar grid on mobile", () => {
    mocks.isMobile = true;
    render(<CalendarWorkspace initialMode="month" model={model} />);

    expect(screen.queryByTestId("big-calendar")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /miércoles.*15.*julio/i })).toBeVisible();
    expect(screen.getByRole("button", { name: "Mantenimiento Panamá" })).toBeVisible();
  });

  it("offers month, week and technician modes on mobile with day navigation", () => {
    mocks.isMobile = true;
    render(<CalendarWorkspace initialMode="month" model={model} />);

    fireEvent.click(screen.getByRole("tab", { name: "Semana" }));
    expect(screen.getByRole("button", { name: "Día siguiente" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Mantenimiento Panamá" })).toBeVisible();

    fireEvent.click(screen.getByRole("tab", { name: "Técnicos" }));
    expect(screen.getByRole("combobox", { name: "Seleccionar técnico" })).toBeVisible();
  });

  it("starts timed views in operating hours and can reveal the full day", () => {
    render(<CalendarWorkspace model={model} />);
    fireEvent.click(screen.getByRole("tab", { name: "Semana" }));

    expect(screen.getByText("07:00")).toBeVisible();
    expect(screen.getByText("19:00")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Mostrar día completo" }));
    expect(screen.getByText("00:00")).toBeVisible();
    expect(screen.getByText("23:00")).toBeVisible();
  });

  it.each([0, 1, 5, 20])("keeps %i simultaneous tasks individually available in the week", (count) => {
    const activities = Array.from({ length: count }, (_, index) => ({ ...model.activities[0], id: `overlap-${index}`, title: `Tarea ${index + 1}` }));
    render(<CalendarWorkspace initialDate="2026-07-15T13:00:00.000Z" initialMode="week" model={{ ...model, activities }} />);
    const week = screen.getByRole("region", { name: "Horario semanal" });
    expect(within(week).queryAllByRole("button", { name: /^Tarea \d+,/ })).toHaveLength(count);
    expect(screen.getByRole("region", { name: "Tareas del día seleccionado" })).toHaveTextContent(`${count} ${count === 1 ? "tarea" : "tareas"}`);
    if (count > 1) {
      const items = within(week).getAllByRole("button", { name: /^Tarea \d+,/ });
      expect(items[0]).toHaveStyle({ height: "128px" });
      expect(Number.parseFloat(items[1].style.left)).toBeGreaterThan(100);
    }
  });
});
