import { ControlHorarioDomainError } from "@/lib/control-horario/errors";
import type { CalendarWorkLogLifecycleStatus, ControlHorarioStatus } from "@/lib/control-horario/types";

export function buildControlHorarioActiveKey(legacyUserId: bigint) {
  return `user:${legacyUserId.toString()}`;
}

/** `CANCELLED` has no confirmed Laravel representation and is intentionally rejected. */
export function mapCalendarWorkLogStatusToControlHorario(
  status: CalendarWorkLogLifecycleStatus,
): ControlHorarioStatus {
  switch (status) {
    case "IN_PROGRESS":
      return "in_progress";
    case "COMPLETION_PENDING":
      return "completion_pending";
    case "COMPLETED":
      return "completed";
    case "CANCELLED":
      throw new ControlHorarioDomainError("CONTROL_HORARIO_CANCEL_UNSUPPORTED");
  }
}
