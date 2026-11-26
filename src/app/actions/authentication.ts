"use server";

import { appendAuditLog } from "@/lib/audit";
import { getCurrentUser } from "@/lib/auth";
import { changeHistoricalPassword, historicalPasswordWritesEnabled } from "@/lib/legacy-control-horario/password-management";
import { hashPassword } from "@/lib/password";
import { getPrisma } from "@/lib/prisma";
import { passwordChangeInputSchema } from "@/lib/validations/authentication";

export type ChangePasswordResult =
  | { success: true }
  | {
      success: false;
      errorCode?: "LEGACY_PASSWORD_MANAGED_EXTERNALLY";
    };

export async function changePassword(input: {
  password: string;
  confirmPassword: string;
  currentPassword?: string;
}): Promise<ChangePasswordResult> {
  const user = await getCurrentUser({ allowPasswordChange: true });
  const parsedInput = passwordChangeInputSchema.safeParse(input);

  if (!user || !parsedInput.success)
    return { success: false };

  if (user.credentialAuthority === "CONTROL_HORARIO") {
    if (!historicalPasswordWritesEnabled()) return { success: false, errorCode: "LEGACY_PASSWORD_MANAGED_EXTERNALLY" };
    if (!user.legacyIdentity || !user.email || typeof input.currentPassword !== "string" ||
        !input.currentPassword.length || input.currentPassword.length > 128) return { success: false };
    try {
      const changed = await changeHistoricalPassword(user.id, user.email, input.currentPassword, parsedInput.data.password);
      return changed ? { success: true } : { success: false };
    } catch {
      return { success: false };
    }
  }

  if (user.credentialAuthority !== "NATIVE" || user.legacyIdentity || !user.credential) return { success: false };

  await getPrisma().userCredential.update({
    where: { userId: user.id },
    data: {
      passwordHash: await hashPassword(parsedInput.data.password),
      mustChangePassword: false,
      changedAt: new Date(),
    },
  });
  await appendAuditLog({
    actorId: user.id,
    entityType: "UserCredential",
    entityId: user.id,
    action: "CHANGE_PASSWORD",
  });
  return { success: true };
}
