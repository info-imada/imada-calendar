import { describe, expect, it, vi } from "vitest";

import { loadSharedWorkLogSummaries } from "@/lib/activities/shared-work-log-summary";

describe("loadSharedWorkLogSummaries", () => {
  it("returns shared status when the reader is available", async () => {
    const result = new Map([["71", { userId: "1", status: "COMPLETED" as const }]]);
    await expect(loadSharedWorkLogSummaries(["71"], async () => result)).resolves.toBe(result);
  });

  it("keeps Calendar available when the shared read pool fails", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const result = await loadSharedWorkLogSummaries(["71"], async () => {
      throw new Error("pool unavailable");
    });

    expect(result.size).toBe(0);
    expect(error).toHaveBeenCalledWith(
      "Calendar shared work-log summary unavailable",
      { count: 1, errorType: "Error" },
    );
    error.mockRestore();
  });
});
