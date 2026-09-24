export type ControlHorarioErrorCode =
  | "CONTROL_HORARIO_SCHEMA_UNAVAILABLE"
  | "CONTROL_HORARIO_WRITES_FLAG_INVALID"
  | "CONTROL_HORARIO_DATABASE_URL_REQUIRED"
  | "CONTROL_HORARIO_CANCEL_UNSUPPORTED"
  | "CONTROL_HORARIO_WRITE_DISABLED"
  | "CONTROL_HORARIO_TRANSACTION_UNAVAILABLE"
  | "LEGACY_IDENTITY_REQUIRED"
  | "LEGACY_USER_NOT_FOUND"
  | "CUSTOMER_MAPPING_REQUIRED"
  | "LOCATION_MAPPING_REQUIRED"
  | "ACTIVE_WORK_LOG_EXISTS"
  | "CONTROL_HORARIO_WORK_LOG_STATE_CONFLICT"
  | "CONTROL_HORARIO_WRITE_FAILED";

export class ControlHorarioDomainError extends Error {
  readonly code: ControlHorarioErrorCode;
  readonly missingTables: readonly string[];

  constructor(
    code: ControlHorarioErrorCode,
    message: string = code,
    options: { missingTables?: readonly string[]; cause?: unknown } = {},
  ) {
    super(message, { cause: options.cause });
    this.name = "ControlHorarioDomainError";
    this.code = code;
    this.missingTables = options.missingTables ?? [];
  }
}

export function isControlHorarioDomainError(error: unknown): error is ControlHorarioDomainError {
  return error instanceof ControlHorarioDomainError;
}
