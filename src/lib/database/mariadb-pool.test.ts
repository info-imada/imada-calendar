import { afterEach, describe, expect, it, vi } from "vitest";

const { createPool } = vi.hoisted(() => ({
  createPool: vi.fn((key: string) => ({
    key,
    query: vi.fn().mockResolvedValue([]),
    end: vi.fn().mockResolvedValue(undefined),
  })),
}));

vi.mock("mariadb", () => ({ createPool }));

import {
  closeCalendarMariaDbPoolForTests,
  getCalendarMariaDbPool,
} from "@/lib/database/mariadb-pool";
import { selectControlHorario } from "@/lib/control-horario/connection";
import { readLegacyWorkLogSummaries } from "@/lib/legacy-control-horario/reader";

describe("shared MariaDB pool registry", () => {
  const sharedUrl = "mysql://calendar:secret@example.test:3306/calendar";

  afterEach(async () => {
    await closeCalendarMariaDbPoolForTests(sharedUrl);
    await closeCalendarMariaDbPoolForTests(
      "mysql://calendar:secret@example.test:3306/other_database",
    );
    createPool.mockClear();
  });

  it("reuses one physical pool for the same normalized DSN", () => {
    const first = getCalendarMariaDbPool(sharedUrl);
    const second = getCalendarMariaDbPool(
      "mariadb://calendar:secret@example.test:3306/calendar",
    );

    expect(second).toBe(first);
    expect(createPool).toHaveBeenCalledTimes(1);
  });

  it("keeps pools isolated when the DSN identifies a different database", () => {
    const first = getCalendarMariaDbPool(sharedUrl);
    const second = getCalendarMariaDbPool(
      "mysql://calendar:secret@example.test:3306/other_database",
    );

    expect(second).not.toBe(first);
    expect(createPool).toHaveBeenCalledTimes(2);
  });

  it("shares one pool between the legacy reader and Control Horario adapter", async () => {
    const previousUrl = process.env.DATABASE_URL;
    const previousDedicatedUrl = process.env.CONTROL_HORARIO_DATABASE_URL;
    process.env.DATABASE_URL = sharedUrl;
    delete process.env.CONTROL_HORARIO_DATABASE_URL;

    try {
      await readLegacyWorkLogSummaries(["71"]);
      await selectControlHorario("SELECT 1 AS reachable");

      expect(createPool).toHaveBeenCalledTimes(1);
    } finally {
      if (previousUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = previousUrl;
      if (previousDedicatedUrl === undefined) delete process.env.CONTROL_HORARIO_DATABASE_URL;
      else process.env.CONTROL_HORARIO_DATABASE_URL = previousDedicatedUrl;
    }
  });
});
