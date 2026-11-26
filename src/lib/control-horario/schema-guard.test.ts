import { describe, expect, it } from "vitest";

import {
  assertControlHorarioSchemaAvailable,
  assertControlHorarioWriteContract,
  CONTROL_HORARIO_REQUIRED_TABLES,
} from "@/lib/control-horario/schema-guard";

describe("Control Horario schema guard", () => {
  it("accepts the confirmed required table names using one parameterized read-only query", async () => {
    const query = async <T>() => CONTROL_HORARIO_REQUIRED_TABLES.map((tableName) => ({ tableName })) as T[];
    await expect(assertControlHorarioSchemaAvailable({ query })).resolves.toMatchObject({
      available: true,
      tables: CONTROL_HORARIO_REQUIRED_TABLES,
    });
  });

  it("requires the production-confirmed work_logs columns and unique active key before writes", async () => {
    const query = async <T>(sql: string) => {
      if (sql.includes("information_schema.tables")) {
        return CONTROL_HORARIO_REQUIRED_TABLES.map((tableName) => ({ tableName })) as T[];
      }
      if (sql.includes("information_schema.columns")) {
        return [
          "id", "user_id", "client_id", "client_location_id", "work_date", "timezone",
          "started_at", "ended_at", "duration_minutes", "status", "completed_at", "active_key",
          "machine_reference", "location", "description", "created_at", "updated_at", "start_reset_used_at", "draft_notified_at",
        ].map((columnName) => ({ columnName, isNullable: "YES" })) as T[];
      }
      return [{ indexName: "work_logs_active_key_unique", nonUnique: 0 }] as T[];
    };

    await expect(assertControlHorarioWriteContract({ query })).resolves.toMatchObject({ available: true });
  });

  it("blocks writes when the active-key uniqueness contract is absent", async () => {
    const query = async <T>(sql: string) => {
      if (sql.includes("information_schema.tables")) {
        return CONTROL_HORARIO_REQUIRED_TABLES.map((tableName) => ({ tableName })) as T[];
      }
      if (sql.includes("information_schema.columns")) {
        return [
          "id", "user_id", "client_id", "client_location_id", "work_date", "timezone",
          "started_at", "ended_at", "duration_minutes", "status", "completed_at", "active_key",
          "machine_reference", "location", "description", "created_at", "updated_at", "start_reset_used_at", "draft_notified_at",
        ].map((columnName) => ({ columnName, isNullable: "YES" })) as T[];
      }
      return [] as T[];
    };

    await expect(assertControlHorarioWriteContract({ query })).rejects.toMatchObject({
      code: "CONTROL_HORARIO_SCHEMA_UNAVAILABLE",
    });
  });

  it("fails with a domain code before a write when any table is missing", async () => {
    const query = async <T>() => [{ tableName: "users" }] as T[];
    await expect(assertControlHorarioSchemaAvailable({ query })).rejects.toMatchObject({
      code: "CONTROL_HORARIO_SCHEMA_UNAVAILABLE",
      missingTables: expect.arrayContaining(["work_logs"]),
    });
  });
});
