import type {
  WorkLogAttachmentPresentation,
  WorkLogPresentation,
  WorkLogSource,
  WorkLogStatus,
} from "@/features/work-logs/work-log-types";

export type WorkLogDocumentAttachment = Pick<
  WorkLogAttachmentPresentation,
  "id" | "originalName" | "mimeType" | "sizeBytes"
>;

/**
 * A transport model for document/email work-log data. `id` stays a string so
 * a MariaDB BIGINT can cross the RSC boundary without JSON precision loss.
 */
export type WorkLogDocumentActivity = {
  title: string;
  description: string | null;
  reference: string | null;
  customer: string | null;
  status: string;
  priority: string;
  attachments: WorkLogDocumentAttachment[];
};

export type WorkLogDocumentInput = {
  source: WorkLogSource;
  id: string;
  technician: { id: string; name: string | null; email: string | null };
  country: string;
  team: string | null;
  customer: string | null;
  location: string | null;
  reference: string | null;
  workDate: string;
  timezone: string;
  startedAt: string;
  endedAt: string | null;
  completedAt?: string | null;
  durationMinutes: number | null;
  status: WorkLogStatus | string;
  description: string | null;
  attachments: WorkLogDocumentAttachment[];
  activities?: WorkLogDocumentActivity[];
  primaryActivityTitle?: string | null;
};

export type WorkLogDocumentView = Omit<WorkLogDocumentInput, "status"> & {
  status: WorkLogStatus;
  completedAt: string | null;
};

function normalizeStatus(status: string): WorkLogStatus {
  const normalized = status.toUpperCase();
  if (normalized === "IN_PROGRESS" || normalized === "COMPLETION_PENDING" || normalized === "COMPLETED" || normalized === "CANCELLED") {
    return normalized;
  }
  throw new Error("UNSUPPORTED_WORK_LOG_STATUS");
}

export function toWorkLogDocumentView(input: WorkLogDocumentInput): WorkLogDocumentView {
  const status = normalizeStatus(input.status);
  return {
    ...input,
    status,
    // DATE columns are civil dates. Older outbox snapshots contain UTC
    // midnight ISO timestamps for the same value, not event instants.
    workDate: /^\d{4}-\d{2}-\d{2}T00:00:00(?:\.000)?Z$/.test(input.workDate)
      ? input.workDate.slice(0, 10)
      : input.workDate,
    completedAt: input.completedAt ?? (status === "COMPLETED" ? input.endedAt : null),
  };
}

/** Uses an explicit source prefix; a numeric ID is never a Calendar CUID. */
export function toWorkLogPresentation(input: WorkLogDocumentInput): WorkLogPresentation {
  const workLog = toWorkLogDocumentView(input);
  const sourcePrefix = workLog.source === "CONTROL_HORARIO" ? "control_horario" : "calendar";
  return {
    id: workLog.id,
    historyId: `${sourcePrefix}:${workLog.id}`,
    source: workLog.source,
    userId: workLog.technician.id,
    technician: workLog.technician,
    activityId: null,
    activity: null,
    country: { id: `${sourcePrefix}:country`, code: "", name: workLog.country },
    team: workLog.team ? { id: `${sourcePrefix}:team`, name: workLog.team } : null,
    customer: workLog.customer ? { id: `${sourcePrefix}:customer`, name: workLog.customer, code: null, isActive: true } : null,
    customerLocation: workLog.location ? { id: `${sourcePrefix}:location`, name: workLog.location, isActive: true } : null,
    workDate: workLog.workDate,
    timezone: workLog.timezone,
    startedAt: workLog.startedAt,
    endedAt: workLog.endedAt,
    durationMinutes: workLog.durationMinutes,
    status: workLog.status,
    startResetUsedAt: null,
    completedAt: workLog.completedAt,
    cancelledAt: null,
    draftNotifiedAt: null,
    machineReference: workLog.reference,
    location: workLog.location,
    description: workLog.description,
    attachments: workLog.attachments.map((attachment) => ({
      ...attachment,
      uploadUuid: `${sourcePrefix}:${attachment.id}`,
      sizeBytes: attachment.sizeBytes ?? 0,
      referenceUrl: null,
    })),
    createdAt: workLog.startedAt,
    updatedAt: workLog.completedAt ?? workLog.endedAt ?? workLog.startedAt,
    capabilities: {
      canUpdate: false,
      canFinish: false,
      canComplete: false,
      canAdminUpdate: false,
      canCancel: false,
      canUnlink: false,
      canDelete: false,
    },
  };
}
