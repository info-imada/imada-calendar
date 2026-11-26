import { describe, expect, it, vi } from "vitest";

import {
  completeControlHorarioWorkLog,
  createControlHorarioWorkLogAttachment,
  createControlHorarioWorkLog,
  finishControlHorarioWorkLog,
  findActiveControlHorarioWorkLogId,
  listControlHorarioWorkLogAttachments,
  resetControlHorarioWorkLogStart,
  updateControlHorarioWorkLog,
} from "@/lib/control-horario/work-log-writer";

describe("Control Horario work log writer", () => {
  it("checks for an existing active row using a parameterized server-side identity", async () => {
    const query = vi.fn().mockResolvedValue([{ id: "901" }]);

    await expect(findActiveControlHorarioWorkLogId({ execute: vi.fn(), query }, 42n))
      .resolves.toBe(901n);

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("user_id = ? AND active_key IS NOT NULL"),
      ["42"],
    );
    expect(query.mock.calls[0]?.[0]).not.toContain("42");
    expect(query.mock.calls[0]?.[0]).not.toMatch(/FOR UPDATE/i);
  });

  it("uses parameterized SQL and the legacy user id to create the active work log", async () => {
    const execute = vi.fn().mockResolvedValue(1);
    const query = vi.fn().mockResolvedValue([{ id: 901 }]);

    const result = await createControlHorarioWorkLog({ execute, query }, {
      legacyUserId: 42n,
      legacyCustomerId: 71n,
      legacyLocationId: 72n,
      workDate: "2026-09-24",
      timezone: "America/Panama",
      startedAt: new Date("2026-09-24T12:00:00.000Z"),
      machineReference: "IMADA-001",
      location: null,
      description: null,
    });

    expect(result).toEqual({ workLogId: 901n });
    expect(execute).toHaveBeenCalledWith(expect.stringContaining("INSERT INTO work_logs"), expect.arrayContaining(["42", "71", "72"]));
    expect(execute.mock.calls[0][0]).not.toContain("42");
  });

  it("surfaces a duplicate active key as a domain conflict", async () => {
    const duplicate = Object.assign(new Error("duplicate"), { code: "P2010", meta: {
      driverAdapterError: { cause: { originalCode: "1062", kind: "UniqueConstraintViolation", constraint: { index: "active_key" } } },
    } });
    await expect(createControlHorarioWorkLog({
      execute: vi.fn().mockRejectedValue(duplicate),
      query: vi.fn(),
    }, {
      legacyUserId: 42n,
      legacyCustomerId: null,
      legacyLocationId: null,
      workDate: "2026-09-24",
      timezone: "America/Panama",
      startedAt: new Date(),
      machineReference: null,
      location: null,
      description: null,
    })).rejects.toMatchObject({ code: "ACTIVE_WORK_LOG_EXISTS" });
  });

  it("does not turn another unique constraint failure into an active work log conflict", async () => {
    const duplicate = Object.assign(new Error("duplicate"), { code: "P2010", meta: {
      driverAdapterError: { cause: { originalCode: "1062", kind: "UniqueConstraintViolation", constraint: { index: "upload_uuid" } } },
    } });
    await expect(createControlHorarioWorkLog({ execute: vi.fn().mockRejectedValue(duplicate), query: vi.fn() }, {
      legacyUserId: 42n, legacyCustomerId: null, legacyLocationId: null, workDate: "2026-09-24",
      timezone: "America/Panama", startedAt: new Date(), machineReference: null, location: null, description: null,
    })).rejects.toMatchObject({ code: "CONTROL_HORARIO_WRITE_FAILED" });
  });

  it("updates draft fields on the existing shared row without creating another row", async () => {
    const execute = vi.fn().mockResolvedValue(1);

    await updateControlHorarioWorkLog({ execute, query: vi.fn() }, {
      workLogId: 901n,
      legacyUserId: 42n,
      legacyCustomerId: 71n,
      legacyLocationId: 72n,
      machineReference: "IMADA-002",
      location: "FINCA",
      description: "PRUEBA CONTROLADA — borrador",
      markDraftNotified: true,
    });

    expect(execute).toHaveBeenCalledWith(
      expect.stringContaining("UPDATE work_logs"),
      expect.arrayContaining(["71", "72", "901", "42"]),
    );
    expect(execute.mock.calls[0][0]).not.toContain("901");
  });

  it("checks the reset window and one-use invariant in the owner-qualified update", async () => {
    const now = new Date("2026-11-26T05:00:30.000Z");
    const execute = vi.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(0);
    const reset = () => resetControlHorarioWorkLogStart({ execute, query: vi.fn() }, {
      workLogId: 901n, legacyUserId: 42n, now, workDate: "2026-11-26",
    });
    await expect(reset()).resolves.toBe(true);
    await expect(reset()).resolves.toBe(false);
    expect(execute).toHaveBeenCalledWith(
      expect.stringContaining("start_reset_used_at IS NULL AND started_at >= ? AND started_at <= ?"),
      [now, "2026-11-26", now, "901", "42", "user:42", new Date("2026-11-26T04:58:30.000Z"), now],
    );
  });

  it("finishes and completes the same shared row while preserving the server-calculated duration", async () => {
    const execute = vi.fn().mockResolvedValue(1);
    const executor = { execute, query: vi.fn() };
    const endedAt = new Date("2026-09-24T12:05:00.000Z");

    await finishControlHorarioWorkLog(executor, {
      workLogId: 901n,
      legacyUserId: 42n,
      endedAt,
      durationMinutes: 5,
    });
    await completeControlHorarioWorkLog(executor, {
      workLogId: 901n,
      legacyUserId: 42n,
      legacyCustomerId: 71n,
      legacyLocationId: 72n,
      machineReference: "IMADA-002",
      location: "FINCA",
      description: "PRUEBA CONTROLADA — completada",
      completedAt: new Date("2026-09-24T12:06:00.000Z"),
    });

    expect(execute.mock.calls).toHaveLength(2);
    expect(execute.mock.calls[0][0]).toContain("completion_pending");
    expect(execute.mock.calls[1][0]).toContain("completed");
    expect(execute.mock.calls[1][0]).toContain("active_key = NULL");
  });

  it("writes shared attachment metadata through the legacy adapter, never Calendar Prisma", async () => {
    const execute = vi.fn().mockResolvedValue(1);
    const query = vi.fn().mockResolvedValue([{ id: 712 }]);

    await expect(createControlHorarioWorkLogAttachment({ execute, query }, {
      workLogId: 71n,
      legacyUserId: 1n,
      uploadUuid: "e2e-upload-uuid",
      objectKey: "work-logs/71/e2e-upload-uuid/evidence.jpg",
      originalName: "evidence.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 120,
    })).resolves.toEqual({ attachmentId: 712n });

    expect(execute).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO work_log_attachments"),
      expect.arrayContaining(["71", "1", "e2e-upload-uuid", "image/jpeg", 120]),
    );
    expect(execute.mock.calls[0][0]).not.toContain("calendar_work_log_attachments");
  });

  it("lists shared attachment metadata with a parameterized source-qualified work-log id", async () => {
    const query = vi.fn().mockResolvedValue([{
      id: 712,
      workLogId: 71,
      userId: 1,
      uploadUuid: "upload-712",
      objectKey: "work-logs/71/upload-712/evidence.jpg",
      referenceUrl: null,
      originalName: "evidence.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 120,
      etag: "etag-712",
    }]);

    await expect(listControlHorarioWorkLogAttachments({ query }, { workLogId: 71n }))
      .resolves.toEqual([expect.objectContaining({ id: 712n, workLogId: 71n, objectKey: expect.stringContaining("71") })]);
    expect(query).toHaveBeenCalledWith(expect.stringContaining("FROM work_log_attachments"), ["71"]);
    expect(query.mock.calls[0][0]).not.toContain("71");
  });
});
