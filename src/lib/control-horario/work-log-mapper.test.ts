import { describe, expect, it } from "vitest";

import {
  buildControlHorarioActiveKey,
  mapCalendarWorkLogStatusToControlHorario,
} from "@/lib/control-horario/work-log-mapper";

describe("Control Horario work log mapper", () => {
  it("maps only the three contract-confirmed lifecycle statuses", () => {
    expect(mapCalendarWorkLogStatusToControlHorario("IN_PROGRESS")).toBe("in_progress");
    expect(mapCalendarWorkLogStatusToControlHorario("COMPLETION_PENDING")).toBe("completion_pending");
    expect(mapCalendarWorkLogStatusToControlHorario("COMPLETED")).toBe("completed");
    expect(() => mapCalendarWorkLogStatusToControlHorario("CANCELLED")).toThrow("CONTROL_HORARIO_CANCEL_UNSUPPORTED");
  });

  it("builds the active key from the Control Horario user id, never a Calendar CUID", () => {
    expect(buildControlHorarioActiveKey(42n)).toBe("user:42");
  });
});
