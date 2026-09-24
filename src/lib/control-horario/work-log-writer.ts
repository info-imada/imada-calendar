import "server-only";

import type { Prisma } from "@prisma/client";

import { buildControlHorarioActiveKey } from "@/lib/control-horario/work-log-mapper";
import { ControlHorarioDomainError } from "@/lib/control-horario/errors";

export type ControlHorarioSqlExecutor = {
  execute(sql: string, values: readonly unknown[]): Promise<unknown>;
  query<T>(sql: string, values?: readonly unknown[]): Promise<T[]>;
};

/**
 * Prisma does not model Laravel tables. Its transaction connection can still
 * run a fixed, parameterized query, which keeps the legacy insert and the
 * Calendar bridge/audit/activity updates inside one real database transaction.
 * `sql` values are module constants; external values are always separate args.
 */
export function createPrismaControlHorarioExecutor(
  transaction: Prisma.TransactionClient,
): ControlHorarioSqlExecutor {
  return {
    execute(sql: string, values: readonly unknown[]) {
      return transaction.$executeRawUnsafe(sql, ...values);
    },
    query<T>(sql: string, values: readonly unknown[] = []) {
      return transaction.$queryRawUnsafe<T[]>(sql, ...values);
    },
  };
}

export type CreateControlHorarioWorkLogInput = {
  legacyUserId: bigint;
  legacyCustomerId: bigint | null;
  legacyLocationId: bigint | null;
  workDate: string;
  timezone: string;
  startedAt: Date;
  machineReference: string | null;
  location: string | null;
  description: string | null;
};

export type UpdateControlHorarioWorkLogInput = {
  workLogId: bigint;
  legacyUserId: bigint;
  legacyCustomerId: bigint | null;
  legacyLocationId: bigint | null;
  machineReference: string | null;
  location: string | null;
  description: string | null;
  markDraftNotified: boolean;
};

export type FinishControlHorarioWorkLogInput = {
  workLogId: bigint;
  legacyUserId: bigint;
  endedAt: Date;
  durationMinutes: number;
};

export type CompleteControlHorarioWorkLogInput = {
  workLogId: bigint;
  legacyUserId: bigint;
  legacyCustomerId: bigint;
  legacyLocationId: bigint | null;
  machineReference: string;
  location: string | null;
  description: string;
  completedAt: Date;
};

/** Confirmed from production metadata on 2026-09-24; no Laravel DDL is owned by Calendar. */
export type CreateControlHorarioWorkLogAttachmentInput = {
  workLogId: bigint;
  legacyUserId: bigint;
  uploadUuid: string;
  objectKey: string;
  referenceUrl?: string | null;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  etag?: string | null;
};

export type ControlHorarioWorkLogAttachment = {
  id: bigint;
  workLogId: bigint | null;
  legacyUserId: bigint;
  uploadUuid: string;
  objectKey: string;
  referenceUrl: string | null;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  etag: string | null;
};

export type ControlHorarioOwnedWorkLog = {
  workLogId: bigint;
  legacyUserId: bigint;
  legacyCustomerId: bigint | null;
  legacyLocationId: bigint | null;
  workDate: string;
  timezone: string;
  startedAt: Date;
  endedAt: Date | null;
  completedAt: Date | null;
  durationMinutes: number | null;
  status: "in_progress" | "completion_pending" | "completed";
  activeKey: string | null;
  draftNotifiedAt: Date | null;
  machineReference: string | null;
  location: string | null;
  description: string | null;
};

type InsertedIdRow = { id: string | number | bigint };

type ControlHorarioAttachmentRow = {
  id: string | number | bigint;
  workLogId: string | number | bigint | null;
  userId: string | number | bigint;
  uploadUuid: string;
  objectKey: string;
  referenceUrl: string | null;
  originalName: string;
  mimeType: string;
  sizeBytes: string | number | bigint;
  etag: string | null;
};

type ControlHorarioOwnedWorkLogRow = {
  id: string | number | bigint;
  userId: string | number | bigint;
  clientId: string | number | bigint | null;
  clientLocationId: string | number | bigint | null;
  workDate: Date | string;
  timezone: string;
  startedAt: Date;
  endedAt: Date | null;
  completedAt: Date | null;
  durationMinutes: number | null;
  status: string;
  activeKey: string | null;
  draftNotifiedAt: Date | null;
  machineReference: string | null;
  location: string | null;
  description: string | null;
};

function isDuplicateActiveKey(error: unknown) {
  return typeof error === "object"
    && error !== null
    && "code" in error
    && ((error as { code?: string }).code === "ER_DUP_ENTRY" || (error as { code?: string }).code === "P2002");
}

function affectedRows(result: unknown) {
  return typeof result === "number" ? result : 0;
}

function mutationFailure(error: unknown): never {
  if (error instanceof ControlHorarioDomainError) throw error;
  throw new ControlHorarioDomainError("CONTROL_HORARIO_WRITE_FAILED", undefined, { cause: error });
}

function requiredBigInt(value: string | number | bigint, field: string) {
  if (!/^\d+$/.test(String(value))) {
    throw new ControlHorarioDomainError("CONTROL_HORARIO_WRITE_FAILED", `Invalid ${field}`);
  }
  return BigInt(value);
}

function optionalBigInt(value: string | number | bigint | null) {
  return value === null ? null : requiredBigInt(value, "legacy foreign key");
}

function asWorkDate(value: Date | string) {
  return value instanceof Date ? value.toISOString().slice(0, 10) : value.slice(0, 10);
}

/** Locks and reads an owned row before a shared lifecycle mutation. */
export async function readControlHorarioWorkLogForOwner(
  executor: ControlHorarioSqlExecutor,
  input: { workLogId: bigint; legacyUserId: bigint },
): Promise<ControlHorarioOwnedWorkLog | null> {
  const rows = await executor.query<ControlHorarioOwnedWorkLogRow>(
    `SELECT id, user_id AS userId, client_id AS clientId, client_location_id AS clientLocationId,
      work_date AS workDate, timezone, started_at AS startedAt, ended_at AS endedAt, completed_at AS completedAt,
      duration_minutes AS durationMinutes, status, active_key AS activeKey,
      draft_notified_at AS draftNotifiedAt, machine_reference AS machineReference,
      location, description
     FROM work_logs
     WHERE id = ? AND user_id = ?
     LIMIT 1 FOR UPDATE`,
    [input.workLogId.toString(), input.legacyUserId.toString()],
  );
  const row = rows[0];
  if (!row) return null;
  const status = row.status.toLowerCase();
  if (status !== "in_progress" && status !== "completion_pending" && status !== "completed") {
    throw new ControlHorarioDomainError("CONTROL_HORARIO_WRITE_FAILED", "Unsupported Control Horario status");
  }
  return {
    workLogId: requiredBigInt(row.id, "work log id"),
    legacyUserId: requiredBigInt(row.userId, "legacy user id"),
    legacyCustomerId: optionalBigInt(row.clientId),
    legacyLocationId: optionalBigInt(row.clientLocationId),
    workDate: asWorkDate(row.workDate),
    timezone: row.timezone,
    startedAt: row.startedAt,
    endedAt: row.endedAt,
    completedAt: row.completedAt,
    durationMinutes: row.durationMinutes,
    status,
    activeKey: row.activeKey,
    draftNotifiedAt: row.draftNotifiedAt,
    machineReference: row.machineReference,
    location: row.location,
    description: row.description,
  };
}

/**
 * Writes only the documented shared-work-log contract. This function receives
 * a transaction-scoped executor from the adapter; no caller can interpolate
 * values or bypass the active-key invariant.
 */
export async function createControlHorarioWorkLog(
  executor: ControlHorarioSqlExecutor,
  input: CreateControlHorarioWorkLogInput,
): Promise<{ workLogId: bigint }> {
  try {
    await executor.execute(
      `INSERT INTO work_logs (
        user_id, client_id, client_location_id, work_date, timezone, started_at,
        status, active_key, machine_reference, location, description, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      [
        input.legacyUserId.toString(),
        input.legacyCustomerId?.toString() ?? null,
        input.legacyLocationId?.toString() ?? null,
        input.workDate,
        input.timezone,
        input.startedAt,
        "in_progress",
        buildControlHorarioActiveKey(input.legacyUserId),
        input.machineReference,
        input.location,
        input.description,
      ],
    );
  } catch (error) {
    if (isDuplicateActiveKey(error)) {
      throw new ControlHorarioDomainError("ACTIVE_WORK_LOG_EXISTS");
    }
    throw new ControlHorarioDomainError("CONTROL_HORARIO_WRITE_FAILED", undefined, { cause: error });
  }

  const rows = await executor.query<InsertedIdRow>("SELECT LAST_INSERT_ID() AS id");
  const id = rows[0]?.id;
  if (id === undefined || !/^\d+$/.test(String(id))) {
    throw new ControlHorarioDomainError("CONTROL_HORARIO_WRITE_FAILED");
  }
  return { workLogId: BigInt(id) };
}

/** Updates draft data in-place; ownership and the unfinished lifecycle are both SQL predicates. */
export async function updateControlHorarioWorkLog(
  executor: ControlHorarioSqlExecutor,
  input: UpdateControlHorarioWorkLogInput,
): Promise<void> {
  try {
    const result = await executor.execute(
      `UPDATE work_logs
       SET client_id = ?, client_location_id = ?, machine_reference = ?, location = ?, description = ?,
           draft_notified_at = CASE WHEN ? THEN COALESCE(draft_notified_at, CURRENT_TIMESTAMP) ELSE draft_notified_at END,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND user_id = ? AND status IN ('in_progress', 'completion_pending')`,
      [
        input.legacyCustomerId?.toString() ?? null,
        input.legacyLocationId?.toString() ?? null,
        input.machineReference,
        input.location,
        input.description,
        input.markDraftNotified,
        input.workLogId.toString(),
        input.legacyUserId.toString(),
      ],
    );
    if (affectedRows(result) !== 1) {
      throw new ControlHorarioDomainError("CONTROL_HORARIO_WORK_LOG_STATE_CONFLICT");
    }
  } catch (error) {
    mutationFailure(error);
  }
}

/** The active key stays allocated through completion_pending, matching the confirmed Laravel contract. */
export async function finishControlHorarioWorkLog(
  executor: ControlHorarioSqlExecutor,
  input: FinishControlHorarioWorkLogInput,
): Promise<void> {
  try {
    const result = await executor.execute(
      `UPDATE work_logs
       SET ended_at = ?, duration_minutes = ?, status = 'completion_pending', updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND user_id = ? AND status = 'in_progress' AND active_key IS NOT NULL`,
      [
        input.endedAt,
        input.durationMinutes,
        input.workLogId.toString(),
        input.legacyUserId.toString(),
      ],
    );
    if (affectedRows(result) !== 1) {
      throw new ControlHorarioDomainError("CONTROL_HORARIO_WORK_LOG_STATE_CONFLICT");
    }
  } catch (error) {
    mutationFailure(error);
  }
}

/** Completion is the only shared lifecycle transition that releases the active-key lock. */
export async function completeControlHorarioWorkLog(
  executor: ControlHorarioSqlExecutor,
  input: CompleteControlHorarioWorkLogInput,
): Promise<void> {
  try {
    const result = await executor.execute(
      `UPDATE work_logs
       SET client_id = ?, client_location_id = ?, machine_reference = ?, location = ?, description = ?,
           status = 'completed', completed_at = ?, active_key = NULL, updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND user_id = ? AND status = 'completion_pending' AND ended_at IS NOT NULL`,
      [
        input.legacyCustomerId.toString(),
        input.legacyLocationId?.toString() ?? null,
        input.machineReference,
        input.location,
        input.description,
        input.completedAt,
        input.workLogId.toString(),
        input.legacyUserId.toString(),
      ],
    );
    if (affectedRows(result) !== 1) {
      throw new ControlHorarioDomainError("CONTROL_HORARIO_WORK_LOG_STATE_CONFLICT");
    }
  } catch (error) {
    mutationFailure(error);
  }
}

/**
 * Creates attachment metadata only for an already-owned shared work log.
 * Object bytes remain in R2; all values are parameterized and the caller owns
 * the surrounding transaction with Calendar's bridge/audit state.
 */
export async function createControlHorarioWorkLogAttachment(
  executor: ControlHorarioSqlExecutor,
  input: CreateControlHorarioWorkLogAttachmentInput,
): Promise<{ attachmentId: bigint }> {
  try {
    await executor.execute(
      `INSERT INTO work_log_attachments (
        work_log_id, user_id, upload_uuid, object_key, reference_url,
        original_name, mime_type, size_bytes, etag, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      [
        input.workLogId.toString(),
        input.legacyUserId.toString(),
        input.uploadUuid,
        input.objectKey,
        input.referenceUrl ?? null,
        input.originalName,
        input.mimeType,
        input.sizeBytes,
        input.etag ?? null,
      ],
    );
    const rows = await executor.query<InsertedIdRow>("SELECT LAST_INSERT_ID() AS id");
    const id = rows[0]?.id;
    if (id === undefined || !/^\d+$/.test(String(id))) {
      throw new ControlHorarioDomainError("CONTROL_HORARIO_WRITE_FAILED");
    }
    return { attachmentId: BigInt(id) };
  } catch (error) {
    mutationFailure(error);
  }
}

function toControlHorarioAttachment(row: ControlHorarioAttachmentRow): ControlHorarioWorkLogAttachment {
  return {
    id: requiredBigInt(row.id, "attachment id"),
    workLogId: row.workLogId === null ? null : requiredBigInt(row.workLogId, "attachment work log id"),
    legacyUserId: requiredBigInt(row.userId, "attachment user id"),
    uploadUuid: row.uploadUuid,
    objectKey: row.objectKey,
    referenceUrl: row.referenceUrl,
    originalName: row.originalName,
    mimeType: row.mimeType,
    sizeBytes: Number(requiredBigInt(row.sizeBytes, "attachment size")),
    etag: row.etag,
  };
}

/** Read-only lookup used by explicit-source download and email capability routes. */
export async function findControlHorarioWorkLogAttachment(
  executor: Pick<ControlHorarioSqlExecutor, "query">,
  input: { workLogId: bigint; attachmentId: bigint },
): Promise<ControlHorarioWorkLogAttachment | null> {
  const rows = await executor.query<ControlHorarioAttachmentRow>(
    `SELECT id, work_log_id AS workLogId, user_id AS userId, upload_uuid AS uploadUuid,
      object_key AS objectKey, reference_url AS referenceUrl, original_name AS originalName,
      mime_type AS mimeType, size_bytes AS sizeBytes, etag
     FROM work_log_attachments
     WHERE id = ? AND work_log_id = ?
     LIMIT 1`,
    [input.attachmentId.toString(), input.workLogId.toString()],
  );
  return rows[0] ? toControlHorarioAttachment(rows[0]) : null;
}

/**
 * Read-only attachment lookup for shared-work-log presentation. Keeping it in
 * the adapter prevents PDF, email, and UI code from learning the Laravel
 * schema or accidentally treating a numeric shared ID as a Calendar CUID.
 */
export async function listControlHorarioWorkLogAttachments(
  executor: Pick<ControlHorarioSqlExecutor, "query">,
  input: { workLogId: bigint },
): Promise<ControlHorarioWorkLogAttachment[]> {
  const rows = await executor.query<ControlHorarioAttachmentRow>(
    `SELECT id, work_log_id AS workLogId, user_id AS userId, upload_uuid AS uploadUuid,
      object_key AS objectKey, reference_url AS referenceUrl, original_name AS originalName,
      mime_type AS mimeType, size_bytes AS sizeBytes, etag
     FROM work_log_attachments
     WHERE work_log_id = ?
     ORDER BY id ASC`,
    [input.workLogId.toString()],
  );
  return rows.map(toControlHorarioAttachment);
}

export async function countControlHorarioWorkLogAttachments(
  executor: Pick<ControlHorarioSqlExecutor, "query">,
  input: { workLogId: bigint; legacyUserId: bigint },
): Promise<number> {
  const rows = await executor.query<{ total: string | number | bigint }>(
    "SELECT COUNT(*) AS total FROM work_log_attachments WHERE work_log_id = ? AND user_id = ?",
    [input.workLogId.toString(), input.legacyUserId.toString()],
  );
  return Number(rows[0]?.total ?? 0);
}
