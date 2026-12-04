import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));

const mocks = vi.hoisted(() => ({
  cancelWorkLog: vi.fn(),
  completeWorkLog: vi.fn(),
  finishWorkLog: vi.fn(),
  refresh: vi.fn(),
  resetWorkLogStart: vi.fn(),
  saveWorkLogDraft: vi.fn(),
  startWorkLog: vi.fn(),
  unlinkWorkLog: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/app/actions/work-logs", () => mocks);
vi.mock("@/features/work-logs/work-log-attachments", () => ({
  WorkLogAttachments: () => <div>Adjuntos listos</div>,
}));

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);
  HTMLElement.prototype.scrollIntoView = vi.fn();
});

afterAll(() => {
  vi.unstubAllGlobals();
  HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
});

afterEach(() => { cleanup(); vi.clearAllMocks(); });

import { WorkLogForm } from "@/features/work-logs/work-log-form";
import type { WorkLogWorkspaceModel } from "@/features/work-logs/work-log-types";

const activity = {
  id: "cmrl0x4sa000180o3h9q67awx",
  title: "Mantenimiento preventivo",
  startsAt: "2026-09-03T10:00:00.000Z",
  endsAt: "2026-09-03T12:00:00.000Z",
  country: { id: "cmrl0x4sa000280o3h9q67awx", code: "PA", name: "Panamá" },
  team: null,
  customer: { id: "cmrl0x4sa000380o3h9q67awx", name: "IMADA", code: null, isActive: true },
  assignedTo: { id: "cmrl0x4sa000480o3h9q67awx", name: "Ana", email: "ana@example.com" },
  status: { code: "PLANNED", name: "Planificada", color: "#2563eb" },
  priority: { code: "HIGH", name: "Alta", color: "#f59e0b", level: 3 },
  partNumber: "IMADA-12345",
};

const workspace: WorkLogWorkspaceModel = {
  serverNow: "2026-09-03T10:00:00.000Z",
  currentUser: { id: "cmrl0x4sa000480o3h9q67awx", name: "Ana", email: "ana@example.com", timezone: "America/Panama" },
  activeWorkLog: null,
  canStartDirectly: true,
  customers: [{ ...activity.customer, locations: [{ id: "cmrl0x4sa000580o3h9q67awx", name: "Taller", isActive: true }] }],
  activities: [activity],
  capabilities: { canRead: true, canCreate: true, canUpdate: true, canFinish: true, canComplete: true, canAdminUpdate: false, canDelete: false },
};

describe("WorkLogForm", () => {
  it("explains when no authorized start is available", () => {
    render(<WorkLogForm workspace={{ ...workspace, activities: [], capabilities: { ...workspace.capabilities, canCreate: false } }} />);
    expect(screen.getByRole("heading", { name: "Inicio no disponible" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "Ir al calendario" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Tarea para registrar" })).not.toBeInTheDocument();
  });
  it("preselects the activity from a deep link and starts it without native selects", async () => {
    const user = userEvent.setup();
    mocks.startWorkLog.mockResolvedValue({ success: true, workLogId: "work-log-1", status: "IN_PROGRESS" });
    render(<WorkLogForm initialActivityId={activity.id} workspace={workspace} />);

    expect(screen.getByRole("combobox", { name: "Tarea para registrar" })).toHaveTextContent(activity.title);
    expect(document.querySelectorAll("select")).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: /marcar hora de inicio/i }));

    await waitFor(() => expect(mocks.startWorkLog).toHaveBeenCalledWith({ activityId: activity.id }));
  });

  it("starts directly without a territory selector or a planned task", async () => {
    const user = userEvent.setup();
    mocks.startWorkLog.mockResolvedValue({ success: true });
    render(<WorkLogForm workspace={{
      ...workspace, activities: [],
      canStartDirectly: true,
    }} />);
    await user.click(screen.getByRole("button", { name: /marcar hora de inicio/i }));
    expect(mocks.startWorkLog).toHaveBeenCalledWith({});
  });

  it("shows only the activity choice before a journey starts", async () => {
    const user = userEvent.setup();
    render(<WorkLogForm workspace={workspace} />);

    const start = screen.getByRole("button", { name: /marcar hora de inicio/i });
    expect(screen.queryByRole("heading", { name: "Datos y evidencia" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("combobox", { name: "Tarea para registrar" }));
    await user.click(screen.getByText(activity.title));
    expect(screen.getByRole("combobox", { name: "Tarea para registrar" })).toHaveTextContent(activity.title);
    expect(start).toBeVisible();
    expect(mocks.startWorkLog).not.toHaveBeenCalled();
  });

  it("keeps one finalization control in the footer and confirms server-time finalization", async () => {
    const user = userEvent.setup();
    mocks.finishWorkLog.mockResolvedValue({ success: true });
    const activeWorkspace: WorkLogWorkspaceModel = {
      ...workspace,
      activeWorkLog: {
        id: "work-log-1", historyId: "calendar:work-log-1", source: "CALENDAR",
        userId: workspace.currentUser.id,
        technician: { id: workspace.currentUser.id, name: "Ana", email: "ana@example.com" },
        activityId: activity.id, activity: { id: activity.id, title: activity.title },
        country: activity.country, team: null, customer: activity.customer, customerLocation: null,
        workDate: "2026-09-03", timezone: "America/Panama", startedAt: "2026-09-03T10:00:00.000Z",
        endedAt: null, durationMinutes: null, status: "IN_PROGRESS", startResetUsedAt: null,
        completedAt: null, cancelledAt: null, draftNotifiedAt: null,
        machineReference: null, location: null, description: null, attachments: [],
        createdAt: "2026-09-03T10:00:00.000Z", updatedAt: "2026-09-03T10:00:00.000Z",
        capabilities: { canUpdate: true, canFinish: true, canComplete: false, canAdminUpdate: false, canCancel: true, canUnlink: true, canDelete: false },
      },
    };
    const view = render(<WorkLogForm workspace={activeWorkspace} />);

    const nextAction = screen.getByRole("heading", { name: "Tarea en curso" });
    const data = screen.getByRole("heading", { name: "Datos del trabajo" });
    expect(nextAction.compareDocumentPosition(data) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByLabelText("Tiempo transcurrido")).toBeVisible();
    await user.type(screen.getByLabelText("Modelo o número de serie"), "REF-123");
    view.rerender(<WorkLogForm workspace={{ ...activeWorkspace, serverNow: "2026-09-03T10:01:00.000Z" }} />);
    expect(screen.getByLabelText("Modelo o número de serie")).toHaveValue("REF-123");
    const finalizationControls = screen.getAllByRole("button", { name: "Marcar hora de finalización" });
    expect(finalizationControls).toHaveLength(1);
    const primary = finalizationControls[0];
    expect(primary.closest('[data-slot="sticky-form-actions"]')).not.toBeNull();
    await user.click(primary);
    expect(mocks.finishWorkLog).not.toHaveBeenCalled();
    const confirmation = screen.getByRole("alertdialog");
    await user.click(within(confirmation).getByRole("button", { name: "Marcar hora de finalización" }));
    await waitFor(() => expect(mocks.finishWorkLog).toHaveBeenCalledWith({ workLogId: "work-log-1", source: "CALENDAR", draft: expect.objectContaining({ machineReference: "REF-123" }) }));
    expect(mocks.finishWorkLog).toHaveBeenCalledTimes(1);
  });

  it("keeps intervention data in one compact evidence section after the journey starts", () => {
    render(<WorkLogForm initialActivityId={activity.id} workspace={workspace} />);

    expect(screen.queryByRole("heading", { name: "Datos y evidencia" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Cliente y ubicación" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Modelo o número de serie" })).not.toBeInTheDocument();
  });

  it("normalizes customer labels in the selected activity and editable customer control", () => {
    const sharedCustomer = { ...activity.customer, name: "IMADA — Control Horario" };
    render(<WorkLogForm initialActivityId={activity.id} workspace={{
      ...workspace,
      customers: [{ ...sharedCustomer, locations: [] }],
      activities: [{ ...activity, customer: sharedCustomer }],
      activeWorkLog: {
        id: "work-log-1", historyId: "calendar:work-log-1", source: "CALENDAR",
        userId: workspace.currentUser.id,
        technician: { id: workspace.currentUser.id, name: "Ana", email: "ana@example.com" },
        activityId: activity.id, activity: { id: activity.id, title: activity.title },
        country: activity.country, team: null, customer: sharedCustomer, customerLocation: null,
        workDate: "2026-09-03", timezone: "America/Panama", startedAt: "2026-09-03T10:00:00.000Z",
        endedAt: null, durationMinutes: null, status: "IN_PROGRESS", startResetUsedAt: null,
        completedAt: null, cancelledAt: null, draftNotifiedAt: null,
        machineReference: null, location: null, description: null, attachments: [],
        createdAt: "2026-09-03T10:00:00.000Z", updatedAt: "2026-09-03T10:00:00.000Z",
        capabilities: { canUpdate: true, canFinish: true, canComplete: false, canAdminUpdate: false, canCancel: false, canUnlink: false, canDelete: false },
      },
    }} />);

    expect(screen.getByRole("combobox", { name: /Cliente/ })).toHaveTextContent("IMADA");
    expect(screen.getByRole("combobox", { name: /Cliente/ })).not.toHaveTextContent("Control Horario");
  });

  it("shows the normalized selected activity customer before the journey starts", () => {
    const sharedCustomer = { ...activity.customer, name: "IMADA — Control Horario" };
    render(<WorkLogForm initialActivityId={activity.id} workspace={{
      ...workspace,
      activities: [{ ...activity, customer: sharedCustomer }],
    }} />);

    expect(screen.getAllByText(/IMADA/)[0]).toBeInTheDocument();
    expect(screen.queryByText("IMADA — Control Horario")).not.toBeInTheDocument();
  });

  it("offers a direct return to the activity after completing the same record", async () => {
    const user = userEvent.setup();
    mocks.completeWorkLog.mockResolvedValue({ success: true, workLogId: "71", status: "COMPLETED" });
    render(<WorkLogForm workspace={{
      ...workspace,
      activeWorkLog: {
        id: "71", historyId: "control_horario:71", source: "CONTROL_HORARIO",
        userId: workspace.currentUser.id,
        technician: { id: workspace.currentUser.id, name: "Ana", email: "ana@example.com" },
        activityId: activity.id, activity: { id: activity.id, title: activity.title },
        country: activity.country, team: null, customer: activity.customer, customerLocation: null,
        workDate: "2026-09-03", timezone: "America/Panama", startedAt: "2026-09-03T10:00:00.000Z",
        endedAt: "2026-09-03T11:00:00.000Z", durationMinutes: 60, status: "COMPLETION_PENDING", startResetUsedAt: null,
        completedAt: null, cancelledAt: null, draftNotifiedAt: null,
        machineReference: "IMADA-12345", location: "Taller", description: "Mantenimiento", attachments: [],
        createdAt: "2026-09-03T10:00:00.000Z", updatedAt: "2026-09-03T11:00:00.000Z",
        capabilities: { canUpdate: false, canFinish: false, canComplete: true, canAdminUpdate: false, canCancel: false, canUnlink: false, canDelete: false },
      },
    }} />);

    expect(screen.getByText("Duración")).toBeVisible();
    expect(screen.queryByLabelText("Tiempo transcurrido")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /guardar registro de tarea/i }));
    await waitFor(() => expect(mocks.completeWorkLog).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("link", { name: "Volver a la tarea" })).toHaveAttribute("href", `/calendar?activityId=${activity.id}`);
    expect(await screen.findByRole("link", { name: "Ver registro completado" })).toHaveAttribute("href", "/work-logs?record=control_horario%3A71");
  });

  it("requires a cancellation reason before preserving and cancelling an active work log", async () => {
    const user = userEvent.setup();
    mocks.cancelWorkLog.mockResolvedValue({ success: true, workLogId: "work-log-1", status: "CANCELLED" });
    render(
      <WorkLogForm
        workspace={{
          ...workspace,
          activeWorkLog: {
            id: "work-log-1",
            historyId: "calendar:work-log-1",
            source: "CALENDAR",
            userId: workspace.currentUser.id,
            technician: { id: workspace.currentUser.id, name: "Ana", email: "ana@example.com" },
            activityId: activity.id,
            activity: { id: activity.id, title: activity.title },
            country: activity.country,
            team: null,
            customer: activity.customer,
            customerLocation: null,
            workDate: "2026-09-03",
            timezone: "America/Panama",
            startedAt: "2026-09-03T10:00:00.000Z",
            endedAt: null,
            durationMinutes: null,
            status: "IN_PROGRESS",
            startResetUsedAt: null,
            completedAt: null,
            cancelledAt: null,
            draftNotifiedAt: null,
            machineReference: null,
            location: null,
            description: null,
            attachments: [],
            createdAt: "2026-09-03T10:00:00.000Z",
            updatedAt: "2026-09-03T10:00:00.000Z",
            capabilities: { canUpdate: true, canFinish: true, canComplete: false, canAdminUpdate: false, canCancel: true, canUnlink: true, canDelete: false },
          },
        }}
      />,
    );

    await user.click(screen.getByRole("button", { name: /cancelar registro/i }));
    expect(screen.getByRole("button", { name: "Cancelar registro" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Motivo de cancelación"), { target: { value: "Inicio por error" } });
    await user.click(screen.getByRole("button", { name: "Cancelar registro" }));

    await waitFor(() => expect(mocks.cancelWorkLog).toHaveBeenCalledWith({
      workLogId: "work-log-1",
      reason: "Inicio por error",
    }));
  });
});
