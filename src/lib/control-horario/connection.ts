import "server-only";

import { getCalendarMariaDbPool } from "@/lib/database/mariadb-pool";

import { ControlHorarioDomainError } from "@/lib/control-horario/errors";
import type { ControlHorarioConfig, ControlHorarioQueryable } from "@/lib/control-horario/types";

/** The driver accepts mariadb:// while Prisma configuration conventionally uses mysql://. */
export function normalizeControlHorarioConnectionUrl(value: string) {
  return value.replace(/^mysql:/i, "mariadb:");
}

/**
 * Resolves only server-side configuration. The dedicated URL makes it possible
 * to use a least-privilege reader outside shared-write transactions; the main
 * Calendar URL is the safe default when both applications use one schema.
 */
export function getControlHorarioConfig(
  values: Record<string, string | undefined> = process.env,
): ControlHorarioConfig {
  const rawFlag = values.CONTROL_HORARIO_WORK_LOG_WRITES_ENABLED?.trim();
  if (rawFlag && rawFlag !== "true" && rawFlag !== "false") {
    throw new ControlHorarioDomainError("CONTROL_HORARIO_WRITES_FLAG_INVALID");
  }

  const databaseUrl = values.CONTROL_HORARIO_DATABASE_URL?.trim()
    || values.LEGACY_DATABASE_URL?.trim()
    || values.DATABASE_URL?.trim();

  const writesEnabled = rawFlag === "true";
  // A disabled rollout must not make the established transition writer depend
  // on an optional Control Horario connection being configured.
  if (!databaseUrl && !writesEnabled) {
    return { databaseUrl: "", writesEnabled: false };
  }
  if (!databaseUrl) {
    throw new ControlHorarioDomainError("CONTROL_HORARIO_DATABASE_URL_REQUIRED");
  }

  return { databaseUrl, writesEnabled };
}

/**
 * A Prisma transaction can include raw legacy SQL only when it targets the
 * same database schema. A separate reader URL may use different credentials,
 * but not another host/port/database for shared writes.
 */
export function assertControlHorarioTransactionCompatible(
  values: Record<string, string | undefined> = process.env,
) {
  const config = getControlHorarioConfig(values);
  if (!config.writesEnabled) {
    throw new ControlHorarioDomainError("CONTROL_HORARIO_WRITE_DISABLED");
  }
  assertSameCalendarDatabase(config.databaseUrl, values);
}

/**
 * Existing shared rows remain writable during rollback. This check deliberately
 * omits the create-writes flag while retaining the same-transaction guarantee.
 */
export function assertControlHorarioSharedMutationCompatible(
  values: Record<string, string | undefined> = process.env,
) {
  const config = getControlHorarioConfig(values);
  if (!config.databaseUrl) {
    throw new ControlHorarioDomainError("CONTROL_HORARIO_DATABASE_URL_REQUIRED");
  }
  assertSameCalendarDatabase(config.databaseUrl, values);
}

function assertSameCalendarDatabase(
  sharedDatabaseUrl: string,
  values: Record<string, string | undefined>,
) {
  const calendarUrl = values.DATABASE_URL?.trim();
  if (!calendarUrl) throw new ControlHorarioDomainError("CONTROL_HORARIO_DATABASE_URL_REQUIRED");
  const shared = new URL(sharedDatabaseUrl);
  const calendar = new URL(calendarUrl);
  if (
    shared.hostname !== calendar.hostname
    || (shared.port || "3306") !== (calendar.port || "3306")
    || shared.pathname !== calendar.pathname
  ) {
    throw new ControlHorarioDomainError("CONTROL_HORARIO_TRANSACTION_UNAVAILABLE");
  }
}

/**
 * The reader must never receive a mutation statement. Queries are kept in the
 * adapter and the check prevents accidental future writes through this pool.
 */
export function assertControlHorarioReadOnlySql(sql: string) {
  const statement = sql.trim();
  if (!/^SELECT\b/i.test(statement) || statement.includes(";")) {
    throw new Error("CONTROL_HORARIO_QUERY_MUST_BE_SELECT");
  }
}

function getPool() {
  const { databaseUrl } = getControlHorarioConfig();
  return getCalendarMariaDbPool(normalizeControlHorarioConnectionUrl(databaseUrl));
}

export async function selectControlHorario<T>(
  sql: string,
  values: readonly unknown[] = [],
  queryable: ControlHorarioQueryable = getPool(),
): Promise<T[]> {
  assertControlHorarioReadOnlySql(sql);
  return queryable.query<T>(sql, values);
}
