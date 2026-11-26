import { describe, expect, it } from "vitest";

import {
  getCalendarMariaDbPoolConfig,
  withCalendarMariaDbPoolOptions,
} from "@/lib/database/mariadb-pool-config";

describe("Calendar MariaDB pool configuration", () => {
  it("uses a bounded pool without keeping idle connections by default", () => {
    expect(getCalendarMariaDbPoolConfig({})).toEqual({
      connectionLimit: 8,
      minimumIdle: 0,
    });
  });

  it("allows an explicit server-side pool limit without changing other URL options", () => {
    const url = withCalendarMariaDbPoolOptions(
      "mysql://user:password@example.test:3306/calendar?ssl=true",
      {
        CALENDAR_MARIADB_POOL_LIMIT: "3",
        CALENDAR_MARIADB_POOL_MINIMUM_IDLE: "1",
      },
    );

    const parsed = new URL(url);
    expect(parsed.searchParams.get("ssl")).toBe("true");
    expect(parsed.searchParams.get("connectionLimit")).toBe("3");
    expect(parsed.searchParams.get("minimumIdle")).toBe("1");
  });

  it("normalizes mysql URLs for the MariaDB driver", () => {
    const url = withCalendarMariaDbPoolOptions("mysql://user:password@example.test:3306/calendar");

    expect(new URL(url).protocol).toBe("mariadb:");
  });
});
