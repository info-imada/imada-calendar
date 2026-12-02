import "server-only";
import { effectiveTimezone } from "@/lib/dates/timezone";

import type { HistoryBoundary } from "@/lib/work-logs/history-cursor";
import { confirmedSharedAttachmentSql } from "@/lib/control-horario/attachment-confirmation";

import {
  closeCalendarMariaDbPoolForTests,
  getCalendarMariaDbPool,
} from "@/lib/database/mariadb-pool";

export const CONTROL_HORARIO_SOURCE = "control_horario";

export type LegacyWorkLogStatus =
  | "IN_PROGRESS"
  | "COMPLETION_PENDING"
  | "COMPLETED";

type LegacyDateValue = Date | string | null;

export type LegacyUser = {
  id: string;
  name: string;
  email: string;
  passwordHash: string | null;
  isActive: boolean;
  timezone: string;
  roles: string[];
};

export class LegacyUserEmailAmbiguousError extends Error {
  readonly code = "LEGACY_USER_EMAIL_AMBIGUOUS" as const;

  constructor() {
    super("More than one legacy user matches the activation email");
    this.name = "LegacyUserEmailAmbiguousError";
  }
}

export type LegacyWorkLogAttachment = {
  id: string;
  workLogId: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  referenceUrl: string | null;
};

export type LegacyWorkLog = {
  id: string;
  legacyUserId: string;
  technician: { name: string; email: string };
  customer: { id: string; name: string } | null;
  customerLocation: { id: string; name: string } | null;
  workDate: string;
  timezone: string;
  startedAt: string;
  endedAt: string | null;
  durationMinutes: number | null;
  startResetUsedAt?: string | null;
  status: LegacyWorkLogStatus;
  completedAt: string | null;
  machineReference: string | null;
  location: string | null;
  description: string | null;
  createdAt: string;
  updatedAt: string;
  attachments: LegacyWorkLogAttachment[];
};

type RawLegacyWorkLog = {
  id: string | number;
  user_id: string | number;
  technician_name: string;
  technician_email: string;
  customer_id: string | number | null;
  customer_name: string | null;
  customer_location_id: string | number | null;
  customer_location_name: string | null;
  work_date: LegacyDateValue;
  timezone: string | null;
  started_at: LegacyDateValue;
  ended_at: LegacyDateValue;
  duration_minutes: number | null;
  start_reset_used_at?: LegacyDateValue;
  status: string | null;
  completed_at: LegacyDateValue;
  machine_reference: string | null;
  location: string | null;
  description: string | null;
  created_at: LegacyDateValue;
  updated_at: LegacyDateValue;
};

type RawLegacyAttachment = {
  id: string | number;
  work_log_id: string | number;
  original_name: string;
  mime_type: string;
  size_bytes: string | number;
  reference_url: string | null;
};

type RawLegacyUser = {
  id: string | number;
  name: string;
  email: string;
  password: string | null;
  is_active: boolean | number;
  timezone: string | null;
  roles: string | null;
};

type RawLegacyUserStatus = {
  id: string | number;
  is_active: boolean | number;
};

export type LegacyHistoryInput = {
  dateFrom?: string;
  dateTo?: string;
  legacyUserId?: string;
  /**
   * Used only to resolve an already-authorized, source-qualified deep link.
   * This remains a bound parameter and never replaces the owner/scope clause.
   */
  workLogId?: string;
  reference?: string;
  status?: LegacyWorkLogStatus;
  take: number;
  fullWindow?: boolean;
  boundary?: HistoryBoundary;
  legacyCustomerId?: string;
  excludingWorkLogIds?: string[];
  deniedTerritory?: { countries: string[]; teams: string[]; exemptOwner?: string };
};

export type LegacyHistoryResult = {
  items: LegacyWorkLog[];
  total: number;
};

export type LegacyWorkLogSummary = {
  userId: string;
  status: LegacyWorkLogStatus;
};

type Queryable = {
  query<T>(sql: string, values?: unknown[]): Promise<T[]>;
};

function requiredLegacyDatabaseUrl() {
  const value = process.env.CONTROL_HORARIO_DATABASE_URL?.trim()
    || process.env.LEGACY_DATABASE_URL?.trim()
    || process.env.DATABASE_URL?.trim();
  if (!value) throw new Error("LEGACY_DATABASE_URL_REQUIRED");
  return value;
}

/** The mariadb driver accepts mariadb:// while Prisma accepts mysql://. */
export function normalizeLegacyConnectionUrl(value: string) {
  return value.replace(/^mysql:/i, "mariadb:");
}

/**
 * A Calendar-only development database deliberately has none of Laravel's
 * tables. Treat only the driver signatures for a missing table as an
 * unavailable shared schema; credentials and all other database failures
 * remain visible to callers.
 */
export function isLegacySchemaUnavailableError(error: unknown) {
  if (error instanceof Error && error.message === "LEGACY_DATABASE_URL_REQUIRED") {
    return true;
  }
  if (error instanceof Error && /\b(?:no:\s*1146|SQLState:\s*42S02)\b/i.test(error.message) && /doesn't exist|does not exist/i.test(error.message)) {
    return true;
  }
  if (!error || typeof error !== "object") return false;
  const candidate = error as {
    code?: unknown;
    errno?: unknown;
    sqlState?: unknown;
  };
  return candidate.errno === 1146
    || candidate.code === "ER_NO_SUCH_TABLE"
    || candidate.sqlState === "42S02";
}

/**
 * The legacy source is read-only by contract. Reject every statement that is
 * not a single SELECT before it reaches the MariaDB driver.
 */
export function assertLegacyReadOnlySql(sql: string) {
  const statement = sql.trim();
  if (!/^SELECT\b/i.test(statement) || statement.includes(";")) {
    throw new Error("LEGACY_QUERY_MUST_BE_SELECT");
  }
}

async function select<T>(queryable: Queryable, sql: string, values: unknown[] = []) {
  assertLegacyReadOnlySql(sql);
  return queryable.query<T>(sql, values);
}

function getPool() {
  return getCalendarMariaDbPool(normalizeLegacyConnectionUrl(requiredLegacyDatabaseUrl()));
}

function iso(value: LegacyDateValue) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(value) ? value.replace(" ", "T") + "Z" : value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function workDate(value: LegacyDateValue) {
  if (!value) return "";
  if (typeof value === "string") return value.slice(0, 10);
  return value.toISOString().slice(0, 10);
}

function validTimezone(value: string | null) {
  return effectiveTimezone(value);
}

export function normalizeLegacyPasswordHash(value: string) {
  return value.replace(/^\$2y\$/, "$2b$");
}

/**
 * Legacy objects stay in their original storage. Calendar only exposes a
 * reference when its HTTPS origin has been explicitly allow-listed.
 */
export function safeLegacyAttachmentReferenceUrl(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    const allowedOrigins = (process.env.LEGACY_ATTACHMENT_ALLOWED_ORIGINS ?? "")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean);
    return url.protocol === "https:" && allowedOrigins.includes(url.origin) ? url.toString() : null;
  } catch {
    return null;
  }
}

export function mapLegacyWorkLogStatus(input: {
  endedAt: LegacyDateValue;
  status: string | null;
  completedAt: LegacyDateValue;
}): LegacyWorkLogStatus {
  if (!input.endedAt) return "IN_PROGRESS";
  if (input.status?.toLowerCase() === "completed" || input.completedAt) {
    return "COMPLETED";
  }
  return "COMPLETION_PENDING";
}

function mapAttachment(row: RawLegacyAttachment): LegacyWorkLogAttachment {
  return {
    id: String(row.id),
    workLogId: String(row.work_log_id),
    originalName: row.original_name,
    mimeType: row.mime_type,
    sizeBytes: Number(row.size_bytes),
    referenceUrl: safeLegacyAttachmentReferenceUrl(row.reference_url),
  };
}

function mapWorkLog(row: RawLegacyWorkLog, attachments: LegacyWorkLogAttachment[]): LegacyWorkLog {
  const id = String(row.id);
  const startedAt = iso(row.started_at);
  const createdAt = iso(row.created_at);
  if (!startedAt || !createdAt) throw new Error("LEGACY_WORK_LOG_INVALID_TIMESTAMP");
  return {
    id,
    legacyUserId: String(row.user_id),
    technician: { name: row.technician_name, email: row.technician_email.toLowerCase() },
    customer: row.customer_id && row.customer_name
      ? { id: String(row.customer_id), name: row.customer_name }
      : null,
    customerLocation: row.customer_location_id && row.customer_location_name
      ? { id: String(row.customer_location_id), name: row.customer_location_name }
      : null,
    workDate: workDate(row.work_date),
    timezone: validTimezone(row.timezone),
    startedAt,
    endedAt: iso(row.ended_at),
    durationMinutes: row.duration_minutes,
    startResetUsedAt: iso(row.start_reset_used_at ?? null),
    status: mapLegacyWorkLogStatus({
      endedAt: row.ended_at,
      status: row.status,
      completedAt: row.completed_at,
    }),
    completedAt: iso(row.completed_at),
    machineReference: row.machine_reference,
    location: row.location,
    description: row.description,
    createdAt,
    updatedAt: iso(row.updated_at) ?? createdAt,
    attachments,
  };
}

function historyWhere(input: LegacyHistoryInput) {
  const clauses: string[] = [];
  const values: unknown[] = [];
  if (input.legacyUserId) {
    clauses.push("wl.user_id = ?");
    values.push(input.legacyUserId);
  }
  if (input.deniedTerritory) {
    const { countries, teams, exemptOwner } = input.deniedTerritory;
    const denied: string[] = [];
    const ids: string[] = [];
    if (countries.length) {
      denied.push(`a.countryId IN (${countries.map(() => "?").join(", ")})`);
      ids.push(...countries);
    }
    if (teams.length) {
      denied.push(`a.teamId IN (${teams.map(() => "?").join(", ")})`);
      ids.push(...teams);
    }
    if (denied.length) {
      const scoped = `NOT EXISTS (SELECT 1 FROM calendar_control_horario_work_log_links l
        INNER JOIN calendar_activities a ON a.id = l.activityId
        WHERE l.workLogId = wl.id AND (${denied.join(" OR ")}))`;
      clauses.push(exemptOwner ? `(wl.user_id = ? OR ${scoped})` : scoped);
      values.push(...(exemptOwner ? [exemptOwner, ...ids] : ids));
    }
  }
  if (input.legacyCustomerId) {
    clauses.push("wl.client_id = ?");
    values.push(input.legacyCustomerId);
  }
  if (input.excludingWorkLogIds?.length) {
    clauses.push(`wl.id NOT IN (${input.excludingWorkLogIds.map(() => "?").join(", ")})`);
    values.push(...input.excludingWorkLogIds);
  }
  if (input.workLogId) {
    clauses.push("wl.id = ?");
    values.push(input.workLogId);
  }
  if (input.dateFrom) {
    clauses.push("wl.work_date >= ?");
    values.push(input.dateFrom);
  }
  if (input.dateTo) {
    clauses.push("wl.work_date <= ?");
    values.push(input.dateTo);
  }
  if (input.reference?.trim()) {
    clauses.push("wl.machine_reference LIKE ?");
    values.push(`%${input.reference.trim()}%`);
  }
  if (input.status === "IN_PROGRESS") {
    clauses.push("wl.ended_at IS NULL");
  } else if (input.status === "COMPLETED") {
    clauses.push("(LOWER(wl.status) = 'completed' OR wl.completed_at IS NOT NULL)");
  } else if (input.status === "COMPLETION_PENDING") {
    clauses.push("wl.ended_at IS NOT NULL AND LOWER(wl.status) <> 'completed' AND wl.completed_at IS NULL");
  }
  return {
    sql: clauses.length ? ` WHERE ${clauses.join(" AND ")}` : "",
    values,
  };
}

const workLogSelect = (active = false) => `
  SELECT ${active ? "wl.start_reset_used_at, " : ""}wl.id, wl.user_id, u.name AS technician_name, u.email AS technician_email,
    wl.client_id AS customer_id, c.name AS customer_name,
    wl.client_location_id AS customer_location_id, cl.name AS customer_location_name,
    wl.work_date, wl.timezone, wl.started_at, wl.ended_at, wl.duration_minutes,
    wl.status, wl.completed_at, wl.machine_reference, wl.location, wl.description,
    wl.created_at, wl.updated_at
  FROM work_logs wl
  INNER JOIN users u ON u.id = wl.user_id
  LEFT JOIN contacts c ON c.id = wl.client_id
  LEFT JOIN client_locations cl ON cl.id = wl.client_location_id`;

async function readAttachments(queryable: Queryable, workLogIds: string[]) {
  if (!workLogIds.length) return new Map<string, LegacyWorkLogAttachment[]>();
  const placeholders = workLogIds.map(() => "?").join(", ");
  const rows = await select<RawLegacyAttachment>(queryable, `
    SELECT id, work_log_id, original_name, mime_type, size_bytes, reference_url
    FROM work_log_attachments
    WHERE work_log_id IN (${placeholders}) AND ${confirmedSharedAttachmentSql}
    ORDER BY created_at ASC`, workLogIds);
  return rows.reduce((result, row) => {
    const attachment = mapAttachment(row);
    const current = result.get(attachment.workLogId) ?? [];
    current.push(attachment);
    result.set(attachment.workLogId, current);
    return result;
  }, new Map<string, LegacyWorkLogAttachment[]>());
}

/** Lightweight, read-only lookup for Calendar activity links. Never interpolates an ID. */
export async function readLegacyWorkLogSummaries(
  workLogIds: string[],
  queryable: Queryable = getPool(),
): Promise<Map<string, LegacyWorkLogSummary>> {
  const ids = [...new Set(workLogIds.filter((id) => /^\d+$/.test(id)))];
  if (!ids.length) return new Map();
  const placeholders = ids.map(() => "?").join(", ");
  const rows = await select<{
    id: string | number;
    user_id: string | number;
    status: string | null;
    ended_at: LegacyDateValue;
    completed_at: LegacyDateValue;
  }>(queryable, `SELECT wl.id, wl.user_id, wl.status, wl.ended_at, wl.completed_at
    FROM work_logs wl WHERE wl.id IN (${placeholders})`, ids);
  return new Map(rows.map((row) => [String(row.id), {
    userId: String(row.user_id),
    status: mapLegacyWorkLogStatus({
      endedAt: row.ended_at,
      status: row.status,
      completedAt: row.completed_at,
    }),
  }]));
}

function historyBoundarySql(boundary: HistoryBoundary | undefined) {
  if (!boundary) return { clause: "", values: [] };
  const { cursor, backwards } = boundary;
  const operator = backwards ? ">" : "<";
  const start = new Date(cursor.start);
  const equal = cursor.source === "CONTROL_HORARIO"
    ? ` OR (wl.work_date = ? AND wl.started_at = ? AND wl.id ${operator} ?)`
    : backwards ? "" : " OR (wl.work_date = ? AND wl.started_at = ?)";
  const equalValues = cursor.source === "CONTROL_HORARIO" ? [cursor.day, start, cursor.id]
    : backwards ? [] : [cursor.day, start];
  return {
    clause: `(wl.work_date ${operator} ? OR (wl.work_date = ? AND wl.started_at ${operator} ?)${equal})`,
    values: [cursor.day, cursor.day, start, ...equalValues],
  };
}

export async function readLegacyHistory(
  input: LegacyHistoryInput,
  queryable: Queryable = getPool(),
): Promise<LegacyHistoryResult> {
  const where = historyWhere(input);
  const countRows = await select<{ total: string | number }>(queryable,
    `SELECT COUNT(*) AS total FROM work_logs wl${where.sql}`,
    where.values,
  );
  const total = Number(countRows[0]?.total ?? 0);
  const boundary = historyBoundarySql(input.boundary);
  const filter = boundary.clause ? `${where.sql}${where.sql ? " AND " : " WHERE "}${boundary.clause}` : where.sql;
  const direction = input.boundary?.backwards ? "ASC" : "DESC";
  const limit = Math.min(Math.max(1, input.take), input.fullWindow ? Math.max(1, total) : 1_000);
  const items: LegacyWorkLog[] = [];
  for (let offset = 0; offset < limit; offset += 1_000) {
    const take = Math.min(1_000, limit - offset);
    const rows = await select<RawLegacyWorkLog>(queryable,
      `${workLogSelect()}${filter} ORDER BY wl.work_date ${direction}, wl.started_at ${direction}, wl.id ${direction} LIMIT ? OFFSET ?`,
      [...where.values, ...boundary.values, take, offset],
    );
    const attachments = await readAttachments(queryable, rows.map((row) => String(row.id)));
    items.push(...rows.map((row) => mapWorkLog(row, attachments.get(String(row.id)) ?? [])));
    if (rows.length < take) break;
  }
  return { total, items };
}

/**
 * Shared Calendar writes keep Laravel's active_key contract. This dedicated
 * read avoids loading arbitrary history just to restore the active UI after a
 * refresh. It remains a single parameterized SELECT path.
 */
export async function readLegacyActiveWorkLog(
  legacyUserId: string,
  queryable: Queryable = getPool(),
): Promise<LegacyWorkLog | null> {
  const rows = await select<RawLegacyWorkLog>(queryable, `${workLogSelect(true)}
    WHERE wl.user_id = ? AND wl.active_key IS NOT NULL
    ORDER BY wl.started_at DESC
    LIMIT 1`, [legacyUserId]);
  const row = rows[0];
  if (!row) return null;
  const attachments = await readAttachments(queryable, [String(row.id)]);
  return mapWorkLog(row, attachments.get(String(row.id)) ?? []);
}

export async function findLegacyUserByEmail(
  email: string,
  queryable: Queryable = getPool(),
): Promise<LegacyUser | null> {
  const rows = await select<RawLegacyUser>(queryable, `
    SELECT u.id, u.name, u.email, u.password, u.is_active, u.timezone,
      GROUP_CONCAT(DISTINCT r.name ORDER BY r.name SEPARATOR ',') AS roles
    FROM users u
    LEFT JOIN model_has_roles mr ON mr.model_id = u.id AND mr.model_type = 'App\\\\Models\\\\User'
    LEFT JOIN roles r ON r.id = mr.role_id
    WHERE LOWER(u.email) = LOWER(?)
    GROUP BY u.id, u.name, u.email, u.password, u.is_active, u.timezone
    LIMIT 2`, [email.trim().toLowerCase()]);
  if (rows.length > 1) throw new LegacyUserEmailAmbiguousError();
  const row = rows[0];
  if (!row) return null;
  return {
    id: String(row.id),
    name: row.name,
    email: row.email.toLowerCase(),
    passwordHash: row.password,
    isActive: Boolean(row.is_active),
    timezone: validTimezone(row.timezone),
    roles: row.roles?.split(",").map((role) => role.trim().toLowerCase()).filter(Boolean) ?? [],
  };
}

/**
 * Rechecks the active flag by stable legacy ID without selecting credentials or
 * personal profile fields. A malformed ID is rejected before it reaches SQL.
 */
export async function isLegacyUserActiveById(
  legacyUserId: string,
  queryable: Queryable = getPool(),
): Promise<boolean> {
  if (!/^\d+$/.test(legacyUserId) || BigInt(legacyUserId) <= 0n) return false;
  const rows = await select<RawLegacyUserStatus>(queryable,
    "SELECT id, is_active FROM users WHERE id = ? LIMIT 1",
    [legacyUserId],
  );
  return Boolean(rows[0]?.is_active);
}

export async function readLegacyCredentialById(legacyUserId: string, queryable?: Queryable) {
  if (!/^[1-9][0-9]{0,19}$/.test(legacyUserId) || BigInt(legacyUserId) > 18_446_744_073_709_551_615n) {
    return null;
  }
  const rows = await select<{
    id: bigint | string | number;
    password: string | null;
    is_active: unknown;
    must_change_password: unknown;
  }>(
    queryable ?? getPool(),
    "SELECT id, password, is_active, must_change_password FROM users WHERE id = ? LIMIT 2",
    [legacyUserId],
  );
  const row = rows[0];
  if (rows.length !== 1 || String(row.id) !== legacyUserId ||
      (row.is_active !== 1 && row.is_active !== 1n && row.is_active !== true)) return null;
  if (row.must_change_password === true || row.must_change_password === 1 || row.must_change_password === 1n) {
    return { password: row.password, mustChangePassword: true };
  }
  if (row.must_change_password === false || row.must_change_password === 0 || row.must_change_password === 0n) {
    return { password: row.password, mustChangePassword: false };
  }
  return null;
}

export async function closeLegacyReaderForTests() {
  await closeCalendarMariaDbPoolForTests(normalizeLegacyConnectionUrl(requiredLegacyDatabaseUrl()));
}
