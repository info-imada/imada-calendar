import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const transaction = {
    $queryRaw: vi.fn(),
    user: { findUnique: vi.fn() },
    legacyIdentity: { findUnique: vi.fn() },
    country: { findUnique: vi.fn() },
    team: { findFirst: vi.fn() },
    activity: { findUnique: vi.fn(), update: vi.fn() },
    activityStatus: { findUnique: vi.fn() },
    activityReminder: { deleteMany: vi.fn(), createMany: vi.fn() },
    workLog: { findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
    controlHorarioWorkLogLink: { create: vi.fn(), findUnique: vi.fn() },
    customer: { findFirst: vi.fn() },
    customerLocation: { findFirst: vi.fn() },
    auditLog: { create: vi.fn() },
  };
  return {
    transaction,
    prisma: { $transaction: vi.fn(async (callback: (tx: typeof transaction) => unknown) => callback(transaction)) },
    getCurrentUser: vi.fn(),
    requirePermission: vi.fn(),
    getEffectivePermissions: vi.fn(),
    queueWorkLogNotification: vi.fn().mockResolvedValue([]),
    createWorkLogInAppNotification: vi.fn().mockResolvedValue(0),
    queueActivityNotification: vi.fn().mockResolvedValue([]),
    synchronizeActivityFromWorkLog: vi.fn().mockResolvedValue({
      statusChanged: false,
      hasPersistentOverride: false,
      notificationIds: [],
      createdById: null,
    }),
    revalidatePath: vi.fn(),
    getControlHorarioConfig: vi.fn(),
    assertControlHorarioTransactionCompatible: vi.fn(),
    assertControlHorarioWriteContract: vi.fn(),
    resolveControlHorarioIdentity: vi.fn(),
    resolveControlHorarioCustomer: vi.fn(),
    resolveControlHorarioLocation: vi.fn(),
    createControlHorarioWorkLog: vi.fn(),
    createPrismaControlHorarioExecutor: vi.fn(),
    readControlHorarioWorkLogForOwner: vi.fn(),
    updateControlHorarioWorkLog: vi.fn(),
    finishControlHorarioWorkLog: vi.fn(),
    completeControlHorarioWorkLog: vi.fn(),
  };
});

vi.mock("@/lib/auth", () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock("@/lib/permissions", () => ({ requirePermission: mocks.requirePermission, getEffectivePermissions: mocks.getEffectivePermissions }));
vi.mock("@/lib/prisma", () => ({ getPrisma: () => mocks.prisma }));
vi.mock("@/lib/notifications/work-log-notifications", () => ({
  queueWorkLogNotification: mocks.queueWorkLogNotification,
  createWorkLogInAppNotification: mocks.createWorkLogInAppNotification,
}));
vi.mock("@/lib/notifications/activity-notifications", () => ({ queueActivityNotification: mocks.queueActivityNotification }));
vi.mock("@/lib/activities/work-log-activity-sync", () => ({ synchronizeActivityFromWorkLog: mocks.synchronizeActivityFromWorkLog }));
vi.mock("@/lib/control-horario/connection", () => ({
  getControlHorarioConfig: mocks.getControlHorarioConfig,
  assertControlHorarioTransactionCompatible: mocks.assertControlHorarioTransactionCompatible,
}));
vi.mock("@/lib/control-horario/schema-guard", () => ({ assertControlHorarioWriteContract: mocks.assertControlHorarioWriteContract }));
vi.mock("@/lib/control-horario/identity-resolver", () => ({ resolveControlHorarioIdentity: mocks.resolveControlHorarioIdentity }));
vi.mock("@/lib/control-horario/customer-resolver", () => ({
  resolveControlHorarioCustomer: mocks.resolveControlHorarioCustomer,
  resolveControlHorarioLocation: mocks.resolveControlHorarioLocation,
}));
vi.mock("@/lib/control-horario/work-log-writer", () => ({
  createControlHorarioWorkLog: mocks.createControlHorarioWorkLog,
  createPrismaControlHorarioExecutor: mocks.createPrismaControlHorarioExecutor,
  readControlHorarioWorkLogForOwner: mocks.readControlHorarioWorkLogForOwner,
  updateControlHorarioWorkLog: mocks.updateControlHorarioWorkLog,
  finishControlHorarioWorkLog: mocks.finishControlHorarioWorkLog,
  completeControlHorarioWorkLog: mocks.completeControlHorarioWorkLog,
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

import {
  cancelWorkLog,
  completeWorkLog,
  finishWorkLog,
  saveWorkLogDraft,
  startWorkLog,
  unlinkWorkLog,
} from "@/app/actions/work-logs";

const user = { accessStatus: "ACTIVE", credentialAuthority: "NATIVE", legacyIdentity: null, id: "cmrl0x4sa000980o3h9q67awx", timezone: "America/Panama" };
const countryId = "cmrl0x4sa000280o3h9q67aaa";
const teamId = "cmrl0x4sa001480o3h9q67aaa";
const workLogId = "cmrl0x4sa001480o3h9q67aab";
const activityId = "cmrl0x4sa001480o3h9q67aac";

describe("work log lifecycle actions", () => {
  beforeEach(() => {
    vi.stubEnv("CONTROL_HORARIO_WORK_LOG_WRITES_ENABLED", "false");
    vi.clearAllMocks();
    mocks.getCurrentUser.mockResolvedValue(user);
    mocks.transaction.user.findUnique.mockResolvedValue(user);
    mocks.getControlHorarioConfig.mockReturnValue({ writesEnabled: false, databaseUrl: "" });
    mocks.requirePermission.mockResolvedValue(undefined);
    mocks.getEffectivePermissions.mockResolvedValue({ can: (key: string) => ["worklog:create", "activity:read"].includes(key) });
    mocks.transaction.legacyIdentity.findUnique.mockResolvedValue(null);
    mocks.transaction.country.findUnique.mockResolvedValue({ id: countryId });
    mocks.transaction.team.findFirst.mockResolvedValue({ id: teamId });
    mocks.transaction.workLog.findFirst.mockResolvedValue(null);
    mocks.transaction.activity.findUnique.mockResolvedValue({
      id: activityId,
      countryId,
      teamId,
      customerId: null,
      partNumber: null,
      statusId: "planned-status",
      status: { code: "PLANNED" },
      workLog: null,
    });
    mocks.transaction.workLog.create.mockResolvedValue({ id: workLogId, status: "IN_PROGRESS", activityId });
    mocks.transaction.auditLog.create.mockResolvedValue({ id: "audit-1" });
    mocks.transaction.controlHorarioWorkLogLink.create.mockResolvedValue({ id: "link-1" });
    mocks.transaction.controlHorarioWorkLogLink.findUnique.mockResolvedValue({
      activityId,
      activity: { countryId, teamId },
    });
    mocks.createPrismaControlHorarioExecutor.mockReturnValue({});
    mocks.resolveControlHorarioIdentity.mockResolvedValue({ legacyUserId: 42n, legacyEmail: "it1@example.com" });
    mocks.resolveControlHorarioCustomer.mockResolvedValue({ legacyCustomerId: 71n });
    mocks.resolveControlHorarioLocation.mockResolvedValue({ legacyLocationId: 72n });
    mocks.readControlHorarioWorkLogForOwner.mockResolvedValue({
      workLogId: 901n,
      legacyUserId: 42n,
      legacyCustomerId: 71n,
      legacyLocationId: 72n,
      workDate: "2026-09-24",
      timezone: "America/Panama",
      startedAt: new Date(Date.now() - 61_000),
      endedAt: null,
      durationMinutes: null,
      status: "in_progress",
      activeKey: "user:42",
      draftNotifiedAt: null,
      machineReference: null,
      location: null,
      description: null,
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it("starts a Calendar-owned journey without inventing an activity", async () => {
    mocks.transaction.workLog.create.mockResolvedValue({ id: workLogId, status: "IN_PROGRESS", activityId: null });
    await expect(startWorkLog({ countryId, teamId })).resolves.toMatchObject({ success: true, activityId: null });
    expect(mocks.transaction.team.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: teamId, countryId } }));
    expect(mocks.transaction.workLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ activityId: null, countryId, teamId, activeKey: user.id }),
    }));
    expect(mocks.synchronizeActivityFromWorkLog).not.toHaveBeenCalled();
  });

  it.each([
    ["America/Panama", "2026-12-01"],
    ["Europe/Madrid", "2026-12-02"],
  ])("uses the stored %s profile, the server clock and the local civil date", async (timezone, workDate) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const instant = new Date("2026-12-02T02:30:00Z");
    vi.setSystemTime(instant);
    mocks.transaction.user.findUnique.mockResolvedValue({ ...user, timezone });
    await expect(startWorkLog({ countryId })).resolves.toMatchObject({ success: true });
    expect(mocks.transaction.workLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ timezone, startedAt: instant, workDate: new Date(workDate) }),
    }));
  });

  it("rejects an independent start outside the actor's effective territory", async () => {
    mocks.getEffectivePermissions.mockResolvedValue({ can: () => false });
    await expect(startWorkLog({ countryId })).resolves.toMatchObject({ success: false, errorCode: "FORBIDDEN" });
    expect(mocks.transaction.workLog.create).not.toHaveBeenCalled();
  });

  it("uses the authenticated server time and creates one active jornada", async () => {
    const result = await startWorkLog({ activityId });

    expect(result).toMatchObject({ success: true, workLogId, status: "IN_PROGRESS", activityId });
    expect(mocks.transaction.workLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        userId: user.id,
        countryId,
        teamId,
        status: "IN_PROGRESS",
        activeKey: user.id,
      }),
    }));
    expect(mocks.transaction.auditLog.create).toHaveBeenCalled();
  });

  it.each([true, false])("starts a native journey for a historical user with legacy writes set to %s", async (writesEnabled) => {
    const historical = { ...user, credentialAuthority: "CONTROL_HORARIO", legacyIdentity: { source: "control_horario" } };
    mocks.getCurrentUser.mockResolvedValue(historical);
    mocks.transaction.user.findUnique.mockResolvedValue(historical);
    mocks.getControlHorarioConfig.mockReturnValue({ writesEnabled });
    await expect(startWorkLog({ activityId })).resolves.toMatchObject({ success: true, workLogId, activityId });
    expect(mocks.transaction.workLog.create).toHaveBeenCalled();
    expect(mocks.createControlHorarioWorkLog).not.toHaveBeenCalled();
    expect(mocks.transaction.controlHorarioWorkLogLink.create).not.toHaveBeenCalled();
  });

  it("starts a migrated account in IMADA even when shared writes are enabled", async () => {
    const migrated = { ...user, accessStatus: "ACTIVE", credentialAuthority: "IMADA_MIGRATED" };
    mocks.getCurrentUser.mockResolvedValue(migrated);
    mocks.transaction.user.findUnique.mockResolvedValue(migrated);
    mocks.transaction.legacyIdentity.findUnique.mockResolvedValue({ source: "control_horario" });
    mocks.getControlHorarioConfig.mockReturnValue({ writesEnabled: true });
    await expect(startWorkLog({ activityId })).resolves.toMatchObject({ success: true, workLogId });
    expect(mocks.createControlHorarioWorkLog).not.toHaveBeenCalled();
  });

  it("allows enough time for an atomic remote start and its outbox write", async () => {
    await startWorkLog({ activityId });

    expect(mocks.prisma.$transaction).toHaveBeenCalledWith(
      expect.any(Function),
      expect.objectContaining({ maxWait: 10_000, timeout: 20_000 }),
    );
  });

  it("rejects a second active jornada as a conflict", async () => {
    mocks.transaction.workLog.findFirst.mockResolvedValue({ id: "already-active" });

    await expect(startWorkLog({ activityId })).resolves.toMatchObject({ success: false, errorCode: "CONFLICT" });
  });

  it.each([{ activityId }, { countryId }])("revalidates a suspended account before starting", async (input) => {
    mocks.transaction.user.findUnique.mockResolvedValue({ ...user, accessStatus: "SUSPENDED" });
    await expect(startWorkLog(input)).resolves.toMatchObject({ success: false, errorCode: "FORBIDDEN" });
    expect(mocks.transaction.workLog.create).not.toHaveBeenCalled();
  });

  it("copies context and synchronizes the linked activity when the jornada begins", async () => {
    mocks.transaction.activity.findUnique.mockResolvedValue({
      id: activityId,
      countryId,
      teamId,
      customerId: "cmrl0x4sa001480o3h9q67aad",
      partNumber: "IMADA-12345",
      statusId: "planned-status",
      status: { code: "PLANNED" },
      workLog: null,
    });
    mocks.transaction.workLog.create.mockResolvedValue({
      id: workLogId,
      status: "IN_PROGRESS",
      activityId,
    });

    await expect(startWorkLog({ activityId })).resolves.toMatchObject({
      success: true,
      activityId,
    });

    expect(mocks.transaction.workLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        activityStatusBeforeStartId: "planned-status",
        customerId: "cmrl0x4sa001480o3h9q67aad",
        machineReference: "IMADA-12345",
      }),
    }));
    expect(mocks.synchronizeActivityFromWorkLog).toHaveBeenCalledWith(expect.objectContaining({
      activityId,
      workLogId,
      workLogStatus: "IN_PROGRESS",
    }));
  });

  it("freezes the server end time and calculates duration", async () => {
    mocks.transaction.workLog.findUnique.mockResolvedValue({
      id: workLogId,
      userId: user.id,
      countryId,
      teamId,
      status: "IN_PROGRESS",
      startedAt: new Date(Date.now() - 61_000),
      activeKey: user.id,
      activityId: null,
    });
    mocks.transaction.workLog.update.mockResolvedValue({ id: workLogId, status: "COMPLETION_PENDING", durationMinutes: 1, activityId: null });

    const result = await finishWorkLog({ workLogId });

    expect(result).toMatchObject({ success: true, status: "COMPLETION_PENDING", durationMinutes: 1 });
    expect(mocks.transaction.workLog.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: "COMPLETION_PENDING", activeKey: user.id }),
    }));
  });

  it.each(["2026-03-29", "2026-10-25"])("finishes by elapsed UTC time across the Madrid transition on %s", async (day) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const endedAt = new Date(`${day}T01:30:00Z`);
    vi.setSystemTime(endedAt);
    mocks.transaction.workLog.findUnique.mockResolvedValue({
      id: workLogId, userId: user.id, countryId, teamId, activeKey: user.id,
      status: "IN_PROGRESS", timezone: "Europe/Madrid", activityId: null,
      startedAt: new Date(`${day}T00:30:00Z`),
    });
    mocks.transaction.workLog.update.mockResolvedValue({ id: workLogId, status: "COMPLETION_PENDING", durationMinutes: 60, activityId: null });
    await expect(finishWorkLog({ workLogId })).resolves.toMatchObject({ success: true, durationMinutes: 60 });
    expect(mocks.transaction.workLog.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ endedAt, durationMinutes: 60 }),
    }));
    expect(mocks.transaction.workLog.update.mock.calls[0][0].data).not.toHaveProperty("timezone");
  });

  it("uses one linked Control Horario row for save, finish, and complete when shared writes are enabled", async () => {
    mocks.getControlHorarioConfig.mockReturnValue({ writesEnabled: true, databaseUrl: "mysql://shared.example/control" });
    mocks.transaction.customer.findFirst.mockResolvedValue({ id: "cmrl0x4sa001480o3h9q67aad" });
    mocks.transaction.customerLocation.findFirst.mockResolvedValue({ id: "cmrl0x4sa001480o3h9q67aae" });
    const sharedId = "901";

    await expect(saveWorkLogDraft({
      workLogId: sharedId,
      customerId: "cmrl0x4sa001480o3h9q67aad",
      customerLocationId: "cmrl0x4sa001480o3h9q67aae",
      machineReference: "PRUEBA-901",
      location: "FINCA",
      description: "PRUEBA CONTROLADA — borrador",
      attachmentIds: [],
    })).resolves.toMatchObject({ success: true, workLogId: sharedId, status: "IN_PROGRESS" });

    mocks.readControlHorarioWorkLogForOwner.mockResolvedValueOnce({
      workLogId: 901n,
      legacyUserId: 42n,
      legacyCustomerId: 71n,
      legacyLocationId: 72n,
      workDate: "2026-09-24",
      timezone: "America/Panama",
      status: "in_progress",
      activeKey: "user:42",
      startedAt: new Date(Date.now() - 61_000),
      durationMinutes: null,
      endedAt: null,
      draftNotifiedAt: new Date(),
      machineReference: "PRUEBA-901",
      location: "FINCA",
      description: "PRUEBA CONTROLADA — borrador",
    });
    await expect(finishWorkLog({ workLogId: sharedId })).resolves.toMatchObject({
      success: true, workLogId: sharedId, status: "COMPLETION_PENDING",
    });

    mocks.readControlHorarioWorkLogForOwner.mockResolvedValueOnce({
      workLogId: 901n,
      legacyUserId: 42n,
      legacyCustomerId: 71n,
      legacyLocationId: 72n,
      workDate: "2026-09-24",
      timezone: "America/Panama",
      startedAt: new Date(Date.now() - 61_000),
      endedAt: new Date(),
      durationMinutes: 1,
      status: "completion_pending",
      activeKey: "user:42",
      draftNotifiedAt: new Date(),
      machineReference: "PRUEBA-901",
      location: "FINCA",
      description: "PRUEBA CONTROLADA — borrador",
    });
    await expect(completeWorkLog({
      workLogId: sharedId,
      customerId: "cmrl0x4sa001480o3h9q67aad",
      customerLocationId: "cmrl0x4sa001480o3h9q67aae",
      machineReference: "PRUEBA-901",
      location: "FINCA",
      description: "PRUEBA CONTROLADA — completada",
      attachmentIds: [],
    })).resolves.toMatchObject({ success: true, workLogId: sharedId, status: "COMPLETED" });

    expect(mocks.transaction.workLog.create).not.toHaveBeenCalled();
    expect(mocks.updateControlHorarioWorkLog).toHaveBeenCalledTimes(1);
    expect(mocks.finishControlHorarioWorkLog).toHaveBeenCalledTimes(1);
    expect(mocks.completeControlHorarioWorkLog).toHaveBeenCalledTimes(1);
    expect(mocks.queueWorkLogNotification).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ kind: "WORK_LOG_DRAFT" }),
    );
    expect(mocks.queueWorkLogNotification).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        kind: "WORK_LOG_COMPLETED",
        sharedWorkLog: expect.objectContaining({ source: "CONTROL_HORARIO", id: sharedId }),
      }),
    );
  });

  it("routes an already-linked numeric work log to the shared writer with new shared starts disabled", async () => {
    const sharedId = "901";

    await expect(saveWorkLogDraft({
      workLogId: sharedId,
      description: "progreso",
      attachmentIds: [],
    })).resolves.toMatchObject({
      success: true,
      workLogId: sharedId,
    });

    expect(mocks.assertControlHorarioTransactionCompatible).toHaveBeenCalled();
    expect(mocks.updateControlHorarioWorkLog).toHaveBeenCalledTimes(1);
    expect(mocks.transaction.workLog.findUnique).not.toHaveBeenCalled();
  });

  it("does not treat a numeric client ID as a Calendar ID when no shared bridge exists", async () => {
    mocks.transaction.controlHorarioWorkLogLink.findUnique.mockResolvedValue(null);

    await expect(saveWorkLogDraft({
      workLogId: "71",
      description: "progreso",
      attachmentIds: [],
    })).resolves.toMatchObject({ success: false, errorCode: "NOT_FOUND" });

    expect(mocks.transaction.workLog.findUnique).not.toHaveBeenCalled();
    expect(mocks.transaction.workLog.update).not.toHaveBeenCalled();
  });

  it("continues an owned row without an activity only with explicit source and global permission", async () => {
    mocks.transaction.controlHorarioWorkLogLink.findUnique.mockResolvedValue(null);
    await expect(finishWorkLog({ source: "CONTROL_HORARIO", workLogId: "901" }))
      .resolves.toMatchObject({ success: true, activityId: null, status: "COMPLETION_PENDING" });
    expect(mocks.requirePermission).toHaveBeenCalledWith(user.id, "worklog:finish", undefined);
    expect(mocks.readControlHorarioWorkLogForOwner).toHaveBeenCalledWith(
      expect.anything(), { workLogId: 901n, legacyUserId: 42n },
    );
    expect(mocks.synchronizeActivityFromWorkLog).not.toHaveBeenCalled();
    expect(mocks.transaction.workLog.update).not.toHaveBeenCalled();

    mocks.readControlHorarioWorkLogForOwner.mockResolvedValue(null);
    await expect(finishWorkLog({ source: "CONTROL_HORARIO", workLogId: "902" }))
      .resolves.toMatchObject({ success: false, errorCode: "NOT_FOUND" });
    expect(mocks.finishControlHorarioWorkLog).toHaveBeenCalledTimes(1);
  });

  it("keeps save, finish, and complete on the same shared row after shared starts are disabled", async () => {
    const sharedId = "901";
    mocks.transaction.customer.findFirst.mockResolvedValue({ id: "cmrl0x4sa001480o3h9q67aad" });
    mocks.transaction.customerLocation.findFirst.mockResolvedValue({ id: "cmrl0x4sa001480o3h9q67aae" });

    await expect(saveWorkLogDraft({
      workLogId: sharedId,
      description: "guardado",
      attachmentIds: [],
    })).resolves.toMatchObject({ success: true, workLogId: sharedId });

    mocks.readControlHorarioWorkLogForOwner.mockResolvedValueOnce({
      workLogId: 901n, legacyUserId: 42n, legacyCustomerId: 71n, legacyLocationId: 72n,
      workDate: "2026-09-24", timezone: "America/Panama", startedAt: new Date(Date.now() - 60_000),
      endedAt: null, durationMinutes: null, completedAt: null, status: "in_progress",
      activeKey: "user:42", draftNotifiedAt: null, machineReference: null, location: null, description: null,
    });
    await expect(finishWorkLog({ workLogId: sharedId }))
      .resolves.toMatchObject({ success: true, workLogId: sharedId, status: "COMPLETION_PENDING" });

    mocks.readControlHorarioWorkLogForOwner.mockResolvedValueOnce({
      workLogId: 901n, legacyUserId: 42n, legacyCustomerId: 71n, legacyLocationId: 72n,
      workDate: "2026-09-24", timezone: "America/Panama", startedAt: new Date(Date.now() - 60_000),
      endedAt: new Date(), durationMinutes: 1, completedAt: null, status: "completion_pending",
      activeKey: "user:42", draftNotifiedAt: null, machineReference: null, location: null, description: null,
    });
    await expect(completeWorkLog({
      workLogId: sharedId,
      customerId: "cmrl0x4sa001480o3h9q67aad",
      customerLocationId: "cmrl0x4sa001480o3h9q67aae",
      machineReference: "IMADA-901",
      description: "completado",
      attachmentIds: [],
    })).resolves.toMatchObject({ success: true, workLogId: sharedId, status: "COMPLETED" });

    expect(mocks.assertControlHorarioTransactionCompatible).toHaveBeenCalledTimes(3);
    expect(mocks.updateControlHorarioWorkLog).toHaveBeenCalledTimes(1);
    expect(mocks.finishControlHorarioWorkLog).toHaveBeenCalledTimes(1);
    expect(mocks.completeControlHorarioWorkLog).toHaveBeenCalledTimes(1);
    expect(mocks.transaction.workLog.create).not.toHaveBeenCalled();
    expect(mocks.transaction.workLog.update).not.toHaveBeenCalled();
  });

  it("does not reach the database when completion fields are missing", async () => {
    const result = await completeWorkLog({ workLogId, attachmentIds: [] } as never);

    expect(result).toMatchObject({ success: false, errorCode: "VALIDATION" });
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
  });

  it("cancels a non-completed jornada, releases the active lock and restores its linked activity", async () => {
    mocks.transaction.workLog.findUnique.mockResolvedValue({
      id: workLogId,
      userId: user.id,
      countryId,
      teamId,
      status: "IN_PROGRESS",
      startedAt: new Date("2026-09-03T12:00:00.000Z"),
      activeKey: user.id,
      activityId: "cmrl0x4sa001480o3h9q67aac",
      activityStatusBeforeStartId: "planned-status",
      timezone: "America/Panama",
      endedAt: null,
      startResetUsedAt: null,
      draftNotifiedAt: null,
      cancelledAt: null,
    });
    mocks.transaction.activity.findUnique.mockResolvedValue({
      id: "cmrl0x4sa001480o3h9q67aac",
      workLogStatusOverrideAt: null,
      startsAt: new Date("2026-09-03T12:00:00.000Z"),
    });
    mocks.transaction.workLog.update.mockResolvedValue({
      id: workLogId,
      status: "CANCELLED",
      activityId: null,
    });

    await expect(cancelWorkLog({ workLogId, reason: "Registro iniciado por error" })).resolves.toMatchObject({
      success: true,
      status: "CANCELLED",
      activityId: null,
    });

    expect(mocks.transaction.workLog.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: "CANCELLED", activeKey: null, activityId: null }),
    }));
    expect(mocks.transaction.activity.update).toHaveBeenCalledWith({
      where: { id: "cmrl0x4sa001480o3h9q67aac" },
      data: { statusId: "planned-status" },
    });
  });

  it("allows the owner to detach an unfinished jornada without discarding its evidence", async () => {
    mocks.transaction.workLog.findUnique.mockResolvedValue({
      id: workLogId,
      userId: user.id,
      countryId,
      teamId,
      status: "IN_PROGRESS",
      startedAt: new Date("2026-09-03T12:00:00.000Z"),
      activeKey: user.id,
      activityId: "cmrl0x4sa001480o3h9q67aac",
      activityStatusBeforeStartId: "planned-status",
      timezone: "America/Panama",
      endedAt: null,
      startResetUsedAt: null,
      draftNotifiedAt: null,
      cancelledAt: null,
    });
    mocks.transaction.activity.findUnique.mockResolvedValue({
      id: "cmrl0x4sa001480o3h9q67aac",
      workLogStatusOverrideAt: null,
    });
    mocks.transaction.workLog.update.mockResolvedValue({
      id: workLogId,
      status: "IN_PROGRESS",
      activityId: null,
    });

    await expect(unlinkWorkLog({ workLogId })).resolves.toMatchObject({
      success: true,
      status: "IN_PROGRESS",
      activityId: null,
    });

    expect(mocks.transaction.workLog.update).toHaveBeenCalledWith({
      where: { id: workLogId },
      data: { activityId: null },
      select: { id: true, status: true, activityId: true },
    });
  });
});
