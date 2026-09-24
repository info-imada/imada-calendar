import { describe, expect, it } from "vitest";

import {
  getActivityStatusSyncDecision,
  getActivityStatusRestoreDecision,
} from "@/lib/activities/work-log-status-sync";

describe("WorkLog → Activity status synchronization", () => {
  it("moves an activity to IN_PROGRESS when an unoverridden work log starts", () => {
    expect(
      getActivityStatusSyncDecision({
        activityStatusCode: "PLANNED",
        workLogStatus: "IN_PROGRESS",
        hasPersistentOverride: false,
      }),
    ).toEqual({ kind: "UPDATE", nextStatusCode: "IN_PROGRESS" });
  });

  it("keeps the persistent override blocked even when the status happens to match", () => {
    expect(
      getActivityStatusSyncDecision({
        activityStatusCode: "COMPLETED",
        workLogStatus: "COMPLETED",
        hasPersistentOverride: true,
      }),
    ).toEqual({ kind: "SKIPPED_BY_OVERRIDE", expectedStatusCode: "COMPLETED" });
  });

  it("restores the pre-start activity status when a non-completed work log is cancelled without an override", () => {
    expect(
      getActivityStatusRestoreDecision({
        previousStatusId: "planned-status",
        hasPersistentOverride: false,
      }),
    ).toEqual({ kind: "RESTORE", statusId: "planned-status" });
  });

  it("does not restore an activity during cancellation when the administrator override is active", () => {
    expect(
      getActivityStatusRestoreDecision({
        previousStatusId: "planned-status",
        hasPersistentOverride: true,
      }),
    ).toEqual({ kind: "SKIPPED_BY_OVERRIDE" });
  });
});
