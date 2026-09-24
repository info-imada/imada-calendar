import { NextResponse } from "next/server";

import { selectControlHorario } from "@/lib/control-horario/connection";
import { findControlHorarioWorkLogAttachment } from "@/lib/control-horario/work-log-writer";
import { getPrisma } from "@/lib/prisma";
import { getWorkLogAttachmentDownloadUrl, headR2Object } from "@/lib/storage/r2";
import { verifyEmailAttachmentCapability } from "@/lib/storage/email-attachment-capability";

type RouteContext = { params: Promise<{ workLogId: string; attachmentId: string }> };

/** Capability URLs are sent only in notification emails and mint a fresh R2 URL on click. */
export async function GET(request: Request, context: RouteContext) {
  const { workLogId, attachmentId } = await context.params;
  const params = new URL(request.url).searchParams;
  const source = params.get("source") ?? "CALENDAR";
  if ((source !== "CALENDAR" && source !== "CONTROL_HORARIO") || !verifyEmailAttachmentCapability({ workLogId, attachmentId, source, expiresAt: params.get("expires"), token: params.get("token") })) {
    return NextResponse.json({ errorCode: "INVALID_ATTACHMENT_CAPABILITY" }, { status: 403 });
  }
  if (source === "CONTROL_HORARIO") {
    if (!/^\d+$/.test(workLogId) || !/^\d+$/.test(attachmentId)) {
      return NextResponse.json({ errorCode: "NOT_FOUND" }, { status: 404 });
    }
    const attachment = await findControlHorarioWorkLogAttachment({ query: selectControlHorario }, {
      workLogId: BigInt(workLogId), attachmentId: BigInt(attachmentId),
    });
    if (!attachment) return NextResponse.json({ errorCode: "NOT_FOUND" }, { status: 404 });
    try {
      await headR2Object(attachment.objectKey);
      return NextResponse.redirect(await getWorkLogAttachmentDownloadUrl(attachment.objectKey), { headers: { "Cache-Control": "private, max-age=60" } });
    } catch {
      return NextResponse.json({ errorCode: "ATTACHMENT_UNAVAILABLE", name: attachment.originalName, mimeType: attachment.mimeType }, { status: 404 });
    }
  }
  const attachment = await getPrisma().workLogAttachment.findFirst({
    where: { id: attachmentId, workLogId },
    select: { objectKey: true, mimeType: true, originalName: true },
  });
  if (!attachment) return NextResponse.json({ errorCode: "NOT_FOUND" }, { status: 404 });
  try {
    await headR2Object(attachment.objectKey);
    return NextResponse.redirect(await getWorkLogAttachmentDownloadUrl(attachment.objectKey), { headers: { "Cache-Control": "private, max-age=60" } });
  } catch {
    return NextResponse.json({ errorCode: "ATTACHMENT_UNAVAILABLE", name: attachment.originalName, mimeType: attachment.mimeType }, { status: 404 });
  }
}
