import "server-only";

import { EmailDeliveryStatus, type EmailNotification, type Prisma } from "@prisma/client";

import { getEmailConfig } from "@/lib/email/config";
import { getEmailTransport, prepareEmail, sendPreparedEmail } from "@/lib/email/resend";
import { buildAccountEmail } from "@/lib/email/templates/account-email";
import { buildActivityEmail } from "@/lib/email/templates/activity-email";
import { buildWorkLogEmail } from "@/lib/email/templates/work-log-email";
import { getPrisma } from "@/lib/prisma";
import type { EmailPayload, WorkLogNotificationPayload } from "@/lib/notifications/types";
import { renderWorkLogDocument } from "@/lib/work-logs/document";
import { openProviderRequest, sealProviderRequest } from "@/lib/notifications/provider-request";
import { resolveEffectiveEmailRecipients } from "@/lib/notifications/recipients";
import { toWorkLogDocumentView } from "@/lib/work-logs/shared-view-model";

const MAX_ATTEMPTS = 6;
const LEASE_MS = 10 * 60 * 1000;
const PROVIDER_RETRY_WINDOW_MS = 23 * 60 * 60 * 1000;
const BACKOFF_MINUTES = [1, 5, 15, 60, 360] as const;

export type DispatchSummary = {
  claimed: number;
  sent: number;
  failed: number;
  skipped: number;
};

function recipientList(value: EmailNotification["toRecipients"] | EmailNotification["ccRecipients"]): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((recipient): recipient is string => typeof recipient === "string");
}

async function buildCompletedWorkLogPdf(payload: WorkLogNotificationPayload, appUrl: string): Promise<Buffer> {
  if (payload.kind !== "WORK_LOG_COMPLETED") throw new Error("PDF_REQUIRES_COMPLETED_WORK_LOG");
  const workLog = payload.workLog;
  const isShared = workLog.source === "CONTROL_HORARIO";
  const document = toWorkLogDocumentView({
    source: isShared ? "CONTROL_HORARIO" : "CALENDAR",
    id: workLog.id,
    technician: { id: "notification", name: workLog.technician, email: workLog.technicianEmail ?? null },
    country: workLog.country,
    team: workLog.team,
    customer: workLog.customer,
    location: workLog.location,
    reference: workLog.reference,
    workDate: workLog.workDate,
    timezone: workLog.timezone,
    startedAt: workLog.startedAt,
    endedAt: workLog.endedAt,
    completedAt: workLog.completedAt,
    durationMinutes: workLog.durationMinutes,
    status: workLog.status,
    description: workLog.description,
    activities: workLog.activities,
    primaryActivityTitle: workLog.primaryActivityTitle,
    attachments: workLog.attachments.map((item) => ({ ...item, sizeBytes: item.sizeBytes ?? 0 })),
  });
  return Buffer.from(await renderWorkLogDocument(document, appUrl));
}

async function buildContent(row: Pick<EmailNotification, "payload">, appUrl: string) {
  const payload = row.payload as unknown as EmailPayload;
  if (payload.kind.startsWith("ACTIVITY_")) {
    return buildActivityEmail(payload as Extract<EmailPayload, { activity: unknown }>, appUrl);
  }
  if (payload.kind.startsWith("WORK_LOG_")) {
    const workLogPayload = payload as WorkLogNotificationPayload;
    const content = buildWorkLogEmail(workLogPayload, appUrl);
    if (workLogPayload.kind !== "WORK_LOG_COMPLETED") return content;
    // A completed-record message is incomplete without its evidence PDF. Let
    // the dispatcher mark the outbox row FAILED and retry rather than sending
    // a misleading partial message.
    const pdf = await buildCompletedWorkLogPdf(workLogPayload, appUrl);
    return { ...content, attachments: [{ filename: "registro-de-tarea.pdf", content: pdf, contentType: "application/pdf" }] };
  }
  return buildAccountEmail(payload as Extract<EmailPayload, { user: unknown }>, appUrl);
}

function staleLease(now: Date) {
  return { lt: new Date(now.getTime() - LEASE_MS) };
}

function claimableWhere(now: Date): Prisma.EmailNotificationWhereInput {
  return {
    OR: [
      { status: EmailDeliveryStatus.PENDING, attemptCount: 0, nextAttemptAt: { lte: now } },
      { status: EmailDeliveryStatus.KEYED_RETRY, nextAttemptAt: { lte: now } },
      { status: EmailDeliveryStatus.KEYED_PROCESSING, lockedAt: staleLease(now) },
    ],
  };
}

function unkeyedReviewWhere(now: Date): Prisma.EmailNotificationWhereInput {
  return {
    OR: [
      { status: EmailDeliveryStatus.PENDING, attemptCount: { gt: 0 }, nextAttemptAt: { lte: now } },
      { status: EmailDeliveryStatus.FAILED, nextAttemptAt: { lte: now } },
      { status: EmailDeliveryStatus.PROCESSING, lockedAt: staleLease(now) },
    ],
  };
}

function hasRetryTime(firstAttemptAt: Date | null, now: Date) {
  return !firstAttemptAt || now.getTime() < firstAttemptAt.getTime() + PROVIDER_RETRY_WINDOW_MS;
}

async function dispatchCandidates(ids: string[], now: Date): Promise<DispatchSummary> {
  const prisma = getPrisma();
  const { emailNotification } = prisma;
  const summary: DispatchSummary = { claimed: 0, sent: 0, failed: 0, skipped: 0 };

  for (const id of ids) {
    const lockedAt = new Date();
    const lease = { id, status: EmailDeliveryStatus.KEYED_PROCESSING, lockedAt };
    const claimed = await emailNotification.updateMany({
      where: { id, ...claimableWhere(now) },
      data: { status: lease.status, lockedAt },
    });
    if (claimed.count !== 1) {
      const held = await emailNotification.updateMany({
        where: { id, ...unkeyedReviewWhere(now) },
        data: { status: EmailDeliveryStatus.REVIEW_REQUIRED, lockedAt: null, lastError: "EMAIL_LEGACY_ATTEMPT_UNCERTAIN" },
      });
      summary.claimed += held.count;
      summary.failed += held.count;
      continue;
    }
    summary.claimed += 1;
    const row = await emailNotification.findFirst({ where: lease, omit: { providerRequest: true } });
    if (!row) continue;
    const { providerFirstAttemptAt } = row;

    async function review(reason: string, countAttempt = false) {
      const updated = await emailNotification.updateMany({
        where: lease,
        data: {
          status: EmailDeliveryStatus.REVIEW_REQUIRED, lockedAt: null, lastError: reason, providerRequest: null,
          ...(countAttempt ? { attemptCount: { increment: 1 } } : {}),
        },
      });
      summary.failed += updated.count;
    }

    async function retry(reason: string, attemptCount: number, countAttempt = false) {
      const delay = BACKOFF_MINUTES[Math.min(attemptCount - 1, BACKOFF_MINUTES.length - 1)];
      const nextAttemptAt = new Date(Date.now() + delay * 60_000);
      if (attemptCount >= MAX_ATTEMPTS || !hasRetryTime(providerFirstAttemptAt, nextAttemptAt)) {
        await review(reason, countAttempt);
        return;
      }
      const updated = await emailNotification.updateMany({
        where: lease,
        data: {
          status: EmailDeliveryStatus.KEYED_RETRY, lockedAt: null, lastError: reason, nextAttemptAt,
          ...(countAttempt ? { attemptCount: { increment: 1 } } : {}),
        },
      });
      summary.failed += updated.count;
    }

    if (!hasRetryTime(row.providerFirstAttemptAt, new Date()) || row.attemptCount >= MAX_ATTEMPTS) {
      await review(row.attemptCount >= MAX_ATTEMPTS ? "EMAIL_ATTEMPTS_EXHAUSTED" : "EMAIL_PROVIDER_WINDOW_EXPIRED");
      continue;
    }
    if (row.providerId || row.sentAt) {
      await review("EMAIL_OUTBOX_INCONSISTENT");
      continue;
    }

    const recipients = resolveEffectiveEmailRecipients({
      to: recipientList(row.toRecipients),
      cc: recipientList(row.ccRecipients),
    });
    if (!recipients.to.length && !providerFirstAttemptAt) {
      const updated = await emailNotification.updateMany({
        where: lease,
        data: { status: EmailDeliveryStatus.SKIPPED, lockedAt: null, lastError: "NO_PRIMARY_RECIPIENT" },
      });
      summary.skipped += updated.count;
      continue;
    }

    let transport: ReturnType<typeof getEmailTransport>;
    try {
      transport = getEmailTransport(getEmailConfig().apiKey);
    } catch {
      await retry("EMAIL_TRANSPORT_UNAVAILABLE", row.attemptCount + 1, true);
      continue;
    }

    let body: string;
    let snapshot: Uint8Array | undefined;
    if (providerFirstAttemptAt) {
      try {
        // The MariaDB Prisma adapter does not round-trip a driver Buffer as
        // Prisma Bytes. Encode the binary column in SQL before crossing it.
        const [record] = await prisma.$queryRaw<{ snapshot: string | null }[]>`
          SELECT TO_BASE64(providerRequest) AS snapshot
          FROM calendar_email_notifications WHERE id = ${id} AND lockedAt = ${lockedAt}
        `;
        if (!record?.snapshot) throw new Error("EMAIL_PROVIDER_SNAPSHOT_INVALID");
        const frozen = openProviderRequest(id, Buffer.from(record.snapshot, "base64"));
        if (frozen.transportIdentity !== transport.identity) {
          await review("EMAIL_PROVIDER_CHANGED");
          continue;
        }
        if (JSON.stringify([frozen.to, frozen.cc]) !== JSON.stringify([recipients.to, recipients.cc])) {
          await review("EMAIL_RECIPIENTS_CHANGED");
          continue;
        }
        body = frozen.body;
      } catch {
        await review("EMAIL_PROVIDER_SNAPSHOT_UNAVAILABLE");
        continue;
      }
    } else {
      try {
        const config = getEmailConfig();
        const content = await buildContent(row, config.appUrl);
        body = await prepareEmail({ ...recipients, ...content }, config);
        snapshot = sealProviderRequest(id, { ...recipients, body, transportIdentity: transport.identity });
      } catch (error) {
        if (error instanceof Error && error.message === "EMAIL_PROVIDER_REQUEST_TOO_LARGE") {
          await review(error.message);
        } else {
          await retry("EMAIL_PREPARATION_FAILED", row.attemptCount + 1, true);
        }
        continue;
      }
    }

    // Persist the request and its time boundary before the provider can accept it.
    const firstAttemptAt = row.providerFirstAttemptAt ?? new Date();
    const reserved = await emailNotification.updateMany({
      where: lease,
      data: {
        attemptCount: { increment: 1 },
        ...(snapshot ? { providerRequest: Uint8Array.from(snapshot), providerFirstAttemptAt: firstAttemptAt } : {}),
      },
    });
    if (reserved.count !== 1) continue;
    if (!hasRetryTime(firstAttemptAt, new Date())) {
      await review("EMAIL_PROVIDER_WINDOW_EXPIRED");
      continue;
    }

    const result = await sendPreparedEmail(body, transport, `imada-outbox/v1/${id}`);
    if (result.success) {
      const updated = await emailNotification.updateMany({
        where: lease,
        data: {
          status: EmailDeliveryStatus.SENT, sentAt: new Date(), providerId: result.id,
          lastError: null, lockedAt: null, providerRequest: null,
        },
      });
      summary.sent += updated.count;
    } else if (result.disposition === "retry") {
      await retry(result.error, row.attemptCount + 1);
    } else {
      await review(result.error);
    }
  }
  return summary;
}

export async function dispatchNotificationIds(ids: string[]) {
  return dispatchCandidates([...new Set(ids)], new Date());
}

export async function dispatchPendingNotifications(options?: {
  limit?: number;
  now?: Date;
}) {
  const now = options?.now ?? new Date();
  const rows = await getPrisma().emailNotification.findMany({
    where: { OR: [claimableWhere(now), unkeyedReviewWhere(now)] },
    orderBy: { nextAttemptAt: "asc" },
    take: Math.min(Math.max(options?.limit ?? 50, 1), 100),
    select: { id: true },
  });
  return dispatchCandidates(rows.map(({ id }) => id), now);
}
