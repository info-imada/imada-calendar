"use server";

import { after } from "next/server";
import { z } from "zod";

import { buildRecoveryLink, getRecoveryEmailOrigin } from "@/lib/email/recovery-link";
import { sendEmail } from "@/lib/email/resend";
import { buildPasswordRecoveryEmail } from "@/lib/email/templates/account-email";
import {
  issuePasswordRecovery, redeemPasswordRecovery,
} from "@/lib/security/password-recovery";
import { passwordChangeInputSchema } from "@/lib/validations/authentication";

export async function requestHistoricalPasswordRecovery(input: unknown) {
  const email = z.string().trim().toLowerCase().max(320).email().safeParse(input);
  if (email.success && !process.env.E2E_EMAIL_RECIPIENT_OVERRIDE?.trim()) {
    after(async () => {
      try {
        const appUrl = getRecoveryEmailOrigin();
        const recovery = await issuePasswordRecovery(email.data);
        if (!recovery) return;
        await sendEmail({
          to: [recovery.email],
          cc: [],
          sensitive: true,
          ...buildPasswordRecoveryEmail(appUrl, buildRecoveryLink(appUrl, recovery.token)),
        });
      } catch {
        // A public response must not distinguish delivery, account or storage errors.
      }
    });
  }
  return { accepted: true };
}

export async function resetHistoricalPassword(input: unknown) {
  const parsed = z.object({
    token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
    password: z.string().max(128),
    confirmPassword: z.string().max(128),
  }).safeParse(input);
  if (!parsed.success || !passwordChangeInputSchema.safeParse(parsed.data).success) return { success: false };
  try {
    return { success: await redeemPasswordRecovery(parsed.data.token, parsed.data.password) };
  } catch {
    return { success: false };
  }
}
