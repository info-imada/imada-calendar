import "server-only";

import { getEmailConfig } from "./config";
import { isolatedResendBaseUrl } from "./isolated-provider";

export function getRecoveryEmailOrigin() {
  if (process.env.E2E_EMAIL_RECIPIENT_OVERRIDE?.trim()) throw new Error("RECOVERY_RECIPIENT_OVERRIDE_FORBIDDEN");
  const { appUrl } = getEmailConfig();
  if (!appUrl.startsWith("https://") && !(appUrl === "http://127.0.0.1:39261" && isolatedResendBaseUrl())) {
    throw new Error("RECOVERY_HTTPS_REQUIRED");
  }
  return appUrl;
}

export function buildRecoveryLink(appUrl: string, token: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new Error("INVALID_RECOVERY_TOKEN");
  const url = new URL("/recover-password", appUrl);
  // Fragments never reach HTTP access logs or the Referer header.
  url.hash = token;
  return url.href;
}
