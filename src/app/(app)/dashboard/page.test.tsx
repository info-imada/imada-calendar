import { describe, expect, it, vi } from "vitest";

const redirect = vi.hoisted(() => vi.fn((url: string) => {
  throw new Error(`redirect:${url}`);
}));

vi.mock("next/navigation", () => ({ redirect }));

import DashboardPage from "@/app/(app)/dashboard/page";

describe("DashboardPage", () => {
  it("keeps old dashboard links compatible by redirecting to the integrated agenda", async () => {
    await expect(
      DashboardPage({ searchParams: Promise.resolve({ activityId: "activity-1" }) }),
    ).rejects.toThrow("redirect:/calendar?view=agenda&activityId=activity-1");
    expect(redirect).toHaveBeenCalledWith("/calendar?view=agenda&activityId=activity-1");
  });

  it("opens the integrated agenda when a legacy dashboard URL has no activity", async () => {
    await expect(
      DashboardPage({ searchParams: Promise.resolve({}) }),
    ).rejects.toThrow("redirect:/calendar?view=agenda");
  });
});
