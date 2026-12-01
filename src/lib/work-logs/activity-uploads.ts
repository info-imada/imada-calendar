import "server-only";

import { randomUUID } from "node:crypto";
import { getEffectivePermissions } from "@/lib/permissions";
import { getPrisma } from "@/lib/prisma";
import { buildWorkLogObjectKey, headR2Object, presignWorkLogUpload } from "@/lib/storage/r2";
import { WORK_LOG_ATTACHMENT_MAX_COUNT, type WorkLogAttachmentInput } from "@/lib/validations/work-log-attachments";
import { lockJourney } from "./journey-activities";

export async function mutateActivityUpload(userId: string, input: {
  workLogId: string;
  activityId: string;
} & ({ attachmentId: string } | WorkLogAttachmentInput)) {
  return getPrisma().$transaction(async (tx) => {
    const journey = await lockJourney(tx, input.workLogId);
    if (!journey || journey.legacySource || journey.userId !== userId) return { status: 403 } as const;
    const permissions = await getEffectivePermissions(userId, journey, tx);
    if (!permissions.can("worklog:update") || !permissions.can("activity:update") || !permissions.can("activity:read"))
      return { status: 403 } as const;
    const activity = await tx.activity.findFirst({
      where: { id: input.activityId, journeyId: journey.id }, select: { status: { select: { code: true } } },
    });
    if (!activity) return { status: 404 } as const;
    if (!journey.activeKey || journey.status !== "IN_PROGRESS" || activity.status.code === "CANCELLED")
      return { status: 409 } as const;
    const scope = { workLogId: journey.id, activityId: input.activityId, userId };
    if ("attachmentId" in input) {
      const attachment = await tx.workLogAttachment.findFirst({ where: { ...scope, id: input.attachmentId } });
      if (!attachment) return { status: 404 } as const;
      if (attachment.etag) return { status: 200, confirmed: true } as const;
      const object = await headR2Object(attachment.objectKey).catch(() => null);
      if (!object?.ETag || object.ContentType !== attachment.mimeType || object.ContentLength !== attachment.sizeBytes)
        return { status: 409 } as const;
      await tx.workLogAttachment.update({ where: { id: attachment.id }, data: { etag: object.ETag } });
      return { status: 200, confirmed: true } as const;
    }
    // Expired reservations do not consume the visible evidence quota.
    const expiresAfter = new Date(Date.now() - 86_400_000);
    const count = await tx.workLogAttachment.count({ where: { ...scope, OR: [{ etag: { not: null } }, { createdAt: { gte: expiresAfter } }] } });
    if (count >= WORK_LOG_ATTACHMENT_MAX_COUNT) return { status: 400 } as const;
    const uploadUuid = randomUUID();
    const objectKey = buildWorkLogObjectKey(journey.id, uploadUuid, input.name);
    const upload = await presignWorkLogUpload({ objectKey, contentType: input.type, contentLength: input.size });
    const attachment = await tx.workLogAttachment.create({
      data: { ...scope, uploadUuid, objectKey, originalName: input.name, mimeType: input.type, sizeBytes: input.size },
      select: { id: true },
    });
    return { status: 200, attachmentId: attachment.id, uploadUuid, requiresConfirmation: true, uploadUrl: upload.url } as const;
  });
}
