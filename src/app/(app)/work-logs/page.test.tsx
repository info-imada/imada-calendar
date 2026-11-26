import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  getWorkLogWorkspaceModel: vi.fn(),
  getWorkLogHistoryModel: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock("@/lib/work-logs/read-model", () => ({
  getWorkLogWorkspaceModel: mocks.getWorkLogWorkspaceModel,
  getWorkLogHistoryModel: mocks.getWorkLogHistoryModel,
}));
vi.mock("@/features/work-logs/work-log-page", () => ({ WorkLogPage: () => <div>Registro disponible</div> }));

import WorkLogsPage from "@/app/(app)/work-logs/page";

describe("WorkLogsPage", () => {
  it("distinguishes a data-source failure from an authorization denial", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: "calendar-user", legacyIdentity: null });
    mocks.getWorkLogWorkspaceModel.mockRejectedValue(new Error("pool unavailable"));
    await expect(WorkLogsPage({ searchParams: Promise.resolve({}) })).rejects.toThrow("pool unavailable");
  });
});
