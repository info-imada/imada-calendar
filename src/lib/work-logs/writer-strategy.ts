import "server-only";

export type WorkLogWriterStrategy = "CALENDAR_TRANSITION" | "CONTROL_HORARIO_SHARED";

/**
 * This decision is made only in Server Actions. Client components never learn
 * whether shared writes have been enabled for an environment.
 */
export function getWorkLogWriterStrategy(input: { writesEnabled: boolean }): WorkLogWriterStrategy {
  return input.writesEnabled ? "CONTROL_HORARIO_SHARED" : "CALENDAR_TRANSITION";
}
