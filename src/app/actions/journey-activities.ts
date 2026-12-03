"use server";

import { revalidatePath } from "next/cache";
import { effectiveTimezone } from "@/lib/dates/timezone";
import { getCurrentUser } from "@/lib/auth";
import { getEffectivePermissions } from "@/lib/permissions";
import { getPrisma } from "@/lib/prisma";
import { journeyActivityInput } from "@/lib/validations/journey-activity";
import { asJourneyActivity, journeyActivitySelect, lockJourney } from "@/lib/work-logs/journey-activities";

export async function saveJourneyActivity(input: unknown) {
  const user = await getCurrentUser();
  if (!user) return { ok: false, reason: "FORBIDDEN" } as const;
  const parsed = journeyActivityInput.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "VALIDATION" } as const;
  const { journeyId, activityId, edit, expectedUpdatedAt, ...fields } = parsed.data;

  try {
    const result = await getPrisma().$transaction(async (tx) => {
      const journey = await lockJourney(tx, journeyId);
      if (!journey || journey.legacySource || journey.userId !== user.id) return { ok: false, reason: "FORBIDDEN" } as const;
      const permissions = await getEffectivePermissions(user.id, journey, tx);
      if (!permissions.can("worklog:update") || !permissions.can("activity:read") ||
          !permissions.can("activity:update") || (!edit && permissions.sources["activity:create"]?.effect === "DENY"))
        return { ok: false, reason: "FORBIDDEN" } as const;

      const existing = await tx.activity.findUnique({ where: { id: activityId }, select: { id: true, journeyId: true, status: { select: { code: true } } } });
      if (existing?.journeyId === journey.id && !edit) {
        const record = await tx.activity.findUniqueOrThrow({ where: { id: activityId }, select: journeyActivitySelect });
        return { ok: true, activity: asJourneyActivity(record) } as const;
      }
      if (!journey.activeKey || journey.status !== "IN_PROGRESS" ||
          (edit ? existing?.journeyId !== journey.id || existing?.status.code === "CANCELLED" : existing))
        return { ok: false, reason: "CONFLICT" } as const;

      const [customer, type, priority, status] = await Promise.all([
        tx.customer.findFirst({ where: { id: fields.customerId, isActive: true }, select: { id: true } }),
        tx.activityType.findFirst({ where: { id: fields.typeId, isActive: true }, select: { id: true } }),
        tx.priority.findFirst({ where: { id: fields.priorityId, isActive: true }, select: { id: true } }),
        edit ? null : tx.activityStatus.findFirst({ where: { code: "COMPLETED", isActive: true }, select: { id: true } }),
      ]);
      if (!customer || !type || !priority || (!edit && !status)) return { ok: false, reason: "VALIDATION" } as const;
      if (edit && expectedUpdatedAt) {
        const version = new Date(expectedUpdatedAt);
        const changed = await tx.activity.updateMany({
          where: { id: activityId, journeyId, updatedAt: version },
          data: { ...fields, updatedAt: new Date(Math.max(Date.now(), version.getTime() + 1)) },
        });
        if (changed.count !== 1) return { ok: false, reason: "CONFLICT" } as const;
      }
      const activity = edit
        ? await tx.activity.findUniqueOrThrow({ where: { id: activityId }, select: journeyActivitySelect })
        : await tx.activity.create({
            data: {
              id: activityId, ...fields, journeyId: journey.id, countryId: journey.countryId, teamId: journey.teamId,
              assignedToId: user.id, createdById: user.id, statusId: status!.id,
              schedulingTimezone: effectiveTimezone(journey.timezone),
              startsAt: journey.startedAt, endsAt: new Date(Math.max(Date.now(), journey.startedAt.getTime() + 1)),
            },
            select: journeyActivitySelect,
          });
      await tx.auditLog.create({ data: {
        actorId: user.id, entityType: "Activity", entityId: activityId,
        action: edit ? "UPDATE_ACTIVITY" : "CREATE_ACTIVITY", metadata: { journeyId },
      } });
      return { ok: true, activity: asJourneyActivity(activity) } as const;
    });
    if (result.ok) {
      revalidatePath("/work-logs");
      revalidatePath("/calendar");
    }
    return result;
  } catch {
    return { ok: false, reason: "UNEXPECTED" } as const;
  }
}
