import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/app/actions/work-logs", () => ({
  cancelWorkLog: vi.fn(),
  completeWorkLog: vi.fn(),
  finishWorkLog: vi.fn(),
  resetWorkLogStart: vi.fn(),
  saveWorkLogDraft: vi.fn(),
  startWorkLog: vi.fn(),
  unlinkWorkLog: vi.fn(),
}));
vi.mock("@/features/work-logs/work-log-attachments", () => ({
  WorkLogAttachments: () => <div>Adjuntos listos</div>,
}));
vi.mock("@/features/work-logs/work-log-history", () => ({
  WorkLogHistory: () => <div>Historial cargado</div>,
}));

import { WorkLogPage } from "@/features/work-logs/work-log-page";
import type { WorkLogHistoryModel, WorkLogWorkspaceModel } from "@/features/work-logs/work-log-types";

afterEach(cleanup);

const workspace: WorkLogWorkspaceModel = {
  serverNow: "2026-09-03T10:00:00.000Z",
  currentUser: { id: "user-1", name: "Ana", email: "ana@example.com", timezone: "America/Panama" },
  activeWorkLog: null,
  customers: [],
  activities: [],
  capabilities: { canRead: true, canCreate: true, canUpdate: true, canFinish: true, canComplete: true, canAdminUpdate: false, canDelete: false },
};

const history: WorkLogHistoryModel = {
  items: [],
  page: 1,
  pageSize: 20,
  total: 0,
  hasNextPage: false,
};

describe("WorkLogPage", () => {
  it("does not restore a removed territorial selector when returning from history", async () => {
    const user = userEvent.setup();
    render(
      <WorkLogPage
        history={history}
        initialFilters={{ dateFrom: "", dateTo: "", reference: "", status: "" }}
        workspace={workspace}
      />,
    );

    await user.click(screen.getByRole("tab", { name: "Historial" }));
    await user.click(screen.getByRole("tab", { name: "Registrar" }));

    expect(screen.queryByRole("combobox", { name: "País o equipo permitido" })).not.toBeInTheDocument();
  });
});
