import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  addActivityComment: vi.fn(),
  cancelActivity: vi.fn(),
  changeActivityStatus: vi.fn(),
  listActivityEntries: vi.fn(),
  resynchronizeActivityWithWorkLog: vi.fn(),
  onEdit: vi.fn(),
  onOpenChange: vi.fn(),
  refresh: vi.fn(),
  push: vi.fn(),
  startWorkLog: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh, push: mocks.push }) }));
vi.mock("@/app/actions/work-logs", () => ({ startWorkLog: mocks.startWorkLog }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/app/actions/activities", () => ({
  addActivityComment: mocks.addActivityComment,
  cancelActivity: mocks.cancelActivity,
  changeActivityStatus: mocks.changeActivityStatus,
  listActivityEntries: mocks.listActivityEntries,
  resynchronizeActivityWithWorkLog: mocks.resynchronizeActivityWithWorkLog,
}));
vi.mock("@/components/product/forms", () => ({
  ConfirmActionDialog: () => null,
  ResponsiveSheet: ({ children, title }: { children: ReactNode; title: string }) => (
    <section aria-label={title}>{children}</section>
  ),
}));

import { ActivityDetailPanel } from "@/features/activities/activity-detail-panel";
import type { ActivityPresentation } from "@/features/activities/activity-types";

afterEach(() => cleanup());

const activity = {
  id: "cmrl0x4sa000180o3h9q67awx",
  title: "Mantenimiento preventivo",
  description: "Revisión general",
  startsAt: "2026-08-24T12:00:00.000Z",
  endsAt: "2026-08-24T13:00:00.000Z",
  allDay: false,
  country: { id: "cmrl0x4sa000280o3h9q67awx", code: "PA", name: "Panamá" },
  team: null,
  customer: null,
  type: { id: "cmrl0x4sa000380o3h9q67awx", code: "MAINTENANCE", name: "Mantenimiento", color: "#fff" },
  status: { id: "cmrl0x4sa000480o3h9q67awx", code: "PLANNED", name: "Planificada", color: "#fff" },
  priority: { id: "cmrl0x4sa000580o3h9q67awx", code: "MEDIUM", name: "Media", color: "#fff", level: 2 },
  assignedTo: null,
  createdBy: { id: "cmrl0x4sa000680o3h9q67awx", email: "admin@example.com", name: "Admin" },
  series: null,
  comments: [],
  audit: [],
  createdAt: "2026-08-23T12:00:00.000Z",
  updatedAt: "2026-08-23T12:00:00.000Z",
  capabilities: { canComment: false, canReadAudit: false, canUpdate: true },
} as const;

const model = {
  currentUserId: "cmrl0x4sa000680o3h9q67awx",
  canCreate: true,
  activities: [],
  countries: [],
  technicians: [],
  types: [],
  statuses: [activity.status],
  priorities: [activity.priority],
};

const linkedActivity: ActivityPresentation = {
  ...activity,
  workLog: {
    id: "work-log-1",
    status: "COMPLETED",
    sync: { gateActive: false, isOutOfSync: false },
  },
  capabilities: {
    ...activity.capabilities,
    canOpenWorkLog: true,
  },
};

describe("ActivityDetailPanel", () => {
  it("marks the start from the scheduled task before opening the record", async () => {
    mocks.startWorkLog.mockResolvedValue({ success: true, workLogId: "work-log-1" });
    render(<ActivityDetailPanel
      activity={{ ...activity, capabilities: { ...activity.capabilities, canCreateWorkLog: true } }}
      model={model} onEdit={mocks.onEdit} onOpenChange={mocks.onOpenChange} open
    />);
    fireEvent.click(screen.getByRole("button", { name: "Marcar hora de inicio" }));
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith(`/work-logs?activity=${activity.id}`));
    expect(mocks.startWorkLog).toHaveBeenCalledWith({ activityId: activity.id });
  });

  it("shows a single date and preserves both offsets during Madrid's clock change", () => {
    render(<ActivityDetailPanel activity={{
      ...activity,
      startsAt: "2026-10-25T00:15:00.000Z",
      endsAt: "2026-10-25T01:45:00.000Z",
      schedulingTimezone: "Europe/Madrid",
    }} model={model} onEdit={mocks.onEdit} onOpenChange={mocks.onOpenChange} open />);

    const overview = screen.getByRole("region", { name: "Datos principales de la tarea" });
    expect(within(overview).getByText(/02:15 \(UTC\+02:00\)–02:45 \(UTC\+01:00\)/)).toHaveTextContent(
      /^(25\/10\/2026).*España peninsular/,
    );
  });

  it("reloads paged comments locally after saving without refreshing the Calendar route", async () => {
    const comment = { id: "note-1", author: activity.createdBy, body: "Revisión confirmada", createdAt: activity.updatedAt };
    const emptyPage = { success: true, page: 1, pageSize: 20, total: 0, comments: [], audit: [] };
    mocks.refresh.mockClear();
    mocks.addActivityComment.mockResolvedValue({ success: true, activityId: activity.id, commentId: comment.id });
    mocks.listActivityEntries.mockResolvedValueOnce(emptyPage).mockResolvedValue({ ...emptyPage, total: 1, comments: [comment] });
    render(<ActivityDetailPanel activity={{ ...activity, serverPagedEntries: true, capabilities: { ...activity.capabilities, canComment: true } }} model={model} onEdit={mocks.onEdit} onOpenChange={mocks.onOpenChange} open />);

    fireEvent.click(screen.getByRole("tab", { name: "Comentarios" }));
    await screen.findByText("Aún no hay comentarios internos.");
    fireEvent.change(screen.getByLabelText("Comentario"), { target: { value: comment.body } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar comentario" }));

    expect(await screen.findByText(comment.body)).toBeVisible();
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("keeps More actions unavailable during a comment save and restores it after a failure", async () => {
    let failSave!: (result: { success: false }) => void;
    mocks.addActivityComment.mockImplementationOnce(() => new Promise((resolve) => {
      failSave = resolve;
    }));
    render(<ActivityDetailPanel activity={{ ...activity, capabilities: { ...activity.capabilities, canComment: true } }} model={model} onEdit={mocks.onEdit} onOpenChange={mocks.onOpenChange} open />);

    fireEvent.click(screen.getByRole("tab", { name: "Comentarios" }));
    fireEvent.change(screen.getByLabelText("Comentario"), { target: { value: "Nota por guardar" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar comentario" }));
    fireEvent.click(screen.getByRole("tab", { name: "Resumen" }));
    const actions = screen.getByRole("button", { name: "Más acciones" });
    expect(actions).toBeDisabled();

    failSave({ success: false });
    expect(await screen.findByText("Acción no completada")).toBeVisible();
    await waitFor(() => expect(actions).toBeEnabled());
    fireEvent.click(screen.getByRole("tab", { name: "Comentarios" }));
    expect(screen.getByLabelText("Comentario")).toHaveValue("Nota por guardar");
  });

  it("keeps edit beside the overview instead of beneath secondary lifecycle details", () => {
    render(<ActivityDetailPanel activity={activity} model={model} onEdit={mocks.onEdit} onOpenChange={mocks.onOpenChange} open />);
    const overview = screen.getByRole("region", { name: "Datos principales de la tarea" });
    expect(within(overview).getByRole("button", { name: "Editar tarea" })).toBeVisible();
  });

  it("does not infer an active journey from a linked record with unavailable status", () => {
    render(<ActivityDetailPanel activity={{ ...linkedActivity, workLog: { ...linkedActivity.workLog!, status: null, source: "CONTROL_HORARIO" } }} model={model} onEdit={mocks.onEdit} onOpenChange={mocks.onOpenChange} open />);
    expect(screen.getByText("Registro disponible")).toBeVisible();
    expect(screen.getByRole("link", { name: "Ver registro de tarea" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "Continuar registro" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Iniciar registro" })).not.toBeInTheDocument();
  });
  it("keeps editing as a visible primary action", () => {
    render(
      <ActivityDetailPanel
        activity={activity}
        model={model}
        onEdit={mocks.onEdit}
        onOpenChange={mocks.onOpenChange}
        open
      />,
    );

    const editButton = screen.getByRole("button", { name: "Editar tarea" });
    expect(editButton).toBeVisible();
    fireEvent.click(editButton);

    expect(mocks.onOpenChange).toHaveBeenCalledWith(false);
    expect(mocks.onEdit).toHaveBeenCalledWith(activity);
  });

  it("renders the work-log shortcut as a semantic link without a Base UI warning", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);

    render(
      <ActivityDetailPanel
        activity={linkedActivity}
        model={model}
        onEdit={mocks.onEdit}
        onOpenChange={mocks.onOpenChange}
        open
      />,
    );

    expect(screen.getByRole("link", { name: "Ver registro de tarea" })).toHaveAttribute("href", "/work-logs?record=calendar%3Awork-log-1");
    expect(error).not.toHaveBeenCalledWith(expect.stringContaining("Base UI: A component that acts as a button expected a native <button>"));

    error.mockRestore();
  });

  it("continues an active journey with its activity already selected", () => {
    render(<ActivityDetailPanel activity={{ ...linkedActivity, workLog: { ...linkedActivity.workLog!, status: "IN_PROGRESS" }, capabilities: { ...linkedActivity.capabilities, canContinueWorkLog: true } }} model={model} onEdit={mocks.onEdit} onOpenChange={mocks.onOpenChange} open />);
    expect(screen.getByRole("link", { name: "Continuar registro" })).toHaveAttribute("href", `/work-logs?activity=${activity.id}`);
  });

  it("opens a shared numeric work log using its explicit source", () => {
    render(<ActivityDetailPanel activity={{ ...linkedActivity, workLog: { ...linkedActivity.workLog!, id: "71", source: "CONTROL_HORARIO" } }} model={model} onEdit={mocks.onEdit} onOpenChange={mocks.onOpenChange} open />);
    expect(screen.getByRole("link", { name: "Ver registro de tarea" })).toHaveAttribute("href", "/work-logs?record=control_horario%3A71");
  });

  it("shows schedule, assignee and linked work log before secondary detail", () => {
    render(<ActivityDetailPanel activity={{ ...linkedActivity, customer: { id: "imada", name: "IMADA — Control Horario" } }} model={model} onEdit={mocks.onEdit} onOpenChange={mocks.onOpenChange} open />);
    const overview = screen.getByRole("region", { name: "Datos principales de la tarea" });
    expect(overview).toHaveTextContent("Planificada");
    expect(overview).toHaveTextContent("Sin técnico asignado");
    expect(overview).toHaveTextContent("Registro completado");
    expect(overview.querySelector('[data-slot="metadata-row"]')).toBeTruthy();
    expect(overview.compareDocumentPosition(screen.getByRole("tablist", { name: "Secciones del detalle" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("IMADA")).toBeVisible();
    expect(screen.queryByText("IMADA — Control Horario")).not.toBeInTheDocument();
  });
});
