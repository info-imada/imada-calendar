import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";
import { Resend } from "resend";

import { getEmailConfig } from "@/lib/email/config";
import { isolatedResendBaseUrl } from "@/lib/email/isolated-provider";
import { sanitizeHeader } from "@/lib/email/escape-html";
import { resolveEffectiveEmailRecipients } from "@/lib/notifications/recipients";

export type SendEmailInput = {
  to: string[];
  cc?: string[];
  subject: string;
  html?: string;
  text: string;
  replyTo?: string;
  /** Recovery links must never follow a QA recipient override or include CC. */
  sensitive?: boolean;
  attachments?: { filename: string; content: Buffer | string; contentType?: string }[];
};

export type SendEmailResult =
  | { success: true; id: string }
  | { success: false; error: string };

let resendClient: Resend | null = null;
let resendClientKey: string | null = null;

function getResendClient(apiKey: string) {
  if (!resendClient || resendClientKey !== apiKey) {
    const isolatedBaseUrl = isolatedResendBaseUrl();
    resendClient = new Resend(apiKey, isolatedBaseUrl ? { baseUrl: isolatedBaseUrl } : undefined);
    resendClientKey = apiKey;
  }
  return resendClient;
}

export function resetResendClientForTests() {
  resendClient = null;
  resendClientKey = null;
}

export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  try {
    if (input.sensitive && (process.env.E2E_EMAIL_RECIPIENT_OVERRIDE?.trim() || input.cc?.length || input.to.length !== 1)) {
      return { success: false, error: "SENSITIVE_EMAIL_RECIPIENTS_FORBIDDEN" };
    }
    const config = getEmailConfig();
    // This is deliberately the last recipient transformation. It covers every
    // delivery path, including direct credential mail and outbox retries.
    const recipients = resolveEffectiveEmailRecipients({
      to: input.to,
      cc: input.cc ?? [],
    });
    if (!recipients.to.length) return { success: false, error: "NO_PRIMARY_RECIPIENT" };
    const subject = sanitizeHeader(input.subject);
    const replyTo = input.replyTo
      ? sanitizeHeader(input.replyTo)
      : config.replyTo;
    // Embed the corporate logo: mail clients need not fetch a protected app URL.
    // Only this application-owned asset is eligible; never fetch arbitrary URLs.
    let html = input.html;
    const attachments = input.attachments?.map(attachment => ({ ...attachment })) ?? [];
    const publicLogo = new URL("/imada-logo.jpg", config.appUrl).href;
    let inlineLogo: { filename: string; content: Buffer; contentType: string; contentId: string } | undefined;
    if (html?.includes(publicLogo)) {
      try {
        const content = await readFile(path.join(process.cwd(), "public", "imada-logo.jpg"));
        inlineLogo = { filename: "imada-logo.jpg", content, contentType: "image/jpeg", contentId: "imada-corporate-logo" };
        html = html.replaceAll(publicLogo, "cid:imada-corporate-logo");
      } catch {
        // The public HTTPS URL remains a compatible fallback if packaging fails.
      }
    }
    const { data, error } = await getResendClient(config.apiKey).emails.send({
      from: config.from,
      to: recipients.to,
      cc: recipients.cc.length ? recipients.cc : undefined,
      subject,
      html,
      text: input.text,
      replyTo,
      attachments: [...attachments.map((attachment) => ({
        filename: sanitizeHeader(attachment.filename),
        content: attachment.content,
        contentType: attachment.contentType,
      })), ...(inlineLogo ? [inlineLogo] : [])],
    });
    if (error) return { success: false, error: error.message };
    return { success: true, id: data?.id ?? "" };
  } catch (error) {
    const message =
      error instanceof Error && error.message === "EMAIL_NOT_CONFIGURED"
        ? "EMAIL_NOT_CONFIGURED"
        : "EMAIL_DELIVERY_FAILED";
    return { success: false, error: message };
  }
}
