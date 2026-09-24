import { describe, expect, it } from "vitest";

import { getWorkLogWriterStrategy } from "@/lib/work-logs/writer-strategy";

describe("work log writer strategy", () => {
  it("keeps the transition writer isolated while shared writes are disabled", () => {
    expect(getWorkLogWriterStrategy({ writesEnabled: false })).toBe("CALENDAR_TRANSITION");
  });

  it("selects Control Horario exclusively when the server flag is enabled", () => {
    expect(getWorkLogWriterStrategy({ writesEnabled: true })).toBe("CONTROL_HORARIO_SHARED");
  });
});
