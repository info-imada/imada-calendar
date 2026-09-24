import { describe, expect, it, vi } from "vitest";

import {
  assertLegacyReadOnlySql,
  mapLegacyWorkLogStatus,
  normalizeLegacyConnectionUrl,
  normalizeLegacyPasswordHash,
  readLegacyHistory,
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

  it("resolves a numeric shared record ID only as a bound legacy parameter", async () => {
    const query = vi.fn()
      .mockResolvedValueOnce([{ total: 1 }])
      .mockResolvedValueOnce([]);

    await readLegacyHistory({ legacyUserId: "4", workLogId: "71", take: 1 }, { query });

    expect(query.mock.calls[0]?.[0]).toContain("wl.id = ?");
    expect(query.mock.calls[0]?.[1]).toEqual(["4", "71"]);
    expect(query.mock.calls[0]?.[0]).not.toContain("71");
  });
});
