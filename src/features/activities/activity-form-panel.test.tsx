import userEvent from "@testing-library/user-event";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@/app/actions/activities", () => ({ createActivity: vi.fn(), updateActivity: vi.fn() }));

import { createActivity, updateActivity } from "@/app/actions/activities";
import { ActivityFormPanel } from "@/features/activities/activity-form-panel";
import type { ActivityPresentation } from "@/features/activities/activity-types";

const model = {
  currentUserId: "tech-1", canCreate: true, activities: [],
  countries: [{ id: "country-pa", code: "PA", name: "Panamá", teams: [{ id: "team-pa", name: "Soporte Panamá" }] }],
  technicians: [{ id: "tech-1", name: "Ana Torres", email: "ana@example.com" }],
  types: [{ id: "type-1", code: "VISIT", name: "Visita", color: "#10B981" }],
  statuses: [{ id: "status-1", code: "PLANNED", name: "Planificada", color: "#3B82F6" }],
  priorities: [{ id: "priority-1", code: "MEDIUM", name: "Media", color: "#3B82F6", level: 20 }],
};

describe("ActivityFormPanel", () => {
  beforeAll(() => {
    vi.stubGlobal("ResizeObserver", class { disconnect() {} observe() {} unobserve() {} });
    Object.defineProperty(Element.prototype, "getAnimations", { configurable: true, value: vi.fn(() => []) });
  });
  afterAll(() => vi.unstubAllGlobals());
  afterEach(cleanup);

  it("keeps the essential fields in one compact form instead of a three-step wizard", () => {
    render(<ActivityFormPanel model={model} onOpenChange={() => undefined} open />);

    expect(screen.queryByLabelText("Progreso del formulario")).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Título" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Cuándo" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Para quién" })).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Descripción prevista (opcional)" })).toBeVisible();

    expect(screen.getByRole("button", { name: "Agendar tarea" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Siguiente" })).not.toBeInTheDocument();
    expect(screen.getByText("Más opciones")).toBeVisible();
  });

  it("orders work, schedule, destination and responsibility before optional fields", () => {
    render(<ActivityFormPanel model={model} onOpenChange={() => undefined} open />);
    const work = screen.getByRole("textbox", { name: "Título" });
    const schedule = screen.getByRole("heading", { name: "Cuándo" });
    const destination = screen.getByRole("heading", { name: "Para quién" });
    expect(screen.getByRole("combobox", { name: "Tipo" })).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Prioridad" }).closest("details")).not.toHaveAttribute("open");
    expect(work.compareDocumentPosition(schedule) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(schedule.compareDocumentPosition(destination) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(destination.compareDocumentPosition(screen.getByText("Más opciones")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("does not persist an implicit submit from a field", () => {
    const mockedCreateActivity = vi.mocked(createActivity);
    mockedCreateActivity.mockReset();
    render(<ActivityFormPanel model={model} onOpenChange={() => undefined} open />);

    fireEvent.submit(screen.getByRole("textbox", { name: "Título" }).closest("form")!);
    expect(mockedCreateActivity).not.toHaveBeenCalled();
  });

  it("allows scheduling before the customer is known", async () => {
    const user = userEvent.setup();
    render(<ActivityFormPanel model={{ ...model, customers: [{ id: "customer-1", name: "Cliente demo", code: null, isActive: true }] }} onOpenChange={() => undefined} open />);

    await user.type(screen.getByRole("textbox", { name: "Título" }), "Visita técnica");
    expect(screen.getByRole("combobox", { name: "Cliente" })).toHaveTextContent(/sin cliente/i);
    expect(screen.getByRole("button", { name: "Agendar tarea" })).toBeEnabled();
  });

  it("confirms before discarding entered information", async () => {
    const onOpenChange = vi.fn();
    const user = userEvent.setup();
    render(<ActivityFormPanel model={model} onOpenChange={onOpenChange} open />);

    await user.type(screen.getByRole("textbox", { name: "Título" }), "Visita técnica");
    await user.click(screen.getByRole("button", { name: "Cerrar" }));
    await user.click(screen.getByRole("button", { name: "Seguir editando" }));
    expect(screen.getByRole("textbox", { name: "Título" })).toHaveValue("Visita técnica");
    await user.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(screen.getByRole("alertdialog")).toHaveTextContent("Descartar cambios sin guardar");
    await user.click(screen.getByRole("button", { name: "Descartar" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("normalizes the legacy customer name in the visible selector", async () => {
    const user = userEvent.setup();
    render(<ActivityFormPanel model={{ ...model, customers: [{ id: "imada", name: "IMADA — Control Horario", isActive: true }] }} onOpenChange={() => undefined} open />);
    await user.click(screen.getByRole("combobox", { name: "Cliente" }));
    expect(await screen.findByRole("option", { name: "IMADA" })).toBeVisible();
    expect(screen.queryByText("IMADA — Control Horario")).not.toBeInTheDocument();
  });

  it("leaves catalog selections open when several destinations and types are available", () => {
    render(<ActivityFormPanel model={{
      ...model,
      countries: [...model.countries, { id: "country-es", code: "ES", name: "España", teams: [] }],
      types: [...model.types, { id: "type-2", code: "REPAIR", name: "Reparación", color: "#000000" }],
      customers: [
        { id: "c1", name: "Cliente Uno", code: null, isActive: true },
        { id: "c2", name: "Cliente Dos", code: null, isActive: true },
      ],
    }} onOpenChange={() => undefined} open />);

    expect(screen.queryByRole("combobox", { name: "País" })).not.toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Tipo" })).not.toHaveTextContent("Visita");
    expect(screen.getByRole("combobox", { name: "Cliente" })).toHaveTextContent(/sin cliente/i);
  });

  it("reveals and focuses an optional description rejected by the action", async () => {
    vi.mocked(createActivity).mockResolvedValueOnce({ success: false, errorCode: "VALIDATION", fieldErrors: { description: ["Revisa la descripción."] } });
    const user = userEvent.setup();
    render(<ActivityFormPanel model={model} onOpenChange={() => undefined} open />);
    await user.type(screen.getByRole("textbox", { name: "Título" }), "Revisión");
    await user.click(screen.getByRole("button", { name: "Agendar tarea" }));
    expect(await screen.findByText("Revisa la descripción.")).toBeVisible();
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Descripción prevista (opcional)" })).toHaveFocus());
  });

  it("keeps edit values and blocks a second save while the update is pending", async () => {
    const user = userEvent.setup();
    let resolveUpdate!: (value: { success: true; activityId: string }) => void;
    vi.mocked(updateActivity).mockReturnValue(new Promise((resolve) => { resolveUpdate = resolve; }));
    const onOpenChange = vi.fn();
    const activity: ActivityPresentation = {
      id: "activity-1", title: "Visita existente", description: "Revisión", startsAt: "2026-07-20T14:00:00.000Z", endsAt: "2026-07-20T15:15:00.000Z", allDay: false,
      country: { id: "country-pa", code: "PA", name: "Panamá" }, team: null, type: model.types[0], status: model.statuses[0], priority: model.priorities[0],
      assignedTo: null, createdBy: model.technicians[0], series: null, comments: [], audit: [], createdAt: "2026-07-20T09:00:00.000Z", updatedAt: "2026-07-20T09:00:00.000Z",
      capabilities: { canComment: true, canUpdate: true },
    };
    const first = { ...activity, id: "first", title: "Trabajo anterior" };
    const { rerender } = render(<ActivityFormPanel activity={first} model={model} onOpenChange={onOpenChange} open />);
    await user.type(screen.getByRole("textbox", { name: "Título" }), " borrador");
    rerender(<ActivityFormPanel activity={activity} model={model} onOpenChange={onOpenChange} open />);
    expect(screen.getByRole("textbox", { name: "Título" })).toHaveValue(activity.title);
    expect(screen.getByRole("textbox", { name: "Descripción prevista (opcional)" })).toHaveValue(activity.description);
    expect(screen.getByRole("button", { name: "Hora de fin" })).toHaveTextContent("10:15 a. m.");

    await user.click(screen.getByRole("button", { name: "Guardar tarea" }));
    expect(updateActivity).toHaveBeenCalledWith(expect.objectContaining({
      activityId: "activity-1", title: "Visita existente", endsAt: new Date(activity.endsAt),
    }));
    expect(screen.getByRole("button", { name: "Guardando tarea…" })).toBeDisabled();
    resolveUpdate({ success: true, activityId: "activity-1" });
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });
});
