import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const navigation = vi.hoisted(() => ({ refresh: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/work-logs",
  useRouter: () => navigation,
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { toast } from "sonner";
import { WorkLogHistory } from "@/features/work-logs/work-log-history";
import type { WorkLogHistoryModel, WorkLogPresentation } from "@/features/work-logs/work-log-types";

const item: WorkLogPresentation = {
  id: "71", historyId: "control_horario:71", source: "CONTROL_HORARIO", userId: "user-1",
  technician: { id: "user-1", name: "Ana", email: "ana@example.com" },
  activityId: null, activity: null,
  country: { id: "country-1", code: "PA", name: "Panamá" }, team: null,
  customer: { id: "customer-1", name: "IMADA — Control Horario", code: null, isActive: true },
  customerLocation: null, workDate: "2026-09-10", timezone: "America/Panama",
  startedAt: "2026-09-10T10:00:00.000Z", endedAt: "2026-09-10T11:00:00.000Z",
  durationMinutes: 60, status: "COMPLETED", startResetUsedAt: null,
  completedAt: "2026-09-10T11:00:00.000Z", cancelledAt: null, draftNotifiedAt: null,
  machineReference: "SERIE-123", location: "Taller", description: "Cambio de pieza",
  attachments: [{ id: "712", uploadUuid: "legacy:712", originalName: "evidencia.jpg", mimeType: "image/jpeg", sizeBytes: 1024, referenceUrl: null }],
  createdAt: "2026-09-10T10:00:00.000Z", updatedAt: "2026-09-10T11:00:00.000Z",
  capabilities: { canUpdate: false, canFinish: false, canComplete: false, canAdminUpdate: false, canCancel: false, canUnlink: false, canDelete: false },
};
const model: WorkLogHistoryModel = { items: [item], page: 1, pageSize: 1, total: 2, hasNextPage: true };
const emptyFilters = { dateFrom: "", dateTo: "", reference: "", status: "" } as const;

beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("max-width: 639px"), media: query,
    addEventListener: vi.fn(), removeEventListener: vi.fn(),
    addListener: vi.fn(), removeListener: vi.fn(),
  }));
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe("WorkLogHistory", () => {
  it("shows compact mobile rows and opens one full detail for a numeric shared ID", async () => {
    const user = userEvent.setup();
    render(<WorkLogHistory initialFilters={emptyFilters} model={model} />);

    const row = within(screen.getByTestId("mobile-data-view")).getByRole("listitem");
    expect(row).toHaveTextContent("IMADA");
    expect(row).toHaveTextContent("SERIE-123");
    expect(row).toHaveTextContent("Ana");
    expect(row).toHaveTextContent("Completada");
    expect(row).not.toHaveTextContent("Cambio de pieza");
    await user.click(within(row).getByRole("button", { name: /ver detalle/i }));
    expect(within(screen.getByRole("dialog")).getAllByText("IMADA")).toHaveLength(1);
    expect(screen.getByRole("link", { name: /evidencia\.jpg/i })).toHaveAttribute(
      "href", "/api/work-logs/71/attachments/712?source=CONTROL_HORARIO",
    );
    await user.click(screen.getByRole("button", { name: "Ampliar evidencia.jpg" }));
    const viewer = screen.getByRole("dialog", { name: "evidencia.jpg" });
    fireEvent.load(within(viewer).getByRole("img", { name: "evidencia.jpg" }));
    await user.keyboard("{Escape}");
    expect(screen.getByText("Cambio de pieza")).toBeVisible();
    expect(screen.getByRole("button", { name: "Ampliar evidencia.jpg" })).toHaveFocus();
  });

  it("keeps an explicit compact presentation for tablet instead of compressing the table", () => {
    render(<WorkLogHistory initialFilters={emptyFilters} model={model} />);
    expect(screen.getByTestId("tablet-data-view")).toBeInTheDocument();
    expect(screen.getByTestId("desktop-data-view")).toBeInTheDocument();
    expect(screen.getByTestId("mobile-data-view")).toBeInTheDocument();
  });

  it("preserves URL filters, pagination and manual refresh", async () => {
    const user = userEvent.setup();
    render(<WorkLogHistory initialFilters={emptyFilters} model={{ ...model, nextCursor: "fixture-cursor" }} />);

    await user.type(screen.getByRole("textbox", { name: /Modelo o serie/ }), "ABC");
    expect(navigation.replace).not.toHaveBeenCalled();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(navigation.replace).toHaveBeenLastCalledWith("/work-logs?reference=ABC&tab=history", { scroll: false }));
    await user.click(screen.getAllByRole("button", { name: "Página siguiente" })[0]);
    expect(navigation.replace).toHaveBeenLastCalledWith("/work-logs?reference=ABC&page=2&tab=history&after=fixture-cursor", { scroll: false });
    await user.click(screen.getByRole("button", { name: "Actualizar historial ahora" }));
    expect(navigation.refresh).toHaveBeenCalled();
  });

  it("exports with the current filters and releases the temporary download URL", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, blob: async () => new Blob(["fixture"]) });
    vi.stubGlobal("fetch", fetchMock);
    const createUrl = vi.fn().mockReturnValue("blob:synthetic-export");
    const revokeUrl = vi.fn();
    const createDescriptor = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
    const revokeDescriptor = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: createUrl });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revokeUrl });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    try {
      render(<WorkLogHistory initialFilters={{ ...emptyFilters, reference: "ABC", status: "COMPLETED" }} model={model} />);
      await user.click(screen.getByRole("button", { name: "Exportar Excel" }));
      await waitFor(() => expect(revokeUrl).toHaveBeenCalledWith("blob:synthetic-export"));
      expect(fetchMock).toHaveBeenCalledWith("/api/work-logs/export?reference=ABC&status=COMPLETED");
      expect(createUrl).toHaveBeenCalledWith(expect.any(Blob));
      expect(click).toHaveBeenCalledOnce();
    } finally {
      click.mockRestore();
      if (createDescriptor) Object.defineProperty(URL, "createObjectURL", createDescriptor);
      else Reflect.deleteProperty(URL, "createObjectURL");
      if (revokeDescriptor) Object.defineProperty(URL, "revokeObjectURL", revokeDescriptor);
      else Reflect.deleteProperty(URL, "revokeObjectURL");
    }
  });

  it("explains how to reduce a result that exceeds the export limit", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: false, status: 422, json: async () => ({ errorCode: "EXPORT_LIMIT", limit: 2000 }),
    }));
    render(<WorkLogHistory initialFilters={emptyFilters} model={model} />);
    await user.click(screen.getByRole("button", { name: "Exportar Excel" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/2[.\s]?000.*fechas/i)));
    expect(screen.getByRole("button", { name: "Exportar Excel" })).toBeEnabled();
  });

  it("offers a filter reset for an empty result", async () => {
    const user = userEvent.setup();
    render(<WorkLogHistory initialFilters={{ ...emptyFilters, reference: "sin-coincidencias" }} model={{ ...model, items: [], total: 0, hasNextPage: false }} />);

    expect(screen.getByText(/no hay registros que coincidan/i)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    expect(navigation.replace).toHaveBeenLastCalledWith("/work-logs?tab=history", { scroll: false });
  });
});
