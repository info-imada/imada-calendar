export type SynchronizableWorkLogStatus =
  | "IN_PROGRESS"
  | "COMPLETION_PENDING"
  | "COMPLETED"
  | "CANCELLED";

type ActivityStatusSyncDecision =
  | { kind: "UPDATE"; nextStatusCode: "IN_PROGRESS" | "COMPLETED" }
  | { kind: "NOOP" }
  | {
      kind: "SKIPPED_BY_OVERRIDE";
      expectedStatusCode: "IN_PROGRESS" | "COMPLETED";
    };

type ActivityStatusRestoreDecision =
  | { kind: "RESTORE"; statusId: string }
  | { kind: "NOOP" }
  | { kind: "SKIPPED_BY_OVERRIDE" };

function expectedActivityStatusCode(
  workLogStatus: SynchronizableWorkLogStatus,
): "IN_PROGRESS" | "COMPLETED" | null {
  if (
    workLogStatus === "IN_PROGRESS" ||
    workLogStatus === "COMPLETION_PENDING"
  ) {
    return "IN_PROGRESS";
  }

  if (workLogStatus === "COMPLETED") return "COMPLETED";

  return null;
}

/**
 * Decides an automatic WorkLog → Activity transition without mutating state.
 * A persistent administrator override is a gate, not a visual hint: it always
 * blocks this automatic transition, including when both statuses currently match.
 */
export function getActivityStatusSyncDecision(input: {
  activityStatusCode: string;
  workLogStatus: SynchronizableWorkLogStatus;
  hasPersistentOverride: boolean;
}): ActivityStatusSyncDecision {
  const expectedStatusCode = expectedActivityStatusCode(input.workLogStatus);
  if (!expectedStatusCode) return { kind: "NOOP" };

  if (input.hasPersistentOverride) {
    return { kind: "SKIPPED_BY_OVERRIDE", expectedStatusCode };
  }

  if (input.activityStatusCode === expectedStatusCode) return { kind: "NOOP" };

  return { kind: "UPDATE", nextStatusCode: expectedStatusCode };
}

export function getActivityStatusRestoreDecision(input: {
  previousStatusId: string | null;
  hasPersistentOverride: boolean;
}): ActivityStatusRestoreDecision {
  if (input.hasPersistentOverride) return { kind: "SKIPPED_BY_OVERRIDE" };
  if (!input.previousStatusId) return { kind: "NOOP" };

  return { kind: "RESTORE", statusId: input.previousStatusId };
}
