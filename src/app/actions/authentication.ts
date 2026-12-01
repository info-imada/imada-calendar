"use server";

import { hasIndependentImadaCredential } from "@/lib/credential-authority/policy";
import { getCurrentUser } from "@/lib/auth";
import { changeNativePassword } from "@/lib/security/password-recovery";
import { passwordChangeInputSchema } from "@/lib/validations/authentication";

export type ChangePasswordResult =
  | { success: true }
  | {
      success: false;
      errorCode?: "IMADA_PASSWORD_SETUP_REQUIRED" | "CURRENT_PASSWORD_REQUIRED" | "CURRENT_PASSWORD_INVALID" | "TOO_MANY_ATTEMPTS";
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

  if (!hasIndependentImadaCredential(user) || !user.credential) return { success: false, errorCode: "IMADA_PASSWORD_SETUP_REQUIRED" };

  try {
    return await changeNativePassword(user.id, user.credential.passwordHash, parsedInput.data.password,
      typeof input.currentPassword === "string" ? input.currentPassword : undefined);
  } catch {
    return { success: false };
  }
}
