export const CONTROL_HORARIO_SOURCE = "control_horario" as const;

export type ControlHorarioStatus =
  | "in_progress"
  | "completion_pending"
  | "completed";

export type CalendarWorkLogLifecycleStatus =
  | "IN_PROGRESS"
  | "COMPLETION_PENDING"
  | "COMPLETED"
  | "CANCELLED";

export type ControlHorarioQueryable = {
  query<T>(sql: string, values?: readonly unknown[]): Promise<T[]>;
};

export type ControlHorarioConfig = {
  databaseUrl: string;
  writesEnabled: boolean;
};

export type ControlHorarioTableRow = {
  tableName: string;
};

export type ControlHorarioSchemaAvailability = {
  available: true;
  tables: readonly ControlHorarioRequiredTable[];
};

export type ControlHorarioRequiredTable =
  | "users"
  | "contacts"
  | "client_locations"
  | "work_logs"
  | "work_log_attachments";

/**
 * The source is carried explicitly through attachment URLs and APIs. Numeric
 * Control Horario IDs must never be mistaken for Calendar CUID identifiers.
 */
export type WorkLogRecordSource = "CALENDAR" | "CONTROL_HORARIO";
