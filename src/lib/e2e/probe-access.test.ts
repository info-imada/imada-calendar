import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  requireAdministrationAccess: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock("@/lib/permissions", () => ({
  requireAdministrationAccess: mocks.requireAdministrationAccess,
}));

import { canAccessE2EActionProbe } from "@/lib/e2e/probe-access";

describe("canAccessE2EActionProbe", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCurrentUser.mockResolvedValue({ id: "cmrl0x4sa000180o3h9q67awx" });
    mocks.requireAdministrationAccess.mockResolvedValue({});
  });

  it("requires E2E mode even for an administrator", async () => {
    await expect(canAccessE2EActionProbe(false)).resolves.toBe(false);
    expect(mocks.getCurrentUser).not.toHaveBeenCalled();
  });

  it("allows the probe only to an authenticated global administrator in E2E mode", async () => {
    await expect(canAccessE2EActionProbe(true)).resolves.toBe(true);
    expect(mocks.requireAdministrationAccess).toHaveBeenCalledWith("cmrl0x4sa000180o3h9q67awx");
  });

  it("rejects unauthenticated and non-administrative sessions", async () => {
    mocks.getCurrentUser.mockResolvedValueOnce(null);
    await expect(canAccessE2EActionProbe(true)).resolves.toBe(false);

    mocks.requireAdministrationAccess.mockRejectedValueOnce(new Error("FORBIDDEN"));
    await expect(canAccessE2EActionProbe(true)).resolves.toBe(false);
  });
});
