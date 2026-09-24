import "server-only";

import { createPool, type Pool } from "mariadb";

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
};

export type LegacyHistoryResult = {
  items: LegacyWorkLog[];
  total: number;
};

type Queryable = {
  query<T>(sql: string, values?: unknown[]): Promise<T[]>;
};

let cachedPool: Pool | null = null;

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
  if (!cachedPool) {
    cachedPool = createPool(normalizeLegacyConnectionUrl(requiredLegacyDatabaseUrl()));
  }
  return cachedPool;
}

function iso(value: LegacyDateValue) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function workDate(value: LegacyDateValue) {
  if (!value) return "";
  if (typeof value === "string") return value.slice(0, 10);
  return value.toISOString().slice(0, 10);
}

function validTimezone(value: string | null) {
  return value === "Europe/Madrid" || value === "America/Panama"
    ? value
    : "America/Panama";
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

const workLogSelect = `
  SELECT wl.id, wl.user_id, u.name AS technician_name, u.email AS technician_email,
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
    WHERE work_log_id IN (${placeholders})
    ORDER BY created_at ASC`, workLogIds);
  return rows.reduce((result, row) => {
    const attachment = mapAttachment(row);
    const current = result.get(attachment.workLogId) ?? [];
    current.push(attachment);
    result.set(attachment.workLogId, current);
    return result;
  }, new Map<string, LegacyWorkLogAttachment[]>());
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
  const rows = await select<RawLegacyWorkLog>(queryable,
    `${workLogSelect}${where.sql} ORDER BY wl.work_date DESC, wl.started_at DESC LIMIT ?`,
    [...where.values, Math.max(1, Math.min(input.take, 1_000))],
  );
  const attachments = await readAttachments(queryable, rows.map((row) => String(row.id)));
  return {
    total: Number(countRows[0]?.total ?? 0),
    items: rows.map((row) => mapWorkLog(row, attachments.get(String(row.id)) ?? [])),
  };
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
  const rows = await select<RawLegacyWorkLog>(queryable, `${workLogSelect}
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
    LIMIT 1`, [email.trim().toLowerCase()]);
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

export async function closeLegacyReaderForTests() {
  if (!cachedPool) return;
  const pool = cachedPool;
  cachedPool = null;
  await pool.end();
}
