import { describe, expect, it, vi } from "vitest";

import {
  assertLegacyReadOnlySql,
  findLegacyUserByEmail,
  isLegacyUserActiveById,
  isLegacySchemaUnavailableError,
  mapLegacyWorkLogStatus,
  normalizeLegacyConnectionUrl,
  normalizeLegacyPasswordHash,
  readLegacyHistory,
  readLegacyWorkLogSummaries,
} from "@/lib/legacy-control-horario/reader";

describe("Control Horario legacy reader", () => {
  it("accepts only a single SELECT statement", () => {
    expect(() => assertLegacyReadOnlySql("SELECT id FROM work_logs WHERE id = ?")).not.toThrow();
    expect(() => assertLegacyReadOnlySql(" UPDATE work_logs SET status = 'completed' ")).toThrow("LEGACY_QUERY_MUST_BE_SELECT");
    expect(() => assertLegacyReadOnlySql("SELECT id FROM users; DELETE FROM users")).toThrow("LEGACY_QUERY_MUST_BE_SELECT");
  });

  it("normalizes the Prisma URL form for the MariaDB reader without changing credentials", () => {
    expect(normalizeLegacyConnectionUrl("mysql://user:password@example.test:3306/control_horario"))
      .toBe("mariadb://user:password@example.test:3306/control_horario");
  });

  it("normalizes the PHP bcrypt prefix in memory only", () => {
    expect(normalizeLegacyPasswordHash("$2y$12$abcdefghijklmnopqrstuu12345678901234567890123456789012345"))
      .toBe("$2b$12$abcdefghijklmnopqrstuu12345678901234567890123456789012345");
  });

  it("rejects an email that resolves to multiple legacy users instead of selecting one", async () => {
    const query = vi.fn().mockResolvedValue([
      { id: 41, name: "Ana", email: "ana@example.com", password: null, is_active: 1, timezone: null, roles: "tecnico" },
      { id: 42, name: "Ana duplicada", email: "ana@example.com", password: null, is_active: 1, timezone: null, roles: "tecnico" },
    ]);

    await expect(findLegacyUserByEmail("ana@example.com", { query }))
      .rejects.toMatchObject({ code: "LEGACY_USER_EMAIL_AMBIGUOUS" });
    expect(query.mock.calls[0]?.[0]).toContain("LIMIT 2");
  });

  it("checks only the active flag by stable legacy user ID", async () => {
    const query = vi.fn().mockResolvedValue([{ id: 42, is_active: 1 }]);

    await expect(isLegacyUserActiveById("42", { query })).resolves.toBe(true);

    expect(query).toHaveBeenCalledWith(
      "SELECT id, is_active FROM users WHERE id = ? LIMIT 1",
      ["42"],
    );
  });

  it.each([
    { rows: [{ id: 42, is_active: 0 }], expected: false },
    { rows: [], expected: false },
  ])("rejects an inactive or missing legacy user", async ({ rows, expected }) => {
    const query = vi.fn().mockResolvedValue(rows);
    await expect(isLegacyUserActiveById("42", { query })).resolves.toBe(expected);
  });

  it("does not query the legacy database for a malformed user ID", async () => {
    const query = vi.fn();
    await expect(isLegacyUserActiveById("42; SELECT 1", { query })).resolves.toBe(false);
    expect(query).not.toHaveBeenCalled();
  });

  it("maps legacy states without inventing completion", () => {
    expect(mapLegacyWorkLogStatus({ endedAt: null, status: "completed", completedAt: null })).toBe("IN_PROGRESS");
    expect(mapLegacyWorkLogStatus({ endedAt: new Date(), status: "completed", completedAt: new Date() })).toBe("COMPLETED");
    expect(mapLegacyWorkLogStatus({ endedAt: new Date(), status: "completion_pending", completedAt: null })).toBe("COMPLETION_PENDING");
  });

  it("reads the legacy history exclusively through parameterized SELECT statements", async () => {
    const query = vi.fn()
      .mockResolvedValueOnce([{ total: 1 }])
      .mockResolvedValueOnce([{
        id: 7, user_id: 4, technician_name: "Ana", technician_email: "ana@example.com", customer_id: null, customer_name: null, customer_location_id: null, customer_location_name: null, work_date: "2026-09-10", timezone: "America/Panama", started_at: new Date("2026-09-10T10:00:00.000Z"), ended_at: null, duration_minutes: null, status: null, completed_at: null, machine_reference: null, location: null, description: null, created_at: new Date("2026-09-10T10:00:00.000Z"), updated_at: new Date("2026-09-10T10:00:00.000Z"),
      }])
      .mockResolvedValueOnce([]);
    const result = await readLegacyHistory({ legacyUserId: "4", take: 25 }, { query });
    expect(result.items[0]).toMatchObject({ id: "7", legacyUserId: "4", status: "IN_PROGRESS" });
    for (const [sql] of query.mock.calls) {
      expect(sql.trim()).toMatch(/^SELECT\b/i);
      expect(sql).not.toMatch(/\b(INSERT|UPDATE|DELETE|ALTER|DROP|CREATE)\b/i);
    }
  });

  it("reads more than 1,000 synthetic rows in stable batches without losing an ID", async () => {
    const date = new Date("2026-11-26T12:00:00.000Z");
    const rows = Array.from({ length: 1_051 }, (_, index) => ({
      id: 1_051 - index, user_id: 4, technician_name: "Fixture", technician_email: "fixture@example.test",
      customer_id: null, customer_location_id: null, work_date: "2026-11-26",
      timezone: "America/Panama", started_at: date, ended_at: null, completed_at: null,
      created_at: date, updated_at: date,
    }));
    const query = vi.fn()
      .mockResolvedValueOnce([{ total: rows.length }])
      .mockResolvedValueOnce(rows.slice(0, 1_000))
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(rows.slice(1_000))
      .mockResolvedValueOnce([]);
    const result = await readLegacyHistory({ legacyUserId: "4", fullWindow: true, take: 1_100 }, { query });
    expect(result.total).toBe(1_051);
    expect(result.items.map((item) => item.id)).toEqual(rows.map((row) => String(row.id)));
    expect(query).toHaveBeenNthCalledWith(4, expect.stringContaining("wl.id DESC LIMIT ? OFFSET ?"), ["4", 51, 1_000]);
  });

  it("resolves a numeric shared record ID only as a bound legacy parameter", async () => {
    const query = vi.fn()
      .mockResolvedValueOnce([{ total: 1 }])
      .mockResolvedValueOnce([]);

    await readLegacyHistory({ legacyUserId: "4", workLogId: "71", take: 1 }, { query });

    expect(query.mock.calls[0]?.[0]).toContain("wl.id = ?");
    expect(query.mock.calls[0]?.[1]).toEqual(["4", "71"]);
    expect(query.mock.calls[0]?.[0]).not.toContain("71");
  });

  it("reads linked work-log states in one parameterized query", async () => {
    const query = vi.fn().mockResolvedValue([{ id: 71, user_id: 4, status: "completed", ended_at: new Date(), completed_at: new Date() }]);
    const rows = await readLegacyWorkLogSummaries(["71", "72"], { query });
    expect(rows.get("71")).toEqual({ userId: "4", status: "COMPLETED" });
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0]?.[0]).toContain("wl.id IN (?, ?)");
    expect(query.mock.calls[0]?.[1]).toEqual(["71", "72"]);
  });

  it("classifies a missing shared table as an unavailable schema without masking other database failures", () => {
    expect(isLegacySchemaUnavailableError({ errno: 1146, sqlState: "42S02" })).toBe(true);
    expect(isLegacySchemaUnavailableError(new Error("LEGACY_DATABASE_URL_REQUIRED"))).toBe(true);
    expect(isLegacySchemaUnavailableError(new Error("SqlError: (conn:1, no: 1146, SQLState: 42S02) Table 'calendar.work_logs' doesn't exist"))).toBe(true);
    expect(isLegacySchemaUnavailableError({ errno: 1045, sqlState: "28000" })).toBe(false);
  });
});
