import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { ActivityWorkspaceModel } from "@/features/activities/activity-types";

const mocks = vi.hoisted(() => ({
  changeActivityStatus: vi.fn(),
  refresh: vi.fn(),
  mobile: false,
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => mocks.mobile }));
vi.mock("@/app/actions/activities", () => ({
  changeActivityStatus: mocks.changeActivityStatus,
  createActivity: vi.fn(),
  updateActivity: vi.fn(),
  cancelActivity: vi.fn(),
  addActivityComment: vi.fn(),
}));
vi.mock("@/features/activities/activity-form-panel", () => ({
  ActivityFormPanel: ({ open }: { open: boolean }) => open ? <div role="dialog">Nueva actividad</div> : null,
}));
vi.mock("@/features/activities/activity-detail-panel", () => ({
  ActivityDetailPanel: ({ open }: { open: boolean }) => open ? <div role="dialog">Detalle de actividad</div> : null,
}));

import { AGENDA_VIEW_STORAGE_KEY } from "@/features/agenda/agenda-state";
import { AgendaView } from "@/features/agenda/agenda-view";

const catalog = {
  countries: [{ id: "country-pa", code: "PA", name: "Panamá", teams: [] }],
  technicians: [{ id: "tech-1", name: "Ana Torres", email: "ana@example.com" }],
  types: [{ id: "type-1", code: "VISIT", name: "Visita técnica", color: "#34b27b" }],
  statuses: [
    { id: "status-planned", code: "PLANNED", name: "Planificada", color: "#3b82f6" },
    { id: "status-progress", code: "IN_PROGRESS", name: "En progreso", color: "#f59e0b" },
    { id: "status-completed", code: "COMPLETED", name: "Completada", color: "#34b27b" },
    { id: "status-blocked", code: "BLOCKED", name: "Bloqueada", color: "#ef4444" },
    { id: "status-cancelled", code: "CANCELLED", name: "Cancelada", color: "#64748b" },
  ],
  priorities: [{ id: "priority-1", code: "HIGH", name: "Alta", color: "#f59e0b", level: 30 }],
};

const model: ActivityWorkspaceModel = {
  currentUserId: "tech-1",
  canCreate: true,
  ...catalog,
  activities: [{
    id: "activity-1",
    title: "Mantenimiento Panamá",
    description: "Revisión preventiva",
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
  }],
};

describe("AgendaView", () => {
  beforeAll(() => {
    vi.stubGlobal("ResizeObserver", class { disconnect() {} observe() {} unobserve() {} });
    Object.defineProperty(Element.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
    Object.defineProperty(Element.prototype, "getAnimations", { configurable: true, value: vi.fn(() => []) });
  });

  beforeEach(() => {
    localStorage.clear();
    mocks.mobile = false;
    mocks.changeActivityStatus.mockReset();
    mocks.refresh.mockReset();
  });
  afterEach(cleanup);
  afterAll(() => vi.unstubAllGlobals());

  it("keeps results ahead of secondary controls and lets the embedded filter reveal them", async () => {
    mocks.mobile = true;
    const user = userEvent.setup();
    render(<AgendaView embedded model={model} />);
    expect(screen.getByRole("heading", { name: "miércoles, 15 de julio" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /Mis actividades/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Filtros" }));
    const options = screen.getByRole("dialog", { name: "Opciones de Agenda" });
    expect(within(options).queryByText("Vista de resultados")).not.toBeInTheDocument();
    expect(within(options).getByRole("button", { name: /Mis actividades/ })).toBeVisible();
    await user.click(within(options).getByRole("button", { name: "Ver resultados" }));
    await user.click(screen.getByRole("tab", { name: "Por estado" }));
    expect(screen.getByRole("combobox", { name: "Estado a mostrar" })).toBeVisible();
  });

  it("uses the chronological list by default and persists the status view", async () => {
    const user = userEvent.setup();
    render(<AgendaView model={model} />);

    expect(screen.getByRole("tab", { name: "Lista" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("heading", { name: "miércoles, 15 de julio" })).toBeVisible();
    await user.click(screen.getByRole("tab", { name: "Por estado" }));
    expect(localStorage.getItem(AGENDA_VIEW_STORAGE_KEY)).toBe("kanban");
  });

  it("restores and persists the preferred list or status view", async () => {
    localStorage.setItem(AGENDA_VIEW_STORAGE_KEY, "kanban");
    const user = userEvent.setup();
    render(<AgendaView model={model} />);

    await waitFor(() => expect(screen.getByRole("tab", { name: "Por estado" })).toHaveAttribute("aria-selected", "true"));
    await user.click(screen.getByRole("tab", { name: "Lista" }));

    expect(localStorage.getItem(AGENDA_VIEW_STORAGE_KEY)).toBe("list");
    expect(within(screen.getByRole("tabpanel", { name: "Lista" })).getByText("Ana Torres")).toBeVisible();
  });

  it("opens mobile status view on a populated state instead of an empty first column", async () => {
    mocks.mobile = true;
    localStorage.setItem(AGENDA_VIEW_STORAGE_KEY, "kanban");
    render(<AgendaView model={{ ...model, activities: [{ ...model.activities[0], status: catalog.statuses[2] }] }} />);
    expect(screen.getByRole("combobox", { name: "Estado a mostrar" })).toHaveTextContent("Completada");
    expect(screen.getByText("Mantenimiento Panamá")).toBeVisible();
  });

  it("optimistically moves a card and rolls back when persistence fails", async () => {
    let resolveStatus!: (value: { success: false; errorCode: string }) => void;
    mocks.changeActivityStatus.mockReturnValue(new Promise((resolve) => { resolveStatus = resolve; }));
    const user = userEvent.setup();
    render(<AgendaView model={model} />);
    await user.click(screen.getByRole("tab", { name: "Por estado" }));

    await user.click(within(screen.getByTestId("status-column-PLANNED")).getByRole("button", { name: "Acciones de Mantenimiento Panamá" }));
    await user.click(await screen.findByRole("menuitem", { name: "Mover a En progreso" }));
    expect(within(screen.getByTestId("status-column-IN_PROGRESS")).getByText("Mantenimiento Panamá")).toBeVisible();

    resolveStatus({ success: false, errorCode: "FORBIDDEN" });
    await waitFor(() => expect(within(screen.getByTestId("status-column-PLANNED")).getByText("Mantenimiento Panamá")).toBeVisible());
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("reconciles the refreshed model while hidden and retains local search when shown again", async () => {
    const user = userEvent.setup();
    const view = render(<div hidden={false}><AgendaView embedded model={model} /></div>);
    await user.type(screen.getByRole("textbox", { name: "Buscar agenda" }), "Mantenimiento");
    const refreshed = { ...model, activities: [{ ...model.activities[0], title: "Mantenimiento editado", updatedAt: "2026-07-16T13:00:00.000Z" }, { ...model.activities[0], id: "new-activity", title: "Mantenimiento nuevo" }] };
    view.rerender(<div hidden><AgendaView embedded model={refreshed} /></div>);
    view.rerender(<div hidden={false}><AgendaView embedded model={refreshed} /></div>);
    expect(screen.getByRole("textbox", { name: "Buscar agenda" })).toHaveValue("Mantenimiento");
    expect(screen.getByText("Mantenimiento editado")).toBeVisible();
    expect(screen.getByText("Mantenimiento nuevo")).toBeVisible();
    expect(screen.queryByText("Mantenimiento Panamá")).not.toBeInTheDocument();
    view.rerender(<div hidden={false}><AgendaView embedded model={{ ...refreshed, activities: [] }} /></div>);
    expect(screen.queryByText("Mantenimiento editado")).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Buscar agenda" })).toHaveValue("Mantenimiento");
  });

  it("retains an optimistic move across a model refresh and rolls back to the latest server state", async () => {
    let resolveStatus!: (value: { success: false; errorCode: string }) => void;
    mocks.changeActivityStatus.mockReturnValue(new Promise((resolve) => { resolveStatus = resolve; }));
    const user = userEvent.setup();
    const view = render(<AgendaView model={model} />);
    await user.click(screen.getByRole("tab", { name: "Por estado" }));
    await user.click(within(screen.getByTestId("status-column-PLANNED")).getByRole("button", { name: "Acciones de Mantenimiento Panamá" }));
    await user.click(await screen.findByRole("menuitem", { name: "Mover a En progreso" }));
    view.rerender(<AgendaView model={{ ...model, activities: [{ ...model.activities[0], title: "Mantenimiento actualizado", status: catalog.statuses[3] }] }} />);
    expect(within(screen.getByTestId("status-column-IN_PROGRESS")).getByText("Mantenimiento actualizado")).toBeVisible();
    resolveStatus({ success: false, errorCode: "FORBIDDEN" });
    await waitFor(() => expect(within(screen.getByTestId("status-column-BLOCKED")).getByText("Mantenimiento actualizado")).toBeVisible());
  });

  it("shows a functional empty state with creation still available", () => {
    render(<AgendaView model={{ ...model, activities: [] }} />);

    expect(screen.getByText("Aún no hay actividades")).toBeVisible();
    expect(screen.getAllByRole("button", { name: "Nueva actividad" })[0]).toBeEnabled();
  });

  it("keeps one page creation action and makes an empty search easy to reset", async () => {
    const user = userEvent.setup();
    render(<AgendaView model={model} />);
    expect(screen.getAllByRole("button", { name: "Nueva actividad" })).toHaveLength(1);
    await user.type(screen.getByRole("textbox", { name: "Buscar agenda" }), "sin coincidencia");
    await user.click(screen.getByRole("button", { name: "Borrar búsqueda" }));
    expect(screen.getByRole("textbox", { name: "Buscar agenda" })).toHaveValue("");
    expect(screen.getByText("Mantenimiento Panamá")).toBeVisible();
  });

  it("groups the agenda by the same operational day used in its schedule", () => {
    render(<AgendaView model={{ ...model, activities: [{ ...model.activities[0], startsAt: "2026-07-16T02:00:00.000Z", endsAt: "2026-07-16T03:00:00.000Z" }] }} />);
    expect(screen.getByRole("heading", { name: "miércoles, 15 de julio" })).toBeVisible();
    expect(screen.getByText("21:00")).toBeVisible();
    expect(screen.getByText("22:00")).toBeVisible();
  });

  it("labels an all-day activity without implying a timed appointment", () => {
    render(<AgendaView model={{ ...model, activities: [{ ...model.activities[0], allDay: true }] }} />);
    expect(screen.getByText("Todo el día")).toBeVisible();
  });

  it("keeps secondary filters progressive on desktop while leaving search visible", async () => {
    const user = userEvent.setup();
    render(<AgendaView model={model} />);

    const toolbar = screen.getByRole("toolbar", {
      name: "Herramientas de agenda",
    });
    expect(toolbar).not.toHaveClass("card-enterprise");
    expect(screen.getByRole("textbox", { name: "Buscar agenda" }).parentElement).toHaveClass(
      "agenda-filter-search",
    );
    expect(screen.queryByRole("combobox", { name: "Todos los técnicos" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /filtros/i }));
    expect(screen.getByRole("dialog", { name: "Filtros de Agenda" })).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Todos los técnicos" })).toBeVisible();
  });

  it("replaces summary metrics with actionable quick filters", async () => {
    const user = userEvent.setup();
    render(<AgendaView model={model} />);

    expect(screen.getByRole("button", { name: /Mis actividades 1/ })).toBeVisible();
    expect(screen.getByRole("button", { name: /Pendientes 1/ })).toBeVisible();
    expect(screen.queryByLabelText("Resumen operativo")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Mis actividades 1/ }));
    expect(screen.getByRole("button", { name: /Mis actividades 1/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("uses a stable drag-and-drop accessibility id during hydration", async () => {
    localStorage.setItem(AGENDA_VIEW_STORAGE_KEY, "kanban");
    const user = userEvent.setup();
    render(<AgendaView model={model} />);
    await user.click(screen.getByRole("tab", { name: "Por estado" }));

    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /Arrastrar Mantenimiento/ }),
      ).toHaveAttribute("aria-describedby", "agenda-kanban"),
    );
  });

  it("keeps search visible on mobile and lets the user choose a status in kanban", async () => {
    mocks.mobile = true;
    const user = userEvent.setup();
    render(<AgendaView model={model} />);

    expect(screen.getByRole("textbox", { name: "Buscar agenda" })).toBeVisible();
    await user.click(screen.getByRole("tab", { name: "Por estado" }));
    expect(screen.getByRole("combobox", { name: "Estado a mostrar" })).toBeVisible();
    expect(within(screen.getByRole("region", { name: "Actividades Planificada" })).getByText("Mantenimiento Panamá")).toBeVisible();
    await user.click(screen.getByRole("combobox", { name: "Estado a mostrar" }));
    await user.click(await screen.findByRole("option", { name: "En progreso" }));
    expect(within(screen.getByRole("region", { name: "Actividades En progreso" })).queryByText("Mantenimiento Panamá")).not.toBeInTheDocument();
  });

  it("does not offer movement or creation without effective capabilities", async () => {
    const user = userEvent.setup();
    render(<AgendaView model={{ ...model, canCreate: false, activities: [{ ...model.activities[0], capabilities: { canUpdate: false, canComment: false } }] }} />);
    expect(screen.queryByRole("button", { name: "Nueva actividad" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Por estado" }));
    expect(screen.queryByRole("button", { name: /Arrastrar/ })).not.toBeInTheDocument();
    await user.click(within(screen.getByTestId("status-column-PLANNED")).getByRole("button", { name: "Acciones de Mantenimiento Panamá" }));
    expect(screen.queryByRole("menuitem", { name: /Mover a/ })).not.toBeInTheDocument();
  });

  it("shows the normalized customer name while retaining the full activity title", () => {
    const longTitle = "Mantenimiento preventivo de equipos y verificación completa de la instalación en Panamá";
    render(<AgendaView model={{ ...model, activities: [{ ...model.activities[0], title: longTitle, customer: { id: "imada", name: "IMADA — Control Horario", isActive: true } }] }} />);
    const activityButton = screen.getByText(longTitle).closest("button")!;
    expect(activityButton).toHaveClass("h-auto");
    expect(activityButton).toHaveTextContent("IMADA");
    expect(activityButton).not.toHaveTextContent("IMADA — Control Horario");
  });

  it("keeps all quick filters in one internal scroll row and places the result count beside the views", () => {
    mocks.mobile = true;
    render(<AgendaView model={model} />);
    expect(screen.getByLabelText("Filtros rápidos")).toHaveClass("flex-nowrap", "overflow-x-auto");
    expect(screen.getByRole("status").parentElement).toContainElement(screen.getByRole("tab", { name: "Lista" }));
  });

  it("does not show a linked shared record with an unavailable status as active", () => {
    render(<AgendaView model={{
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

  it("places optional leading content immediately after the page heading", () => {
    render(<AgendaView leadingContent={<aside aria-label="En foco">Vista previa</aside>} model={model} />);
    const heading = screen.getByRole("heading", { name: "Agenda del equipo" });
    const preview = screen.getByRole("complementary", { name: "En foco" });
    const filters = screen.getByLabelText("Filtros rápidos");
    expect(heading.compareDocumentPosition(preview) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(preview.compareDocumentPosition(filters) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
