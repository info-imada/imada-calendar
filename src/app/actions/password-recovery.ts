"use server";

import { after } from "next/server";
import { z } from "zod";

import { getEmailConfig } from "@/lib/email/config";
import { isolatedResendBaseUrl } from "@/lib/email/isolated-provider";
import { sendEmail } from "@/lib/email/resend";
import {
  historicalPasswordWritesEnabled, issueHistoricalRecovery, redeemHistoricalRecovery,
} from "@/lib/legacy-control-horario/password-management";
import { passwordChangeInputSchema } from "@/lib/validations/authentication";

export async function requestHistoricalPasswordRecovery(input: unknown) {
  const email = z.string().trim().toLowerCase().max(320).email().safeParse(input);
  if (email.success && historicalPasswordWritesEnabled() && !process.env.E2E_EMAIL_RECIPIENT_OVERRIDE?.trim()) {
    after(async () => {
      try {
        const { appUrl } = getEmailConfig();
        // The fragment stays out of HTTP access logs and the Referer header.
        if (!appUrl.startsWith("https://") && !(appUrl === "http://127.0.0.1:39261" && isolatedResendBaseUrl())) return;
        const recovery = await issueHistoricalRecovery(email.data);
        if (!recovery) return;
        const link = new URL("/recover-password", appUrl);
        link.hash = recovery.token;
        await sendEmail({
          to: [recovery.email],
          subject: "Recupera tu acceso a Registro de Tarea",
          text: `Abre este enlace para elegir una nueva contraseña. Es de un solo uso y vence en 20 minutos.\n\n${link.href}`,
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
    return { success: await redeemHistoricalRecovery(parsed.data.token, parsed.data.password) };
  } catch {
    return { success: false };
  }
}
