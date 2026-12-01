import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";

import { calendarUploadMarker } from "@/lib/control-horario/attachment-confirmation";
import { getCurrentUser } from "@/lib/auth";
import {
  assertControlHorarioTransactionCompatible,
} from "@/lib/control-horario/connection";
import { isControlHorarioDomainError } from "@/lib/control-horario/errors";
import { resolveControlHorarioIdentity } from "@/lib/control-horario/identity-resolver";
import { assertControlHorarioWriteContract } from "@/lib/control-horario/schema-guard";
import {
  countControlHorarioWorkLogAttachments,
  removeExpiredMissingReservations,
  confirmControlHorarioWorkLogAttachment,
  findControlHorarioWorkLogAttachment,
  createControlHorarioWorkLogAttachment,
  createPrismaControlHorarioExecutor,
  readControlHorarioWorkLogForOwner,
} from "@/lib/control-horario/work-log-writer";
import { getEffectivePermissions } from "@/lib/permissions";
import { getPrisma } from "@/lib/prisma";
import { buildWorkLogObjectKey, headR2Object, presignWorkLogUpload } from "@/lib/storage/r2";
import { workLogAttachmentInputSchema } from "@/lib/validations/work-log-attachments";
import { z } from "zod";
import { mutateActivityUpload } from "@/lib/work-logs/activity-uploads";

const inputSchema = workLogAttachmentInputSchema.extend({
  source: z.enum(["CALENDAR", "CONTROL_HORARIO"]).default("CALENDAR"),
  workLogId: z.string().trim().min(1),
  activityId: z.string().cuid().optional(),
}).superRefine((value, context) => {
  const valid = value.source === "CALENDAR"
    ? z.string().cuid().safeParse(value.workLogId).success
    : unsignedId.safeParse(value.workLogId).success;
  if (!valid || (value.activityId && value.source !== "CALENDAR")) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["workLogId"],
      message: "El identificador no corresponde al origen del registro.",
    });
  }
});

const unsignedId = z.string().regex(/^[1-9]\d{0,19}$/)
  .refine((id) => id.length < 20 || id <= "18446744073709551615");

const confirmationSchema = z.object({
  action: z.literal("confirm"),
  source: z.literal("CONTROL_HORARIO"),
  workLogId: unsignedId,
  attachmentId: unsignedId,
});

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ errorCode: "UNAUTHORIZED" }, { status: 401 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ errorCode: "VALIDATION" }, { status: 400 });
  }
  const activityConfirmation = z.object({
    action: z.literal("confirm"), source: z.literal("CALENDAR"),
    workLogId: z.string().cuid(), activityId: z.string().cuid(), attachmentId: z.string().cuid(),
  }).safeParse(body);
  if (activityConfirmation.success) {
    try {
      const { status, ...result } = await mutateActivityUpload(user.id, activityConfirmation.data);
      return NextResponse.json(result, { status });
    } catch {
      return NextResponse.json({ errorCode: "UNEXPECTED" }, { status: 500 });
    }
  }
  const confirmation = confirmationSchema.safeParse(body);
  if (confirmation.success) {
    const { workLogId, attachmentId } = confirmation.data;
    try {
      assertControlHorarioTransactionCompatible();
      const identity = await resolveControlHorarioIdentity(user.id);
      const status = await getPrisma().$transaction(async (transaction) => {
        const executor = createPrismaControlHorarioExecutor(transaction);
        const link = await transaction.controlHorarioWorkLogLink.findUnique({
          where: { workLogId: BigInt(workLogId) },
          select: { activity: { select: { countryId: true, teamId: true } } },
        });
        const permissions = await getEffectivePermissions(user.id, link?.activity, transaction);
        if (!permissions.can("worklog:update")) return 403;
        const workLog = await readControlHorarioWorkLogForOwner(executor, {
          workLogId: BigInt(workLogId), legacyUserId: identity.legacyUserId,
        });
        if (!workLog) return 404;
        if (!workLog.activeKey || workLog.status === "completed") return 409;

        const attachment = await findControlHorarioWorkLogAttachment(executor, {
          workLogId: workLog.workLogId, attachmentId: BigInt(attachmentId), includeReservation: true,
        });
        if (!attachment || attachment.legacyUserId !== identity.legacyUserId ||
            !attachment.objectKey.includes(calendarUploadMarker)) return 404;
        if (attachment.etag) return 200;
        const metadata = await headR2Object(attachment.objectKey).catch(() => null);
        if (!metadata?.ETag || metadata.ContentLength !== attachment.sizeBytes ||
            metadata.ContentType !== attachment.mimeType) return 409;
        const confirmed = await confirmControlHorarioWorkLogAttachment(executor, {
          id: attachment.id, workLogId: workLog.workLogId, userId: identity.legacyUserId, etag: metadata.ETag,
        });
        return confirmed ? 200 : 409;
      });
      return NextResponse.json({ confirmed: status === 200 }, { status });
    } catch (error) {
      if (isControlHorarioDomainError(error) && error.code === "CONTROL_HORARIO_WRITE_DISABLED") {
        return NextResponse.json({ errorCode: "FORBIDDEN" }, { status: 403 });
      }
      return NextResponse.json({ errorCode: "UNEXPECTED" }, { status: 500 });
    }
  }
  const parsed = inputSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ errorCode: "VALIDATION", fieldErrors: parsed.error.flatten().fieldErrors }, { status: 400 });

  if (parsed.data.source === "CONTROL_HORARIO") {
    try {
      assertControlHorarioTransactionCompatible();
      await assertControlHorarioWriteContract();
      const uploadUuid = randomUUID();
      const result = await getPrisma().$transaction(async (transaction) => {
        const link = await transaction.controlHorarioWorkLogLink.findUnique({
          where: { workLogId: BigInt(parsed.data.workLogId) },
          select: {
            activity: { select: { countryId: true, teamId: true } },
          },
        });
        const permissions = await getEffectivePermissions(user.id, link ? {
          countryId: link.activity.countryId,
          teamId: link.activity.teamId,
        } : undefined);
        if (!permissions.can("worklog:update")) return "FORBIDDEN" as const;
        const identity = await resolveControlHorarioIdentity(user.id);
        const executor = createPrismaControlHorarioExecutor(transaction);
        const workLog = await readControlHorarioWorkLogForOwner(executor, {
          workLogId: BigInt(parsed.data.workLogId),
          legacyUserId: identity.legacyUserId,
        });
        if (!workLog) return "NOT_FOUND" as const;
        if (workLog.status === "completed" || !workLog.activeKey) return "CONFLICT" as const;
        let count = await countControlHorarioWorkLogAttachments(executor, {
          workLogId: workLog.workLogId,
          legacyUserId: identity.legacyUserId,
        });
        if (count >= 5) {
          const removed = await removeExpiredMissingReservations(executor, {
            workLogId: workLog.workLogId, legacyUserId: identity.legacyUserId,
          }, async (objectKey) => {
            try {
              await headR2Object(objectKey);
              return false;
            } catch (error) {
              return Boolean(error && typeof error === "object" && "$metadata" in error
                && (error.$metadata as { httpStatusCode?: number })?.httpStatusCode === 404);
            }
          });
          if (removed > 0) {
            await transaction.auditLog.create({
              data: { actorId: user.id, entityType: "ControlHorarioWorkLog", entityId: parsed.data.workLogId,
                action: "REMOVE_EXPIRED_UPLOAD_RESERVATIONS", metadata: { count: removed } },
            });
            count -= removed;
          }
        }
        if (count >= 5) return "LIMIT" as const;
        const originalKey = buildWorkLogObjectKey(parsed.data.workLogId, uploadUuid, parsed.data.name);
        const filenameIndex = originalKey.lastIndexOf("/");
        const objectKey = originalKey.slice(0, filenameIndex) + calendarUploadMarker + originalKey.slice(filenameIndex + 1);
        const upload = await presignWorkLogUpload({
          objectKey, contentType: parsed.data.type, contentLength: parsed.data.size,
        });
        const attachment = await createControlHorarioWorkLogAttachment(executor, {
          workLogId: workLog.workLogId,
          legacyUserId: identity.legacyUserId,
          uploadUuid,
          objectKey,
          originalName: parsed.data.name,
          mimeType: parsed.data.type,
          sizeBytes: parsed.data.size,
        });
        return { attachmentId: attachment.attachmentId.toString(), uploadUuid, upload };
      });
      if (result === "FORBIDDEN") return NextResponse.json({ errorCode: "FORBIDDEN" }, { status: 403 });
      if (result === "NOT_FOUND" || result === null) return NextResponse.json({ errorCode: "NOT_FOUND" }, { status: 404 });
      if (result === "CONFLICT") return NextResponse.json({ errorCode: "CONFLICT" }, { status: 409 });
      if (result === "LIMIT") return NextResponse.json({ errorCode: "VALIDATION", fieldErrors: { attachments: ["Un registro admite máximo 5 adjuntos."] } }, { status: 400 });
      const { upload } = result;
      return NextResponse.json({ attachmentId: result.attachmentId, uploadUuid: result.uploadUuid, requiresConfirmation: true, uploadUrl: upload.url, expiresIn: upload.expiresIn, headers: { "Content-Type": parsed.data.type, "Content-Length": String(parsed.data.size) } });
    } catch (error) {
      if (isControlHorarioDomainError(error) && error.code === "CONTROL_HORARIO_WRITE_DISABLED") {
        return NextResponse.json({ errorCode: "FORBIDDEN" }, { status: 403 });
      }
      console.error("Control Horario work log attachment presign failed", { errorCode: error instanceof Error ? error.name : "UNKNOWN" });
      return NextResponse.json({ errorCode: "UNEXPECTED" }, { status: 500 });
    }
  }

  if (parsed.data.activityId) {
    try {
      const { status, ...result } = await mutateActivityUpload(user.id, { ...parsed.data, activityId: parsed.data.activityId });
      return NextResponse.json(result, { status });
    } catch {
      return NextResponse.json({ errorCode: "UNEXPECTED" }, { status: 500 });
    }
  }
  const prisma = getPrisma();
  const workLog = await prisma.workLog.findUnique({
    where: { id: parsed.data.workLogId },
    select: { id: true, userId: true, status: true, countryId: true, teamId: true },
  });
  if (!workLog) return NextResponse.json({ errorCode: "NOT_FOUND" }, { status: 404 });
  const permissions = await getEffectivePermissions(user.id, { countryId: workLog.countryId, teamId: workLog.teamId });
  const canUpdate = workLog.userId === user.id
    ? permissions.can("worklog:update")
    : permissions.can("worklog:admin-update") && workLog.status === "IN_PROGRESS";
  if (!canUpdate) return NextResponse.json({ errorCode: "FORBIDDEN" }, { status: 403 });
  const count = await prisma.workLogAttachment.count({ where: { workLogId: workLog.id, activityId: null } });
  if (count >= 5) return NextResponse.json({ errorCode: "VALIDATION", fieldErrors: { attachments: ["Un registro admite máximo 5 adjuntos."] } }, { status: 400 });

  const uploadUuid = randomUUID();
  const objectKey = buildWorkLogObjectKey(workLog.id, uploadUuid, parsed.data.name);
  try {
    const upload = await presignWorkLogUpload({ objectKey, contentType: parsed.data.type, contentLength: parsed.data.size });
    const attachment = await prisma.workLogAttachment.create({
      data: {
        workLogId: workLog.id,
        userId: user.id,
        uploadUuid,
        objectKey,
        originalName: parsed.data.name,
        mimeType: parsed.data.type,
        sizeBytes: parsed.data.size,
      },
      select: { id: true, uploadUuid: true, objectKey: true },
    });
    return NextResponse.json({ attachmentId: attachment.id, uploadUuid: attachment.uploadUuid, uploadUrl: upload.url, expiresIn: upload.expiresIn, headers: { "Content-Type": parsed.data.type, "Content-Length": String(parsed.data.size) } });
  } catch (error) {
    console.error("Work log attachment presign failed", error);
    return NextResponse.json({ errorCode: "UNEXPECTED" }, { status: 500 });
  }
}
