import "server-only";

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
    const { data, error } = await getResendClient(config.apiKey).emails.send({
      from: config.from,
      to: recipients.to,
      cc: recipients.cc.length ? recipients.cc : undefined,
      subject,
      html: input.html,
      text: input.text,
      replyTo,
      attachments: input.attachments?.map((attachment) => ({
        filename: sanitizeHeader(attachment.filename),
        content: attachment.content,
        contentType: attachment.contentType,
      })),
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
