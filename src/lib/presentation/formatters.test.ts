import { describe, expect, it } from "vitest";

import {
  formatActivityStatus,
  formatDate,
  formatDateTime,
  formatDuration,
  formatWorkLogIndicator,
  formatWorkLogStatus,
  normalizeActivityTitle,
  normalizeCustomerDisplayName,
} from "@/lib/presentation/formatters";

describe("presentation formatters", () => {
  it("renders internal activity and work-log states in Spanish", () => {
    expect(formatActivityStatus("IN_PROGRESS")).toBe("En progreso");
    expect(formatWorkLogStatus("COMPLETION_PENDING")).toBe("Pendiente de completar");
  });

  it("does not represent an unavailable shared status as an active journey", () => {
    expect(formatWorkLogIndicator(null, false)).toEqual({
      label: "Registro disponible",
      tone: "neutral",
    });
    expect(formatWorkLogIndicator("COMPLETED", false)).toEqual({
      label: "Registro completado",
      tone: "success",
    });
    expect(formatWorkLogIndicator("IN_PROGRESS", false)).toEqual({
      label: "Registro en curso",
      tone: "warning",
    });
  });

  it("uses the supplied timezone instead of raw ISO output", () => {
    expect(formatDate("2026-09-24", "America/Panama")).toBe("24/09/2026");
    expect(formatDateTime("2026-09-24T18:05:00.000Z", "America/Panama")).toBe("24/09/2026 · 01:05 p. m.");
  });

  it("preserves the morning marker from the requested timezone", () => {
    expect(formatDateTime("2026-08-31T06:30:00.000Z", "America/Panama")).toBe("31/08/2026 · 01:30 a. m.");
  });

  it("formats durations and legacy customer labels for presentation only", () => {
    expect(formatDuration(147)).toBe("2 h 27 min");
    expect(normalizeCustomerDisplayName("IMADA — Control Horario")).toBe("IMADA");
    expect(normalizeActivityTitle("Prueba — Calendar ↔ Control Horario")).toBe("Prueba — Calendar ↔ IMADA");
  });
});
