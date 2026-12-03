import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  permissions: vi.fn(),
  transaction: vi.fn(),
  lock: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: mocks.session }));
vi.mock("@/lib/permissions", () => ({ getEffectivePermissions: mocks.permissions }));
vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({ $transaction: mocks.transaction }) }));
vi.mock("@/lib/work-logs/journey-activities", async (original) => ({
  ...await original<typeof import("@/lib/work-logs/journey-activities")>(),
  lockJourney: mocks.lock,
}));

import { saveJourneyActivity } from "./journey-activities";

const input = {
  journeyId: "cjourney12345", activityId: "cactivity12345", title: "Trabajo QA",
  description: "Detalle QA", customerId: "customer", typeId: "type", priorityId: "priority", partNumber: "QA-1",
};

const workLog = {
  id: input.journeyId, userId: "technician", activeKey: "technician", countryId: "country", teamId: "team",
  startedAt: new Date("2026-11-30T10:00:00Z"), status: "IN_PROGRESS", legacySource: null,
};

describe("saveJourneyActivity", () => {
  const write = vi.fn();
  const update = vi.fn();
  const find = vi.fn();
  const get = vi.fn();
  const audit = vi.fn();
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.session.mockResolvedValue({ id: "technician" });
    mocks.lock.mockResolvedValue(workLog);
    mocks.permissions.mockResolvedValue({ can: () => true, sources: {} });
    const catalog = { findFirst: vi.fn().mockResolvedValue({ id: "id" }) };
    mocks.transaction.mockImplementation((callback) => callback({
      activity: { findUnique: find, create: write, updateMany: update, findUniqueOrThrow: get },
      customer: catalog, activityType: catalog, priority: catalog, activityStatus: catalog,
      auditLog: { create: audit },
    }));
    get.mockResolvedValue({ id: input.activityId, updatedAt: workLog.startedAt, journeyEvidence: [] });
    write.mockResolvedValue({ id: input.activityId, updatedAt: workLog.startedAt, journeyEvidence: [] });
    update.mockResolvedValue({ count: 1 });
  });

  it("uses the owner and territory of the locked journey and does not duplicate a retried draft", async () => {
    expect(await saveJourneyActivity(input)).toMatchObject({ ok: true });
    expect(write).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      id: input.activityId, journeyId: input.journeyId, assignedToId: "technician", countryId: "country", teamId: "team",
    }) }));
    find.mockResolvedValue({ journeyId: input.journeyId });
    expect(await saveJourneyActivity(input)).toMatchObject({ ok: true });
    expect(write).toHaveBeenCalledTimes(1);
    expect(audit).toHaveBeenCalledTimes(1);
  });

  it("edits the same activity and rejects editing an activity from another journey", async () => {
    find.mockResolvedValueOnce({ journeyId: input.journeyId, status: { code: "COMPLETED" } });
    expect(await saveJourneyActivity({ ...input, edit: true, expectedUpdatedAt: workLog.startedAt.toISOString() })).toMatchObject({ ok: true });
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: input.activityId, journeyId: input.journeyId, updatedAt: workLog.startedAt } }));
    find.mockResolvedValueOnce({ journeyId: "another" });
    expect(await saveJourneyActivity({ ...input, edit: true, expectedUpdatedAt: workLog.startedAt.toISOString() })).toEqual({ ok: false, reason: "CONFLICT" });
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("rejects a different actor, historical records, ended journeys and scoped DENY", async () => {
    mocks.lock.mockResolvedValueOnce({ ...workLog, userId: "other" });
    expect(await saveJourneyActivity(input)).toEqual({ ok: false, reason: "FORBIDDEN" });
    mocks.lock.mockResolvedValueOnce({ ...workLog, legacySource: "control_horario" });
    expect(await saveJourneyActivity(input)).toEqual({ ok: false, reason: "FORBIDDEN" });
    mocks.lock.mockResolvedValueOnce({ ...workLog, status: "COMPLETION_PENDING" });
    expect(await saveJourneyActivity(input)).toEqual({ ok: false, reason: "CONFLICT" });
    mocks.permissions.mockResolvedValueOnce({ can: () => true, sources: { "activity:create": { effect: "DENY" } } });
    expect(await saveJourneyActivity(input)).toEqual({ ok: false, reason: "FORBIDDEN" });
    expect(write).not.toHaveBeenCalled();
  });
});
