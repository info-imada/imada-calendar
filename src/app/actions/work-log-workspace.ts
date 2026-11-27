"use server";

import { getCurrentUser } from "@/lib/auth";
import { getWorkLogWorkspaceModel } from "@/lib/work-logs/read-model";
import { z } from "zod";

export async function loadWorkLogWorkspace(activityId?: string) {
  const user = await getCurrentUser();
  if (!user || (activityId && !z.string().cuid().safeParse(activityId).success)) return null;
  const workspace = await getWorkLogWorkspaceModel(user.id, { initialActivityId: activityId });
  return workspace.capabilities.canCreate || workspace.activeWorkLog ? workspace : null;
}
