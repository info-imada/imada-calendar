import { describe, expect, it } from "vitest";

import { assertControlHorarioTransactionCompatible, getControlHorarioConfig } from "@/lib/control-horario/connection";

describe("Control Horario config", () => {
  it("keeps shared writes disabled by default and resolves the app database only on the server", () => {
    expect(getControlHorarioConfig({ DATABASE_URL: "mysql://calendar.example/test" })).toEqual({
      databaseUrl: "mysql://calendar.example/test",
      writesEnabled: false,
    });
  });

  it("does not require a Control Horario connection while the rollout is disabled", () => {
    expect(getControlHorarioConfig({})).toEqual({ databaseUrl: "", writesEnabled: false });
  });

  it("prefers its dedicated connection when configured", () => {
    expect(getControlHorarioConfig({
      DATABASE_URL: "mysql://calendar.example/test",
      CONTROL_HORARIO_DATABASE_URL: "mysql://control-horario.example/test",
      CONTROL_HORARIO_WORK_LOG_WRITES_ENABLED: "true",
    })).toEqual({
      databaseUrl: "mysql://control-horario.example/test",
      writesEnabled: true,
    });
  });

  it("rejects an invalid flag instead of treating it as enabled", () => {
    expect(() => getControlHorarioConfig({
      DATABASE_URL: "mysql://calendar.example/test",
      CONTROL_HORARIO_WORK_LOG_WRITES_ENABLED: "yes",
    })).toThrow("CONTROL_HORARIO_WRITES_FLAG_INVALID");
  });

  it("rejects a dedicated writer connection that cannot share the Calendar transaction", () => {
    expect(() => assertControlHorarioTransactionCompatible({
      DATABASE_URL: "mysql://calendar.example/calendar",
      CONTROL_HORARIO_DATABASE_URL: "mysql://control-horario.example/control_horario",
      CONTROL_HORARIO_WORK_LOG_WRITES_ENABLED: "true",
    })).toThrow("CONTROL_HORARIO_TRANSACTION_UNAVAILABLE");
  });
});
