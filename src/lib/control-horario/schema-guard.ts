import "server-only";

import { ControlHorarioDomainError } from "@/lib/control-horario/errors";
import { selectControlHorario } from "@/lib/control-horario/connection";
import type {
  ControlHorarioQueryable,
  ControlHorarioRequiredTable,
  ControlHorarioSchemaAvailability,
  ControlHorarioTableRow,
} from "@/lib/control-horario/types";

export const CONTROL_HORARIO_REQUIRED_TABLES = [
  "users",
  "contacts",
  "client_locations",
  "work_logs",
  "work_log_attachments",
] as const satisfies readonly ControlHorarioRequiredTable[];

const CONTROL_HORARIO_REQUIRED_WORK_LOG_COLUMNS = [
  "id",
  "user_id",
  "client_id",
  "client_location_id",
  "work_date",
  "timezone",
  "started_at",
  "ended_at",
  "duration_minutes",
  "status",
  "completed_at",
  "active_key",
  "start_reset_used_at",
  "draft_notified_at",
  "machine_reference",
  "location",
  "description",
  "created_at",
  "updated_at",
] as const;

/**
 * Probes information_schema without modifying it. Shared writes are blocked
 * before any mutation if the Laravel contract is not present in this schema.
 */
export async function assertControlHorarioSchemaAvailable(
  queryable?: ControlHorarioQueryable,
): Promise<ControlHorarioSchemaAvailability> {
  const placeholders = CONTROL_HORARIO_REQUIRED_TABLES.map(() => "?").join(", ");
  const rows = await selectControlHorario<ControlHorarioTableRow>(
    `SELECT table_name AS tableName
     FROM information_schema.tables
     WHERE table_schema = DATABASE() AND table_name IN (${placeholders})`,
    CONTROL_HORARIO_REQUIRED_TABLES,
    queryable,
  );
  const available = new Set(rows.map((row) => row.tableName));
  const missingTables = CONTROL_HORARIO_REQUIRED_TABLES.filter((table) => !available.has(table));
  if (missingTables.length) {
    throw new ControlHorarioDomainError(
      "CONTROL_HORARIO_SCHEMA_UNAVAILABLE",
      "El sistema de jornadas no está disponible en esta base de datos.",
      { missingTables },
    );
  }
  return { available: true, tables: CONTROL_HORARIO_REQUIRED_TABLES };
}

/**
 * The write contract is intentionally stricter than table availability. These
 * columns and the unique active-key index were confirmed through production
 * metadata on 2026-09-24; a missing piece blocks writes before the first DML.
 */
export async function assertControlHorarioWriteContract(
  queryable?: ControlHorarioQueryable,
): Promise<ControlHorarioSchemaAvailability> {
  const availability = await assertControlHorarioSchemaAvailable(queryable);
  const placeholders = CONTROL_HORARIO_REQUIRED_WORK_LOG_COLUMNS.map(() => "?").join(", ");
  const columns = await selectControlHorario<{ columnName: string; isNullable: string }>(
    `SELECT column_name AS columnName, is_nullable AS isNullable
     FROM information_schema.columns
     WHERE table_schema = DATABASE() AND table_name = 'work_logs' AND column_name IN (${placeholders})`,
    CONTROL_HORARIO_REQUIRED_WORK_LOG_COLUMNS,
    queryable,
  );
  const availableColumns = new Set(columns.map((column) => column.columnName));
  const missingColumns = CONTROL_HORARIO_REQUIRED_WORK_LOG_COLUMNS
    .filter((column) => !availableColumns.has(column));
  const indexes = await selectControlHorario<{ indexName: string }>(
    `SELECT index_name AS indexName
     FROM information_schema.statistics
     WHERE table_schema = DATABASE() AND table_name = 'work_logs' AND non_unique = 0
     GROUP BY index_name
     HAVING COUNT(*) = 1 AND MAX(column_name) = 'active_key' AND COUNT(sub_part) = 0`,
    [],
    queryable,
  );
  const activeKeyNullable = columns.some((column) => column.columnName === "active_key" && column.isNullable === "YES");
  if (missingColumns.length || indexes.length === 0 || !activeKeyNullable) {
    throw new ControlHorarioDomainError(
      "CONTROL_HORARIO_SCHEMA_UNAVAILABLE",
      "El contrato de escritura de jornadas no está disponible en esta base de datos.",
      { missingTables: missingColumns.length ? missingColumns : ["work_logs.active_key nullable and unique"] },
    );
  }
  return availability;
}
