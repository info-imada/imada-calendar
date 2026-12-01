import { z } from "zod";

const catalogId = z.string().trim().min(1).max(191).regex(/^[a-zA-Z0-9_-]+$/);

export const journeyActivityInput = z.object({
  journeyId: z.string().cuid(),
  activityId: z.string().cuid(),
  edit: z.boolean().default(false),
  title: z.string().trim().min(3).max(160),
  customerId: catalogId,
  typeId: catalogId,
  priorityId: catalogId,
  partNumber: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(4000),
});
