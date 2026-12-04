import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { CredentialsConfig } from "next-auth/providers/credentials";

import { reconcileHistoricalIdentity, reconcileNativeCredentialAuthority } from "@/app/actions/authorization";
import { saveJourneyActivity } from "@/app/actions/journey-activities";
import { activateLegacyAccount } from "@/app/actions/legacy-activation";
import { cancelWorkLog, completeWorkLog, finishWorkLog, resetWorkLogStart, saveWorkLogDraft, startWorkLog } from "@/app/actions/work-logs";
import { createAuthOptions } from "@/lib/auth";
import { readCalendarPeriod } from "@/lib/activities/read-model";
import { classifyVerifiedNativeAccount } from "@/lib/credential-authority/reconcile";
import { createControlHorarioWorkLog, createPrismaControlHorarioExecutor } from "@/lib/control-horario/work-log-writer";
import { changeHistoricalPassword, hashHistoricalPassword, issueHistoricalRecovery, redeemHistoricalRecovery } from "@/lib/legacy-control-horario/password-management";
import { closeLegacyReaderForTests } from "@/lib/legacy-control-horario/reader";
import { getEffectivePermissions } from "@/lib/permissions";
import { getPrisma } from "@/lib/prisma";
import { getWorkDate } from "@/lib/work-logs/time";
import { getWorkLogHistoryModel } from "@/lib/work-logs/read-model";

const mocked = vi.hoisted(() => ({ getServerSession: vi.fn() }));
vi.mock("next-auth", async (original) => ({ ...await original<typeof import("next-auth")>(), getServerSession: mocked.getServerSession }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/notifications/dispatcher", () => ({ dispatchNotificationIds: vi.fn().mockResolvedValue({}) }));

const fixtureUrl = "mysql://fixture:fixture@127.0.0.1:33317/imada_qa_disposable";
const enabled = process.env.IMADA_ISOLATED_QA === "1";
const password = "Isolated-fixture-12345";
const changedPassword = "Isolated-replacement-12345";

function authorize() {
  const provider = createAuthOptions().providers.find(({ type }) => type === "credentials") as CredentialsConfig & {
    options: { authorize: CredentialsConfig["authorize"] };
  };
  return (email: string, value: string) => provider.options.authorize({ email, password: value }, {});
}

describe.skipIf(!enabled)("disposable MariaDB with synthetic Laravel contract", () => {
  const run = randomUUID().slice(0, 12);
  const email = `controlled-${run}@example.invalid`;
  const nativeEmail = `native-${run}@example.invalid`;
  let prisma: ReturnType<typeof getPrisma>;
  let userId: string;
  let legacyId: bigint;
  let activities: { id: string }[];
  let customerId: string;
  let nativeId: string;

  beforeAll(async () => {
    for (const name of ["DATABASE_URL", "DIRECT_DATABASE_URL", "CONTROL_HORARIO_DATABASE_URL", "LEGACY_DATABASE_URL"]) {
      if (process.env[name] !== fixtureUrl) throw new Error("Refusing to use a non-fixture database");
    }
    prisma = getPrisma();
    const markers = await prisma.$queryRaw<{ marker: string }[]>`
      SELECT marker FROM imada_isolated_fixture WHERE marker = 'calendar-isolated-qa-v1' AND DATABASE() = 'imada_qa_disposable'
    `;
    expect(markers).toEqual([{ marker: "calendar-isolated-qa-v1" }]);
    const hash = await hashHistoricalPassword(password);
    await prisma.$executeRaw`INSERT INTO users (name,email,password,must_change_password) VALUES ('Synthetic Technician', ${email}, ${hash}, 1)`;
    const [legacy] = await prisma.$queryRaw<{ id: bigint }[]>`SELECT id FROM users WHERE email = ${email}`;
    legacyId = legacy.id;

    expect(await activateLegacyAccount({ email, password })).toEqual({ success: true });
    const linked = await prisma.user.findUniqueOrThrow({ where: { email }, include: { legacyIdentity: true, credential: true } });
    expect(linked.credential).toBeNull();
    expect(linked.legacyIdentity?.legacyUserId).toBe(String(legacyId));
    expect(linked.credentialAuthority).toBe("CONTROL_HORARIO");
    expect(linked.accessStatus).toBe("PENDING");
    userId = linked.id;
    const native = await prisma.user.create({ data: {
      email: nativeEmail, name: "Synthetic Native", credentialAuthority: "NATIVE", accessStatus: "ACTIVE",
      credential: { create: { passwordHash: hash, mustChangePassword: false } },
    } });
    nativeId = native.id;
    const role = await prisma.role.findUniqueOrThrow({ where: { key: "TECNICO" } });
    await prisma.userRoleAssignment.createMany({ data: [userId, nativeId].map((id) => ({
      userId: id, roleId: role.id, scopeType: "GLOBAL", scopeKey: "GLOBAL", createdById: id,
    })) });
    await prisma.user.update({ where: { id: userId }, data: { accessStatus: "ACTIVE" } });
    const [country, type, status, priority] = await Promise.all([
      prisma.country.findFirstOrThrow(), prisma.activityType.findFirstOrThrow(),
      prisma.activityStatus.findUniqueOrThrow({ where: { code: "PLANNED" } }), prisma.priority.findFirstOrThrow(),
    ]);
    const contactId = 90_071_992_547_409_930n + legacyId;
    await prisma.$executeRaw`INSERT INTO contacts (id,name) VALUES (${contactId}, 'Synthetic customer')`;
    customerId = (await prisma.customer.create({ data: {
      name: `Synthetic ${run}`, legacyId: String(contactId), legacySource: "control_horario",
    } })).id;
    activities = await Promise.all([1, 2, 3].map((index) => prisma.activity.create({ data: {
      title: `Synthetic ${index} ${run}`, startsAt: new Date(), endsAt: new Date(Date.now() + 3_600_000),
      countryId: country.id, typeId: type.id, statusId: status.id, priorityId: priority.id,
      assignedToId: userId, createdById: userId, customerId,
    } })));
    mocked.getServerSession.mockResolvedValue({ user: { id: userId, accessDecision: "ACTIVE" } });
  }, 30_000);

  afterAll(async () => {
    vi.unstubAllEnvs();
    if (!prisma) return;
    await closeLegacyReaderForTests();
    await prisma.$disconnect();
  });

  it("authenticates linked and native users and revokes sessions after rotation, expiry and unlink", async () => {
    vi.stubEnv("CONTROL_HORARIO_PASSWORD_WRITE_CONTRACT", "");
    await expect(changeHistoricalPassword(userId, email, password, changedPassword)).rejects.toThrow("PASSWORD_WRITES_DISABLED");
    const login = authorize();
    await expect(login(email, "incorrect")).resolves.toBeNull();
    await expect(login(nativeEmail, password)).resolves.toMatchObject({ id: nativeId });
    const old = await login(email, password);
    expect(old).toMatchObject({ id: userId, mustChangePassword: true });
    const callback = createAuthOptions().callbacks!.jwt!;
    const token = { sub: userId, credentialBinding: old?.credentialBinding };
    const evaluate = () => callback({ token: { ...token } } as Parameters<typeof callback>[0]);
    await expect(evaluate()).resolves.toMatchObject({ accessDecision: "ACTIVE" });

    vi.stubEnv("CONTROL_HORARIO_PASSWORD_WRITE_CONTRACT", "laravel-bcrypt-2y-cost12");
    await expect(changeHistoricalPassword(userId, email, "incorrect", changedPassword)).resolves.toBe(false);
    await expect(changeHistoricalPassword(userId, email, password, changedPassword)).resolves.toBe(true);
    await expect(login(email, password)).resolves.toBeNull();
    await expect(login(email, changedPassword)).resolves.toMatchObject({ id: userId, mustChangePassword: false });
    await expect(evaluate()).resolves.toMatchObject({ accessDecision: "DENIED" });

    const expired = await issueHistoricalRecovery(email);
    expect(expired).not.toBeNull();
    await expect(issueHistoricalRecovery(email)).resolves.toBeNull();
    await prisma.passwordRecovery.update({
      where: { userId }, data: { expiresAt: new Date(0), issuedAt: new Date(0) },
    });
    await expect(redeemHistoricalRecovery(expired!.token, password)).resolves.toBe(false);
    const recovery = await issueHistoricalRecovery(email);
    expect(recovery).not.toBeNull();
    const grant = await prisma.passwordRecovery.findUniqueOrThrow({ where: { userId } });
    expect(grant.tokenDigest).toMatch(/^[0-9a-f]{64}$/);
    expect(grant.tokenDigest).not.toContain(recovery!.token);
    const redemption = await Promise.all([
      redeemHistoricalRecovery(recovery!.token, password), redeemHistoricalRecovery(recovery!.token, password),
    ]);
    expect(redemption.sort()).toEqual([false, true]);
    await expect(login(email, changedPassword)).resolves.toBeNull();
    await expect(login(email, password)).resolves.toMatchObject({ id: userId });

    await prisma.$executeRaw`UPDATE users SET is_active = 0 WHERE id = ${legacyId}`;
    await expect(login(email, password)).resolves.toBeNull();
    await prisma.$executeRaw`UPDATE users SET is_active = 1 WHERE id = ${legacyId}`;
  }, 30_000);

  it("resolves direct registration securely and transfers the known fields from a planned task", async () => {
    const planned = await prisma.activity.findUniqueOrThrow({ where: { id: activities[0].id } });
    const plannedLocation = await prisma.customerLocation.create({
      data: { customerId, name: `Taller ${run}`, isActive: true },
    });
    const activity = await prisma.activity.create({
      data: {
        title: `Registro agendado ${run}`, description: "Inspección prevista",
        startsAt: new Date(Date.now() + 3_600_000), endsAt: new Date(Date.now() + 7_200_000),
        countryId: planned.countryId, typeId: planned.typeId,
        statusId: planned.statusId, priorityId: planned.priorityId,
        customerId, customerLocationId: plannedLocation.id,
        machineReference: "SERIE-QA-23", partNumber: "PARTE-QA-11",
        assignedToId: nativeId, createdById: userId,
      },
    });
    try {
      await expect(startWorkLog({ activityId: activity.id })).resolves.toMatchObject({ success: false, errorCode: "FORBIDDEN" });
      mocked.getServerSession.mockResolvedValue({ user: { id: nativeId, accessDecision: "ACTIVE" } });
      await prisma.user.update({ where: { id: nativeId }, data: { defaultWorkScope: "COUNTRY:missing" } });
      await expect(startWorkLog({})).resolves.toMatchObject({ success: false, errorCode: "WORK_CONTEXT_REQUIRED" });
      await prisma.user.update({ where: { id: nativeId }, data: { defaultWorkScope: `COUNTRY:${planned.countryId}` } });
      const direct = await startWorkLog({});
      expect(direct).toMatchObject({ success: true, activityId: null });
      if (!direct.success) throw new Error("Unable to create the direct fixture");
      await prisma.workLog.update({ where: { id: direct.workLogId }, data: { status: "CANCELLED", activeKey: null } });

      const before = Date.now();
      const linked = await startWorkLog({ activityId: activity.id });
      expect(linked).toMatchObject({ success: true, activityId: activity.id });
      if (!linked.success) throw new Error("Unable to start the planned fixture");
      const record = await prisma.workLog.findUniqueOrThrow({ where: { id: linked.workLogId } });
      expect(record).toMatchObject({
        customerId, customerLocationId: plannedLocation.id, machineReference: "SERIE-QA-23", description: null,
      });
      expect(record.startedAt.getTime()).toBeGreaterThanOrEqual(before - 1_000);
      expect(record.startedAt.getTime()).toBeLessThan(activity.startsAt.getTime());
      await expect(startWorkLog({ activityId: activity.id })).resolves.toMatchObject({ success: false, errorCode: "CONFLICT" });
      await expect(finishWorkLog({
        workLogId: linked.workLogId,
        draft: { description: "Inspección realizada", attachmentIds: [] },
      })).resolves.toMatchObject({ success: true, status: "COMPLETION_PENDING" });
      expect(await prisma.workLog.findUniqueOrThrow({ where: { id: linked.workLogId } })).toMatchObject({
        description: "Inspección realizada", machineReference: "SERIE-QA-23",
      });
      await expect(completeWorkLog({
        workLogId: linked.workLogId, customerId, customerLocationId: plannedLocation.id,
        machineReference: "SERIE-QA-23", description: "Inspección realizada", attachmentIds: [],
      })).resolves.toMatchObject({ success: true, status: "COMPLETED" });
    } finally {
      mocked.getServerSession.mockResolvedValue({ user: { id: userId, accessDecision: "ACTIVE" } });
    }
  });

  it("keeps a historical PHP journey independent while IMADA serializes its own starts", async () => {
    const instant = new Date();
    const { workLogId } = await prisma.$transaction(tx => createControlHorarioWorkLog(createPrismaControlHorarioExecutor(tx), {
      legacyUserId: legacyId, legacyCustomerId: null, legacyLocationId: null, workDate: getWorkDate(instant, "America/Panama"),
      timezone: "America/Panama", startedAt: instant, machineReference: "PHP-PRESERVED", location: null, description: null,
    }));
    const snapshot = () => prisma.$queryRaw`SELECT id, started_at, ended_at, status, machine_reference, active_key FROM work_logs WHERE user_id = ${legacyId}`;
    const before = await snapshot();
    vi.stubEnv("CONTROL_HORARIO_WORK_LOG_WRITES_ENABLED", "false");
    const reference = { workLogId: String(workLogId), source: "CONTROL_HORARIO" as const };
    const denied = { success: false, errorCode: "FORBIDDEN" };
    await expect(saveWorkLogDraft({ ...reference, description: "Denied", attachmentIds: [] })).resolves.toMatchObject(denied);
    await expect(resetWorkLogStart(reference)).resolves.toMatchObject(denied);
    await expect(finishWorkLog(reference)).resolves.toMatchObject(denied);
    await expect(completeWorkLog({ ...reference, customerId, machineReference: "Denied", location: "Synthetic site", description: "Denied", attachmentIds: [] })).resolves.toMatchObject(denied);

    const requests = await Promise.all(activities.slice(0, 2).map(activity => startWorkLog({ activityId: activity.id })));
    const successes = requests.filter(request => request.success);
    expect(successes).toHaveLength(1);
    expect(requests).toContainEqual({ success: false, errorCode: "CONFLICT" });
    const native = { workLogId: successes[0].workLogId, source: "CALENDAR" as const };
    await expect(finishWorkLog(native)).resolves.toMatchObject({ success: true, status: "COMPLETION_PENDING" });
    await expect(completeWorkLog({ ...native, customerId, machineReference: "QA-17", location: "Synthetic site", description: "Synthetic complete", attachmentIds: [] }))
      .resolves.toMatchObject({ success: true, status: "COMPLETED" });
    expect(await prisma.workLog.count({ where: { userId, activeKey: { not: null } } })).toBe(0);
    expect(await snapshot()).toEqual(before);
    await prisma.$executeRaw`UPDATE work_logs SET active_key = NULL, ended_at = NOW(), status = 'completed' WHERE id = ${workLogId}`;
  }, 40_000);

  it("serializes manual and activity starts, parallel finish and retransmitted completion", async () => {
    const country = await prisma.country.findUniqueOrThrow({ where: { code: "PA" } });
    mocked.getServerSession.mockResolvedValue({ user: { id: userId, accessDecision: "ACTIVE" } });
    const checksums = () => prisma.$queryRaw`
      CHECKSUM TABLE users, roles, model_has_roles, contacts, client_locations, work_logs, work_log_attachments EXTENDED
    `;
    const before = await checksums();
    expect(before).toHaveLength(7);

    const results = await Promise.all([
      startWorkLog({ countryId: country.id }),
      startWorkLog({ activityId: activities[2].id }),
    ]);
    const started = results.find((result) => result.success);
    expect(results.filter((result) => result.success)).toHaveLength(1);
    expect(results).toContainEqual({ success: false, errorCode: "CONFLICT" });
    const workLogId = started!.workLogId;
    const ref = { workLogId, source: "CALENDAR" as const };

    const finished = await Promise.all([finishWorkLog(ref), finishWorkLog(ref)]);
    expect(finished.filter((result) => result.success)).toHaveLength(1);
    expect(finished).toContainEqual({ success: false, errorCode: "CONFLICT" });

    const details = { ...ref, customerId, machineReference: `DUP-${run}`, location: "Taller", description: "Jornada sintética", attachmentIds: [] };
    mocked.getServerSession.mockResolvedValueOnce(null);
    await expect(completeWorkLog(details)).resolves.toMatchObject({ success: false, errorCode: "UNAUTHORIZED" });
    await expect(prisma.workLog.findUnique({ where: { id: workLogId } })).resolves.toMatchObject({ status: "COMPLETION_PENDING" });
    const completed = await Promise.all([completeWorkLog(details), completeWorkLog(details)]);
    expect(completed.filter((result) => result.success)).toHaveLength(1);
    expect(completed).toContainEqual({ success: false, errorCode: "CONFLICT" });

    const record = await prisma.workLog.findUniqueOrThrow({ where: { id: workLogId } });
    expect(record).toMatchObject({ status: "COMPLETED", activeKey: null, machineReference: `DUP-${run}` });
    expect(record.durationMinutes).toBe(Math.floor((record.endedAt!.getTime() - record.startedAt.getTime()) / 60_000));
    expect(await prisma.auditLog.count({ where: { entityId: workLogId, action: "COMPLETE_WORK_LOG" } })).toBe(1);
    expect(await prisma.emailNotification.count({ where: { entityId: workLogId, kind: "WORK_LOG_COMPLETED" } })).toBe(1);
    expect(await prisma.workLogAttachment.count({ where: { workLogId } })).toBe(0);
    expect(await checksums()).toEqual(before);
  }, 30_000);

  it("serializes cancellation requests and rejects writes after cancellation", async () => {
    const country = await prisma.country.findUniqueOrThrow({ where: { code: "PA" } });
    mocked.getServerSession.mockResolvedValue({ user: { id: userId, accessDecision: "ACTIVE" } });
    const started = await startWorkLog({ countryId: country.id });
    if (!started.success) throw new Error(`Synthetic journey did not start: ${started.errorCode}`);
    const workLogId = started.workLogId;
    const ref = { workLogId, reason: "Cancelación simultánea QA" };
    const results = await Promise.all([cancelWorkLog(ref), cancelWorkLog(ref)]);
    expect(results.filter((result) => result.success)).toHaveLength(1);
    expect(results).toContainEqual({ success: false, errorCode: "CONFLICT" });
    await expect(finishWorkLog({ workLogId, source: "CALENDAR" })).resolves.toMatchObject({ success: false, errorCode: "CONFLICT" });
    await expect(prisma.workLog.findUnique({ where: { id: workLogId } })).resolves.toMatchObject({ status: "CANCELLED", activeKey: null });
    expect(await prisma.auditLog.count({ where: { entityId: workLogId, action: "CANCEL_WORK_LOG" } })).toBe(1);
    expect(await prisma.emailNotification.count({ where: { entityId: workLogId, kind: "WORK_LOG_COMPLETED" } })).toBe(0);
  }, 30_000);

  it("uses the timezone committed at start and preserves parallel edits to different activities", async () => {
    const [country, type, priority] = await Promise.all([
      prisma.country.findUniqueOrThrow({ where: { code: "PA" } }),
      prisma.activityType.findFirstOrThrow({ where: { isActive: true } }),
      prisma.priority.findFirstOrThrow({ where: { isActive: true } }),
    ]);
    await prisma.user.update({ where: { id: userId }, data: { timezone: "America/Panama" } });
    mocked.getServerSession.mockResolvedValue({ user: { id: userId, accessDecision: "ACTIVE" } });

    // Hold the profile write open while the start request enters authentication.
    let enteredSession!: () => void;
    const entered = new Promise<void>((resolve) => { enteredSession = resolve; });
    let start!: ReturnType<typeof startWorkLog>;
    mocked.getServerSession.mockImplementationOnce(async () => {
      enteredSession();
      return { user: { id: userId, accessDecision: "ACTIVE" } };
    });
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { timezone: "Europe/Madrid" } });
      start = startWorkLog({ countryId: country.id });
      await entered;
    });
    const started = await start;
    if (!started.success) throw new Error(`Synthetic journey did not start: ${started.errorCode}`);
    const journeyId = started.workLogId;
    const journey = await prisma.workLog.findUniqueOrThrow({ where: { id: journeyId } });
    expect(journey.timezone).toBe("Europe/Madrid");
    expect(journey.workDate.toISOString().slice(0, 10)).toBe(getWorkDate(journey.startedAt, journey.timezone));
    await prisma.user.update({ where: { id: userId }, data: { timezone: "America/Panama" } });

    const fields = [1, 2].map((index) => ({
      journeyId, activityId: `c${randomUUID().replaceAll("-", "").slice(0, 24)}`, title: `Trabajo ${index}`,
      customerId, typeId: type.id, priorityId: priority.id, partNumber: `QA-${index}`, description: "Borrador",
    }));
    const created = await Promise.all([...fields, fields[0]].map((input) => saveJourneyActivity(input)));
    expect(created.every(({ ok }) => ok)).toBe(true);
    const originals = await prisma.activity.findMany({ where: { journeyId } });
    const edits = fields.map((input) => ({
      ...input, edit: true, description: `Verificado ${input.partNumber}`,
      expectedUpdatedAt: originals.find(({ id }) => id === input.activityId)!.updatedAt.toISOString(),
    }));
    const updated = await Promise.all(edits.map((input) => saveJourneyActivity(input)));
    expect(updated.every(({ ok }) => ok)).toBe(true);
    expect(await prisma.activity.findMany({
      where: { journeyId }, orderBy: { partNumber: "asc" },
      select: { partNumber: true, description: true, schedulingTimezone: true },
    })).toEqual(edits.map(({ partNumber, description }) => ({ partNumber, description, schedulingTimezone: "Europe/Madrid" })));
    const current = await prisma.activity.findUniqueOrThrow({ where: { id: fields[0].activityId } });
    const concurrent = ["Edición A", "Edición B"].map((description) => ({
      ...edits[0], description, expectedUpdatedAt: current.updatedAt.toISOString(),
    }));
    const outcomes = await Promise.all(concurrent.map((input) => saveJourneyActivity(input)));
    expect(outcomes.filter(({ ok }) => ok)).toHaveLength(1);
    expect(outcomes).toContainEqual({ ok: false, reason: "CONFLICT" });
    const winner = concurrent[outcomes.findIndex(({ ok }) => ok)];
    expect(await prisma.activity.findUnique({ where: { id: winner.activityId } }))
      .toMatchObject({ description: winner.description });
    expect(await prisma.auditLog.count({
      where: { entityType: "Activity", entityId: { in: fields.map(({ activityId }) => activityId) }, action: "CREATE_ACTIVITY" },
    })).toBe(2);
    await expect(cancelWorkLog({ workLogId: journeyId, reason: "Cierre de prueba concurrente" })).resolves.toMatchObject({ success: true });
  }, 30_000);

  it("resolves persisted scopes and applies an override before using refreshed permissions", async () => {
    const [pa, mx, tech, admin, update] = await Promise.all([
      prisma.country.findUniqueOrThrow({ where: { code: "PA" } }),
      prisma.country.findUniqueOrThrow({ where: { code: "MX" } }),
      prisma.role.findUniqueOrThrow({ where: { key: "TECNICO" } }),
      prisma.role.findUniqueOrThrow({ where: { key: "ADMIN" } }),
      prisma.permission.findUniqueOrThrow({ where: { key: "activity:update" } }),
    ]);
    const team = await prisma.team.findFirstOrThrow({ where: { countryId: pa.id } });
    const actor = await prisma.user.create({ data: { email: `scope-${run}@example.invalid`, name: "QA Scope", accessStatus: "ACTIVE" } });
    const global = await prisma.userRoleAssignment.create({ data: {
      userId: actor.id, roleId: tech.id, scopeType: "GLOBAL", scopeKey: "GLOBAL", createdById: userId,
    } });
    await prisma.userRoleAssignment.createMany({ data: [
      { userId: actor.id, roleId: admin.id, scopeType: "COUNTRY", countryId: mx.id, scopeKey: `COUNTRY:${mx.id}`, createdById: userId },
      { userId: actor.id, roleId: admin.id, scopeType: "TEAM", countryId: pa.id, teamId: team.id, scopeKey: `TEAM:${team.id}`, createdById: userId },
    ] });
    const values = [
      { scope: undefined, manage: false, update: true },
      { scope: { countryId: pa.id }, manage: false, update: true },
      { scope: { countryId: mx.id }, manage: true, update: true },
      { scope: { countryId: pa.id, teamId: team.id }, manage: true, update: true },
    ] as const;
    for (const { scope, manage, update: canUpdate } of values) {
      const effective = await getEffectivePermissions(actor.id, scope);
      expect(effective.can("team:manage")).toBe(manage);
      expect(effective.can("activity:update")).toBe(canUpdate);
    }
    await prisma.userPermissionOverride.createMany({ data: [
      { userId: actor.id, permissionId: update.id, effect: "GRANT", scopeKey: "GLOBAL", createdById: userId },
      { userId: actor.id, permissionId: update.id, effect: "DENY", countryId: pa.id, teamId: team.id, scopeKey: `TEAM:${team.id}`, createdById: userId },
    ] });
    const denied = await getEffectivePermissions(actor.id, { countryId: pa.id, teamId: team.id });
    expect(denied.sources["activity:update"]).toMatchObject({ grants: 1, denies: 1, effect: "DENY" });
    expect(denied.can("activity:update")).toBe(false);
    expect((await getEffectivePermissions(actor.id, { countryId: mx.id })).can("activity:update")).toBe(true);
    await prisma.userRoleAssignment.delete({ where: { id: global.id } });
    expect((await getEffectivePermissions(actor.id)).can("worklog:read")).toBe(false);
    expect((await getEffectivePermissions(actor.id, { countryId: mx.id })).can("worklog:read")).toBe(true);
  });

  it("rolls raw writes back with the Calendar transaction and computes the date in the work timezone", async () => {
    const startedAt = new Date("2026-03-08T04:30:00.000Z");
    const timezone = "America/New_York";
    const workDate = getWorkDate(startedAt, timezone);
    expect(workDate).toBe("2026-03-07");
    await expect(prisma.$transaction(async (tx) => {
      await createControlHorarioWorkLog(createPrismaControlHorarioExecutor(tx), {
        legacyUserId: legacyId, legacyCustomerId: null, legacyLocationId: null,
        workDate, timezone, startedAt, machineReference: null, location: null, description: null,
      });
      throw new Error("rollback-probe");
    })).rejects.toThrow("rollback-probe");
    const [active] = await prisma.$queryRaw<{ count: bigint }[]>`SELECT COUNT(*) AS count FROM work_logs WHERE user_id = ${legacyId} AND active_key IS NOT NULL`;
    expect(Number(active.count)).toBe(0);
  });

  it("applies territorial deny before Calendar history counts and requires an administrator for reconciliation", async () => {
    const [adminRole, permission, activity] = await Promise.all([
      prisma.role.findUniqueOrThrow({ where: { key: "ADMIN" } }),
      prisma.permission.findUniqueOrThrow({ where: { key: "worklog:read" } }),
      prisma.activity.findUniqueOrThrow({ where: { id: activities[0].id } }),
    ]);
    const workDate = new Date("2026-04-21T00:00:00.000Z");
    const filter = { dateFrom: workDate, dateTo: workDate, userId };
    const local = await prisma.workLog.create({ data: {
      userId, countryId: activity.countryId, workDate,
      startedAt: new Date("2026-04-21T10:00:00.000Z"),
      endedAt: new Date("2026-04-21T11:00:00.000Z"), status: "COMPLETED",
    } });
    await prisma.$executeRaw`INSERT INTO work_logs
      (user_id,work_date,timezone,started_at,ended_at,status,machine_reference,created_at,updated_at)
      VALUES (${legacyId},'2026-04-21','America/Panama','2026-04-21 10:00','2026-04-21 11:00',
        'completed',${run},'2026-04-21 10:00','2026-04-21 11:00')`;
    const [shared] = await prisma.$queryRaw<{ id: bigint }[]>`SELECT id FROM work_logs WHERE machine_reference = ${run}`;
    const sharedActivity = await prisma.activity.create({ data: {
      title: `Shared schedule ${run}`,
      startsAt: activity.startsAt, endsAt: activity.endsAt, countryId: activity.countryId,
      typeId: activity.typeId, statusId: activity.statusId, priorityId: activity.priorityId,
      createdById: userId, assignedToId: userId,
    } });
    await prisma.controlHorarioWorkLogLink.create({ data: { activityId: sharedActivity.id, workLogId: shared.id } });
    await prisma.userRoleAssignment.create({ data: {
      userId: nativeId, roleId: adminRole.id, scopeType: "GLOBAL", scopeKey: "GLOBAL", createdById: nativeId,
    } });
    const period = await readCalendarPeriod(nativeId, activity.startsAt, activity.endsAt);
    const scheduled = JSON.parse(JSON.stringify(period)).find((item: { id: string }) => item.id === sharedActivity.id);
    expect(scheduled.workLog).toMatchObject({ id: String(shared.id), source: "CONTROL_HORARIO" });
    expect(scheduled).not.toHaveProperty("controlHorarioWorkLogLink");
    await expect(getWorkLogHistoryModel(nativeId, filter)).resolves.toMatchObject({
      total: 2, items: expect.arrayContaining([expect.objectContaining({ id: local.id }),
        expect.objectContaining({ id: String(shared.id), source: "CONTROL_HORARIO" })]),
    });
    await prisma.workLog.update({ where: { id: local.id }, data: {
      legacySource: "control_horario", legacyId: String(shared.id),
    } });
    await expect(getWorkLogHistoryModel(nativeId, filter)).resolves.toMatchObject({
      total: 1, items: [expect.objectContaining({ id: local.id })],
    });
    await prisma.userPermissionOverride.create({ data: {
      userId: nativeId, permissionId: permission.id, effect: "DENY", countryId: activity.countryId,
      scopeKey: `COUNTRY:${activity.countryId}`, createdById: nativeId,
    } });
    await expect(getWorkLogHistoryModel(nativeId, filter)).resolves.toMatchObject({ total: 0, items: [] });
    await expect(reconcileHistoricalIdentity({ userId: nativeId, legacyUserId: String(legacyId) }))
      .resolves.toMatchObject({ success: false });
  });

  it("pages mixed Calendar and 1,150 shared records and retires a verified local credential on unlink", async () => {
    await prisma.$executeRaw`
      INSERT INTO work_logs (user_id,work_date,timezone,started_at,ended_at,status,created_at,updated_at)
      SELECT ${legacyId}, '2026-01-01', 'America/Panama', '2026-01-01 11:00', '2026-01-01 12:00',
         'completed','2026-01-01 11:00','2026-01-01 12:00' FROM seq_1_to_1150
    `;
    const country = await prisma.country.findFirstOrThrow();
    await prisma.workLog.create({ data: {
      userId, countryId: country.id, workDate: new Date("2026-01-01T00:00:00.000Z"),
      startedAt: new Date("2026-01-01T11:00:00.000Z"), status: "COMPLETED",
    } });
    const filters = { dateFrom: new Date("2026-01-01T00:00:00.000Z"), dateTo: new Date("2026-01-01T00:00:00.000Z") };
    let page = await getWorkLogHistoryModel(userId, filters, { pageSize: 100 });
    const initialIds = page.items.map(({ id }) => id);
    expect(page.total).toBe(1151);
    const second = await getWorkLogHistoryModel(userId, filters, { pageSize: 100, after: page.nextCursor! });
    await expect(getWorkLogHistoryModel(userId, filters, { pageSize: 100, before: second.previousCursor! }))
      .resolves.toMatchObject({ items: initialIds.map((id) => expect.objectContaining({ id })) });
    const allIds = [...initialIds];
    const allSources = [...page.items.map(({ source }) => source)];
    while (page.nextCursor) {
      page = await getWorkLogHistoryModel(userId, filters, { pageSize: 100, after: page.nextCursor });
      allIds.push(...page.items.map(({ id }) => id));
      allSources.push(...page.items.map(({ source }) => source));
    }
    expect(allIds).toHaveLength(1151);
    expect(new Set(allIds).size).toBe(1151);
    expect(allSources.filter((source) => source === "CALENDAR")).toHaveLength(1);

    const oldCalendarPassword = "Old Calendar fixture 123!";
    const oldCalendarHash = await hashHistoricalPassword(oldCalendarPassword);
    await prisma.userCredential.create({ data: { userId, passwordHash: oldCalendarHash, mustChangePassword: false } });
    await expect(authorize()(email, oldCalendarPassword)).resolves.toBeNull();
    await prisma.userCredential.update({ where: { userId }, data: { independentSince: new Date() } });
    const linked = await authorize()(email, oldCalendarPassword);
    expect(linked?.credentialBinding).toBeTruthy();
    await prisma.user.update({ where: { id: userId }, data: { accessStatus: "SUSPENDED" } });
    mocked.getServerSession.mockResolvedValue({ user: { id: nativeId, accessDecision: "ACTIVE" } });
    await expect(reconcileHistoricalIdentity({ userId, legacyUserId: null })).resolves.toMatchObject({ success: true });
    expect(await prisma.userCredential.findUnique({ where: { userId } })).toMatchObject({ independentSince: null });
    await prisma.user.update({ where: { id: userId }, data: { accessStatus: "ACTIVE" } });
    await expect(authorize()(email, oldCalendarPassword)).resolves.toBeNull();
    const callback = createAuthOptions().callbacks!.jwt!;
    await expect(callback({ token: { sub: userId, credentialBinding: linked?.credentialBinding } } as Parameters<typeof callback>[0]))
      .resolves.toMatchObject({ accessDecision: "DENIED" });
  }, 30_000);

  it("classifies only audited native accounts and supports a separately reviewed suspended bootstrap admin", async () => {
    const [nativeRole, adminRole] = await Promise.all([
      prisma.role.findUniqueOrThrow({ where: { key: "TECNICO" } }),
      prisma.role.findUniqueOrThrow({ where: { key: "ADMIN" } }),
    ]);
    const candidate = await prisma.user.create({ data: {
      email: `review-${run}@example.invalid`, name: "Review Fixture", accessStatus: "SUSPENDED",
      credential: { create: { passwordHash: await hashHistoricalPassword(password), mustChangePassword: false } },
    } });
    const evidence = await prisma.auditLog.create({ data: {
      actorId: nativeId, entityType: "User", entityId: candidate.id, action: "CREATE_MANAGED_USER",
    } });
    await prisma.userRoleAssignment.createMany({ skipDuplicates: true, data: [
      { userId: candidate.id, roleId: nativeRole.id, scopeType: "GLOBAL", scopeKey: "GLOBAL", createdById: nativeId },
      { userId: nativeId, roleId: adminRole.id, scopeType: "GLOBAL", scopeKey: "GLOBAL", createdById: nativeId },
    ] });
    mocked.getServerSession.mockResolvedValue({ user: { id: nativeId, accessDecision: "ACTIVE" } });
    await expect(reconcileNativeCredentialAuthority({
      userId: candidate.id, expectedEmail: candidate.email, evidenceAuditId: evidence.id,
    })).resolves.toMatchObject({ success: true });
    await expect(prisma.user.findUniqueOrThrow({ where: { id: candidate.id } }))
      .resolves.toMatchObject({ credentialAuthority: "NATIVE", accessStatus: "SUSPENDED" });
    await expect(reconcileNativeCredentialAuthority({
      userId, expectedEmail: email, evidenceAuditId: evidence.id,
    })).resolves.toMatchObject({ success: false });

    const bootstrap = await prisma.user.create({ data: {
      email: `bootstrap-${run}@example.invalid`, name: "Bootstrap Fixture", accessStatus: "SUSPENDED",
      credential: { create: { passwordHash: await hashHistoricalPassword(password), mustChangePassword: false } },
    } });
    await prisma.userRoleAssignment.create({ data: {
      userId: bootstrap.id, roleId: adminRole.id, scopeType: "GLOBAL", scopeKey: "GLOBAL", createdById: nativeId,
    } });
    await prisma.$transaction((tx) => classifyVerifiedNativeAccount(tx, {
      userId: bootstrap.id, expectedEmail: bootstrap.email!, actorId: null,
      evidence: { kind: "BOOTSTRAP_ATTESTATION", reference: `synthetic-${run}`, operator: "Operator A", reviewer: "Reviewer B" },
    }));
    await expect(prisma.user.findUniqueOrThrow({ where: { id: bootstrap.id } }))
      .resolves.toMatchObject({ credentialAuthority: "NATIVE", accessStatus: "SUSPENDED" });
  });

  it("bootstraps one suspended administrator through the offline manifest without touching other accounts", async () => {
    const role = await prisma.role.findUniqueOrThrow({ where: { key: "ADMIN" } });
    const target = await prisma.user.create({ data: {
      email: `offline-${run}@example.invalid`, name: "Offline Synthetic Admin", accessStatus: "SUSPENDED",
      credential: { create: { passwordHash: await hashHistoricalPassword(password), mustChangePassword: false } },
    } });
    await prisma.userRoleAssignment.create({ data: {
      userId: target.id, roleId: role.id, scopeType: "GLOBAL", scopeKey: "GLOBAL", createdById: target.id,
    } });
    const directory = mkdtempSync(join(tmpdir(), "imada-bootstrap-"));
    const path = join(directory, "manifest.json");
    const manifest = JSON.stringify({ schema: "imada_qa_disposable", userId: target.id,
      expectedEmail: target.email, reference: `synthetic-ticket-${run}`,
      operator: "Synthetic Operator", reviewer: "Synthetic Reviewer" });
    writeFileSync(path, manifest);
    const digest = createHash("sha256").update(manifest).digest("hex");
    const command = ["exec", "tsx", "tools/credential-authority/bootstrap-admin.ts", "--manifest", path, "--sha256", digest];
    const env = { ...process.env, CALENDAR_CLASSIFICATION_DATABASE_URL: fixtureUrl, CALENDAR_CLASSIFICATION_APPLY: "YES" };
    try {
      expect(execFileSync("pnpm", command, { env, encoding: "utf8" })).toContain("DRY_RUN_MANIFEST_VALIDATED");
      await expect(prisma.user.findUniqueOrThrow({ where: { id: target.id } }))
        .resolves.toMatchObject({ credentialAuthority: "UNCLASSIFIED" });
      expect(execFileSync("pnpm", [...command, "--apply"], { env, encoding: "utf8" })).toContain(target.id);
      await expect(prisma.user.findUniqueOrThrow({ where: { id: target.id } }))
        .resolves.toMatchObject({ credentialAuthority: "NATIVE", accessStatus: "SUSPENDED" });
      expect(await prisma.auditLog.count({ where: { entityId: target.id, action: "CLASSIFY_NATIVE_CREDENTIAL_AUTHORITY" } })).toBe(1);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }, 30_000);
});
