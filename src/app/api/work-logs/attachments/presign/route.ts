import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";

import { getCurrentUser } from "@/lib/auth";
import {
  assertControlHorarioTransactionCompatible,
  getControlHorarioConfig,
} from "@/lib/control-horario/connection";
import { resolveControlHorarioIdentity } from "@/lib/control-horario/identity-resolver";
import { assertControlHorarioWriteContract } from "@/lib/control-horario/schema-guard";
import {
  countControlHorarioWorkLogAttachments,
  createControlHorarioWorkLogAttachment,
  createPrismaControlHorarioExecutor,
  readControlHorarioWorkLogForOwner,
} from "@/lib/control-horario/work-log-writer";
import { getEffectivePermissions } from "@/lib/permissions";
import { getPrisma } from "@/lib/prisma";
import { buildWorkLogObjectKey, presignWorkLogUpload } from "@/lib/storage/r2";
import { workLogAttachmentInputSchema } from "@/lib/validations/work-log-attachments";
import { z } from "zod";

const inputSchema = workLogAttachmentInputSchema.extend({
  source: z.enum(["CALENDAR", "CONTROL_HORARIO"]).default("CALENDAR"),
  workLogId: z.string().trim().min(1),
}).superRefine((value, context) => {
  const valid = value.source === "CALENDAR"
    ? z.string().cuid().safeParse(value.workLogId).success
    : /^\d+$/.test(value.workLogId);
  if (!valid) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["workLogId"],
      message: "El identificador no corresponde al origen del registro.",
    });
  }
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
  const parsed = inputSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ errorCode: "VALIDATION", fieldErrors: parsed.error.flatten().fieldErrors }, { status: 400 });

  if (parsed.data.source === "CONTROL_HORARIO") {
    if (!getControlHorarioConfig().writesEnabled) {
      return NextResponse.json({ errorCode: "CONTROL_HORARIO_WRITE_DISABLED" }, { status: 409 });
    }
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
        if (!link) return null;
        const permissions = await getEffectivePermissions(user.id, {
          countryId: link.activity.countryId,
          teamId: link.activity.teamId,
        });
        if (!permissions.can("worklog:update")) return "FORBIDDEN" as const;
        const identity = await resolveControlHorarioIdentity(user.id);
        const executor = createPrismaControlHorarioExecutor(transaction);
        const workLog = await readControlHorarioWorkLogForOwner(executor, {
          workLogId: BigInt(parsed.data.workLogId),
          legacyUserId: identity.legacyUserId,
        });
        if (!workLog) return "NOT_FOUND" as const;
        if (workLog.status === "completed") return "CONFLICT" as const;
        const count = await countControlHorarioWorkLogAttachments(executor, {
          workLogId: workLog.workLogId,
          legacyUserId: identity.legacyUserId,
        });
        if (count >= 5) return "LIMIT" as const;
        const objectKey = buildWorkLogObjectKey(parsed.data.workLogId, uploadUuid, parsed.data.name);
        const attachment = await createControlHorarioWorkLogAttachment(executor, {
          workLogId: workLog.workLogId,
          legacyUserId: identity.legacyUserId,
          uploadUuid,
          objectKey,
          originalName: parsed.data.name,
          mimeType: parsed.data.type,
          sizeBytes: parsed.data.size,
        });
        return { attachmentId: attachment.attachmentId.toString(), uploadUuid, objectKey };
      });
      if (result === "FORBIDDEN") return NextResponse.json({ errorCode: "FORBIDDEN" }, { status: 403 });
      if (result === "NOT_FOUND" || result === null) return NextResponse.json({ errorCode: "NOT_FOUND" }, { status: 404 });
      if (result === "CONFLICT") return NextResponse.json({ errorCode: "CONFLICT" }, { status: 409 });
      if (result === "LIMIT") return NextResponse.json({ errorCode: "VALIDATION", fieldErrors: { attachments: ["Un registro admite máximo 5 adjuntos."] } }, { status: 400 });
      const upload = await presignWorkLogUpload({ objectKey: result.objectKey, contentType: parsed.data.type, contentLength: parsed.data.size });
      return NextResponse.json({ attachmentId: result.attachmentId, uploadUuid: result.uploadUuid, uploadUrl: upload.url, expiresIn: upload.expiresIn, headers: { "Content-Type": parsed.data.type, "Content-Length": String(parsed.data.size) } });
    } catch (error) {
      console.error("Control Horario work log attachment presign failed", { errorCode: error instanceof Error ? error.message : "UNKNOWN" });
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
  const count = await prisma.workLogAttachment.count({ where: { workLogId: workLog.id } });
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
