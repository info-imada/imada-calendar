import userEvent from "@testing-library/user-event";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
    expect(screen.getByRole("heading", { name: "Actividad" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Fecha y hora" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Cliente y ubicación" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Responsable" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Guardar actividad" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Siguiente" })).not.toBeInTheDocument();
    expect(screen.getByText("Opciones")).toBeVisible();
  });

  it("orders work, schedule, destination and responsibility before optional fields", () => {
    render(<ActivityFormPanel model={model} onOpenChange={() => undefined} open />);
    const work = screen.getByRole("heading", { name: "Actividad" }).closest("section")!;
    expect(work).toContainElement(screen.getByRole("combobox", { name: "Tipo" }));
    expect(work).toContainElement(screen.getByRole("combobox", { name: "Prioridad" }));
    const schedule = screen.getByRole("heading", { name: "Fecha y hora" });
    const destination = screen.getByRole("heading", { name: "Cliente y ubicación" });
    const responsibility = screen.getByRole("heading", { name: "Responsable" });
    expect(work.compareDocumentPosition(schedule) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(schedule.compareDocumentPosition(destination) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(destination.compareDocumentPosition(responsibility) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(responsibility.compareDocumentPosition(screen.getByText("Opciones")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("does not persist an implicit submit from a field", () => {
    const mockedCreateActivity = vi.mocked(createActivity);
    mockedCreateActivity.mockReset();
    render(<ActivityFormPanel model={model} onOpenChange={() => undefined} open />);

    fireEvent.submit(screen.getByRole("textbox", { name: "Título" }).closest("form")!);
    expect(mockedCreateActivity).not.toHaveBeenCalled();
  });

  it("requires an active customer before allowing save when customers exist", async () => {
    const user = userEvent.setup();
    render(<ActivityFormPanel model={{ ...model, customers: [{ id: "customer-1", name: "Cliente demo", code: null, isActive: true }] }} onOpenChange={() => undefined} open />);

    await user.type(screen.getByRole("textbox", { name: "Título" }), "Visita técnica");
    await user.click(screen.getByRole("combobox", { name: "Cliente" }));
    await user.click(screen.getByText("Sin cliente", { exact: true }));
    expect(screen.getByRole("button", { name: "Guardar actividad" })).toBeDisabled();
    expect(screen.getByText("Selecciona un cliente.")).toBeVisible();
  });

  it("confirms before discarding entered information", async () => {
    const onOpenChange = vi.fn();
    const user = userEvent.setup();
    render(<ActivityFormPanel model={model} onOpenChange={onOpenChange} open />);

    await user.type(screen.getByRole("textbox", { name: "Título" }), "Visita técnica");
    const form = screen.getByRole("textbox", { name: "Título" }).closest("form")!;
    await user.click(within(form).getByRole("button", { name: "Cerrar" }));
    expect(screen.getByRole("alertdialog")).toHaveTextContent("Descartar cambios sin guardar");
    await user.click(screen.getByRole("button", { name: "Descartar" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("normalizes the legacy customer name in the visible selector", () => {
    render(<ActivityFormPanel model={{ ...model, customers: [{ id: "imada", name: "IMADA — Control Horario", isActive: true }] }} onOpenChange={() => undefined} open />);
    expect(screen.getByRole("combobox", { name: "Cliente" })).toHaveTextContent("IMADA");
    expect(screen.queryByText("IMADA — Control Horario")).not.toBeInTheDocument();
  });

  it("keeps edit values and blocks a second save while the update is pending", async () => {
    const user = userEvent.setup();
    let resolveUpdate!: (value: { success: true; activityId: string }) => void;
    vi.mocked(updateActivity).mockReturnValue(new Promise((resolve) => { resolveUpdate = resolve; }));
    const onOpenChange = vi.fn();
    const activity: ActivityPresentation = {
      id: "activity-1", title: "Visita existente", description: "Revisión", startsAt: "2026-07-20T09:00:00.000Z", endsAt: "2026-07-20T11:00:00.000Z", allDay: false,
      country: { id: "country-pa", code: "PA", name: "Panamá" }, team: null, type: model.types[0], status: model.statuses[0], priority: model.priorities[0],
      assignedTo: null, createdBy: model.technicians[0], series: null, comments: [], audit: [], createdAt: "2026-07-20T09:00:00.000Z", updatedAt: "2026-07-20T09:00:00.000Z",
      capabilities: { canComment: true, canUpdate: true },
    };
    render(<ActivityFormPanel activity={activity} model={model} onOpenChange={onOpenChange} open />);

    await user.click(screen.getByRole("button", { name: "Guardar actividad" }));
    expect(updateActivity).toHaveBeenCalledWith(expect.objectContaining({ activityId: "activity-1", title: "Visita existente" }));
    expect(screen.getByRole("button", { name: "Guardar actividad" })).toBeDisabled();
    resolveUpdate({ success: true, activityId: "activity-1" });
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });
});
