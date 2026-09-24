"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getCurrentUser } from "@/lib/auth";
import { getPrisma } from "@/lib/prisma";

const notificationIdSchema = z.object({ notificationId: z.string().cuid() });

export async function markNotificationRead(input: { notificationId: string }) {
  const parsed = notificationIdSchema.safeParse(input);
  if (!parsed.success) return { success: false as const, errorCode: "VALIDATION" as const };
  const user = await getCurrentUser();
  if (!user) return { success: false as const, errorCode: "UNAUTHORIZED" as const };
  await getPrisma().notification.updateMany({
    where: { id: parsed.data.notificationId, userId: user.id, readAt: null },
    data: { readAt: new Date() },
  });
  revalidatePath("/");
  return { success: true as const };
}

export async function markAllNotificationsRead() {
  const user = await getCurrentUser();
  if (!user) return { success: false as const, errorCode: "UNAUTHORIZED" as const };
  await getPrisma().notification.updateMany({
    where: { userId: user.id, readAt: null },
    data: { readAt: new Date() },
  });
  revalidatePath("/");
  return { success: true as const };
}
