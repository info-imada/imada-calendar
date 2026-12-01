import { NextResponse } from "next/server";

import { getCurrentUser } from "@/lib/auth";
import { selectControlHorario } from "@/lib/control-horario/connection";
import { linkedControlHorarioUserId, resolveControlHorarioIdentity } from "@/lib/control-horario/identity-resolver";
import { findControlHorarioWorkLogAttachment } from "@/lib/control-horario/work-log-writer";
import { getEffectivePermissions } from "@/lib/permissions";
import { getPrisma } from "@/lib/prisma";
import { getWorkLogAttachmentDownloadUrl, headR2Object } from "@/lib/storage/r2";

type RouteContext = { params: Promise<{ workLogId: string; attachmentId: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ errorCode: "UNAUTHORIZED" }, { status: 401 });
  const { workLogId, attachmentId } = await context.params;
  const source = new URL(_request.url).searchParams.get("source") ?? "CALENDAR";
  if (source !== "CALENDAR" && source !== "CONTROL_HORARIO") {
    return NextResponse.json({ errorCode: "VALIDATION" }, { status: 400 });
  }
  if (source === "CONTROL_HORARIO") {
    if (!/^\d+$/.test(workLogId) || !/^\d+$/.test(attachmentId)) {
      return NextResponse.json({ errorCode: "VALIDATION" }, { status: 400 });
    }
    const link = await getPrisma().controlHorarioWorkLogLink.findUnique({
      where: { workLogId: BigInt(workLogId) },
      select: { activity: { select: { countryId: true, teamId: true } } },
    });
    // A transferred account reads historical records using its verified link.
    // The active-identity resolver remains required for shared mutations.
    const linkedOwner = user.credentialAuthority === "IMADA_MIGRATED"
      ? linkedControlHorarioUserId(user.legacyIdentity)
      : user.legacyIdentity ? (await resolveControlHorarioIdentity(user.id)).legacyUserId : null;
    const rows = await selectControlHorario<{ userId: string | number | bigint }>(
      "SELECT user_id AS userId FROM work_logs WHERE id = ? LIMIT 1",
      [workLogId],
    );
    if (!rows[0]) return NextResponse.json({ errorCode: "NOT_FOUND" }, { status: 404 });
    const ownerId = BigInt(rows[0].userId);
    const globalPermissions = await getEffectivePermissions(user.id);
    const permissions = await getEffectivePermissions(user.id, link
      ? { countryId: link.activity.countryId, teamId: link.activity.teamId }
      : undefined);
    const canReadOther = globalPermissions.roles.includes("ADMIN")
      && globalPermissions.can("worklog:read") && permissions.can("worklog:read");
    if (ownerId !== linkedOwner && !canReadOther) {
      return NextResponse.json({ errorCode: "FORBIDDEN" }, { status: 403 });
    }
    const attachment = await findControlHorarioWorkLogAttachment({ query: selectControlHorario }, {
      workLogId: BigInt(workLogId), attachmentId: BigInt(attachmentId),
    });
    if (!attachment || attachment.legacyUserId !== ownerId) return NextResponse.json({ errorCode: "NOT_FOUND" }, { status: 404 });
    try {
      const metadata = await headR2Object(attachment.objectKey);
      const url = await getWorkLogAttachmentDownloadUrl(attachment.objectKey);
      return NextResponse.redirect(url, { headers: { "Content-Type": attachment.mimeType, "Content-Length": String(metadata.ContentLength ?? 0), "Cache-Control": "private, max-age=60" } });
    } catch {
      return NextResponse.json({ errorCode: "ATTACHMENT_UNAVAILABLE", name: attachment.originalName }, { status: 404 });
    }
  }
  const attachment = await getPrisma().workLogAttachment.findFirst({
    where: { id: attachmentId, workLogId },
    select: { objectKey: true, mimeType: true, originalName: true, activityId: true, etag: true, activity: { select: { journeyId: true } }, workLog: { select: { userId: true, countryId: true, teamId: true } } },
  });
  if (!attachment?.workLog) return NextResponse.json({ errorCode: "NOT_FOUND" }, { status: 404 });
  const globalPermissions = await getEffectivePermissions(user.id);
  const permissions = await getEffectivePermissions(user.id, { countryId: attachment.workLog.countryId, teamId: attachment.workLog.teamId });
  if (attachment.workLog.userId !== user.id && !(globalPermissions.roles.includes("ADMIN")
    && globalPermissions.can("worklog:read") && permissions.can("worklog:read"))) {
    return NextResponse.json({ errorCode: "FORBIDDEN" }, { status: 403 });
  }
  if (attachment.activityId && (!attachment.etag || attachment.activity?.journeyId !== workLogId || !permissions.can("activity:read"))) {
    return NextResponse.json({ errorCode: "NOT_FOUND" }, { status: 404 });
  }
  try {
    const metadata = await headR2Object(attachment.objectKey);
    const url = await getWorkLogAttachmentDownloadUrl(attachment.objectKey);
    return NextResponse.redirect(url, { headers: { "Content-Type": attachment.mimeType, "Content-Length": String(metadata.ContentLength ?? 0), "Cache-Control": "private, max-age=60" } });
  } catch {
    return NextResponse.json({ errorCode: "ATTACHMENT_UNAVAILABLE", name: attachment.originalName }, { status: 404 });
  }
}
