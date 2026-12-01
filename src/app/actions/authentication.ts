"use server";

import { hasImadaCredentialAuthority } from "@/lib/credential-authority/policy";
import { getCurrentUser } from "@/lib/auth";
import { changeHistoricalPassword, historicalPasswordWritesEnabled } from "@/lib/legacy-control-horario/password-management";
import { changeNativePassword } from "@/lib/security/password-recovery";
import { passwordChangeInputSchema } from "@/lib/validations/authentication";

export type ChangePasswordResult =
  | { success: true }
  | {
      success: false;
      errorCode?: "LEGACY_PASSWORD_MANAGED_EXTERNALLY" | "CURRENT_PASSWORD_REQUIRED" | "CURRENT_PASSWORD_INVALID" | "TOO_MANY_ATTEMPTS";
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

  if (!hasImadaCredentialAuthority(user) || !user.credential) return { success: false };

  try {
    return await changeNativePassword(user.id, user.credential.passwordHash, parsedInput.data.password,
      typeof input.currentPassword === "string" ? input.currentPassword : undefined);
  } catch {
    return { success: false };
  }
}
