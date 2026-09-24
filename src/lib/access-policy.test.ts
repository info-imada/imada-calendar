import { AccessStatus } from "@prisma/client";
import { describe, expect, it } from "vitest";

import { getAccessDecision } from "@/lib/access-policy";

describe("getAccessDecision", () => {
  it.each([
    [AccessStatus.SUSPENDED, true, "DENIED"],
    [AccessStatus.PENDING, true, "PENDING"],
    [AccessStatus.ACTIVE, false, "PENDING"],
    [AccessStatus.ACTIVE, true, "ACTIVE"],
  ] as const)("maps persisted access state safely", (accessStatus, hasRoleAssignment, expected) => {
    expect(getAccessDecision(accessStatus, hasRoleAssignment)).toBe(expected);
  });
});
