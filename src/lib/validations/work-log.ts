import { z } from "zod";

import { workLogAttachmentIdsSchema } from "@/lib/validations/work-log-attachments";

const cuid = z.string().cuid();
// Calendar transition records use CUIDs; shared Control Horario records use
// unsigned bigint IDs serialized as decimal strings. Source is resolved server-side.
const workLogIdentifier = z.union([cuid, z.string().regex(/^[1-9]\d{0,19}$/).refine((id) => id.length < 20 || id <= "18446744073709551615")]);
const workLogSource = z.enum(["CALENDAR", "CONTROL_HORARIO"]).optional();
const optionalText = (max: number) => z.string().trim().max(max).optional();
const requiredText = (max: number) => z.string().trim().min(1).max(max);

const territoryId = z.string().trim().min(1).max(191).regex(/^[a-zA-Z0-9_-]+$/);

export const startWorkLogInputSchema = z.union([
  z.strictObject({ activityId: cuid }),
  z.strictObject({ countryId: territoryId, teamId: territoryId.optional() }),
  z.strictObject({}),
]);

const workLogFields = {
  customerId: cuid.optional(),
  customerLocationId: cuid.optional(),
  machineReference: optionalText(255),
  location: optionalText(255),
  description: optionalText(10_000),
  attachmentIds: workLogAttachmentIdsSchema,
};

export const draftWorkLogInputSchema = z.object({
  workLogId: workLogIdentifier,
  source: workLogSource,
  ...workLogFields,
});

export const completeWorkLogInputSchema = z.object({
  workLogId: workLogIdentifier,
  source: workLogSource,
  customerId: cuid,
  customerLocationId: cuid.optional(),
  machineReference: requiredText(255),
  location: optionalText(255),
  description: requiredText(10_000),
  attachmentIds: workLogAttachmentIdsSchema,
}).superRefine((value, context) => {
  if (!value.customerLocationId && !value.location) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["customerLocationId"],
      message: "Selecciona una ubicación o indica una ubicación manual.",
    });
  }
});

export const finishWorkLogInputSchema = z.object({
  workLogId: workLogIdentifier,
  source: workLogSource,
  draft: z.object(workLogFields).optional(),
});
export const resetWorkLogStartInputSchema = z.object({ workLogId: workLogIdentifier, source: workLogSource });
export const deleteWorkLogInputSchema = z.object({ workLogId: workLogIdentifier });
export const unlinkWorkLogInputSchema = z.object({ workLogId: workLogIdentifier });
export const cancelWorkLogInputSchema = z.object({
  workLogId: workLogIdentifier,
  reason: z.string().trim().min(2).max(1_000),
});

export const adminUpdateWorkLogInputSchema = draftWorkLogInputSchema;

export type StartWorkLogInput = z.infer<typeof startWorkLogInputSchema>;
export type DraftWorkLogInput = z.infer<typeof draftWorkLogInputSchema>;
export type CompleteWorkLogInput = z.infer<typeof completeWorkLogInputSchema>;
export type FinishWorkLogInput = z.infer<typeof finishWorkLogInputSchema>;
export type ResetWorkLogStartInput = z.infer<typeof resetWorkLogStartInputSchema>;
export type DeleteWorkLogInput = z.infer<typeof deleteWorkLogInputSchema>;
export type UnlinkWorkLogInput = z.infer<typeof unlinkWorkLogInputSchema>;
export type CancelWorkLogInput = z.infer<typeof cancelWorkLogInputSchema>;
export type AdminUpdateWorkLogInput = z.infer<typeof adminUpdateWorkLogInputSchema>;
