import "server-only";

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

import { IMADA_LOGOS } from "@/lib/brand/imada";
import { getEmailConfig, type EmailConfig } from "@/lib/email/config";
import { sanitizeHeader } from "@/lib/email/escape-html";
import { isolatedResendBaseUrl } from "@/lib/email/isolated-provider";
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

type ProviderResult =
  | { success: true; id: string }
  | { success: false; error: string; disposition: "retry" | "review" | "rejected" };

const PROVIDER_TIMEOUT_MS = 10_000;

export function getEmailTransport(apiKey: string) {
  const baseUrl = isolatedResendBaseUrl() ?? "https://api.resend.com";
  return {
    endpoint: `${baseUrl}/emails`,
    apiKey,
    identity: createHash("sha256").update(JSON.stringify([baseUrl, apiKey])).digest("hex"),
  };
}

export async function prepareEmail(input: SendEmailInput, config: EmailConfig): Promise<string> {
  if (input.sensitive && (process.env.E2E_EMAIL_RECIPIENT_OVERRIDE?.trim() || input.cc?.length || input.to.length !== 1)) {
    throw new Error("SENSITIVE_EMAIL_RECIPIENTS_FORBIDDEN");
  }
  const recipients = resolveEffectiveEmailRecipients({ to: input.to, cc: input.cc ?? [] });
  if (!recipients.to.length) throw new Error("NO_PRIMARY_RECIPIENT");

  let html = input.html;
  const attachments: { filename: string; content: string; content_type?: string; content_id?: string }[] =
    input.attachments?.map((attachment) => ({
      filename: sanitizeHeader(attachment.filename),
      content: typeof attachment.content === "string" ? attachment.content : attachment.content.toString("base64"),
      content_type: attachment.contentType,
    })) ?? [];
  for (const logo of Object.values(IMADA_LOGOS)) {
    const logoSource = `src="cid:${logo.contentId}"`;
    if (!html?.includes(logoSource)) continue;
    try {
      attachments.push({
        filename: path.basename(logo.path),
        content: await readFile(path.join(process.cwd(), "public", logo.path), "base64"),
        content_type: "image/png",
        content_id: logo.contentId,
      });
    } catch {
      html = html.replace(new RegExp(`<img\\b[^>]*\\b${logoSource}[^>]*>`, "g"), "");
    }
  }
  return JSON.stringify({
    from: config.from,
    to: recipients.to,
    cc: recipients.cc.length ? recipients.cc : undefined,
    subject: sanitizeHeader(input.subject),
    html,
    text: input.text,
    reply_to: input.replyTo ? sanitizeHeader(input.replyTo) : config.replyTo,
    attachments,
  });
}

export async function sendPreparedEmail(
  body: string,
  transport: ReturnType<typeof getEmailTransport>,
  idempotencyKey?: string,
): Promise<ProviderResult> {
  const signal = AbortSignal.timeout(PROVIDER_TIMEOUT_MS);
  try {
    const response = await fetch(transport.endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${transport.apiKey}`,
        "Content-Type": "application/json",
        ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
      },
      body,
      signal,
      redirect: "error",
      cache: "no-store",
    });
    const data: { id?: unknown; name?: unknown } | null = await response.json().catch(() => null);
    if (response.ok && typeof data?.id === "string" && data.id.trim() && data.id.length <= 191) {
      return { success: true, id: data.id };
    }
    if (signal.aborted) return { success: false, error: "EMAIL_PROVIDER_TIMEOUT", disposition: "retry" };
    if (response.ok) return { success: false, error: "EMAIL_PROVIDER_INVALID_RESPONSE", disposition: "retry" };
    if (response.status === 409) {
      if (data?.name === "concurrent_idempotent_requests") {
        return { success: false, error: "EMAIL_PROVIDER_CONCURRENT_REQUEST", disposition: "retry" };
      }
      return { success: false, error: "EMAIL_PROVIDER_IDEMPOTENCY_CONFLICT", disposition: "review" };
    }
    const error = `EMAIL_PROVIDER_HTTP_${response.status}`;
    const retry = response.status >= 500 || [408, 425, 429].includes(response.status);
    return { success: false, error, disposition: retry ? "retry" : "rejected" };
  } catch {
    return { success: false, error: signal.aborted ? "EMAIL_PROVIDER_TIMEOUT" : "EMAIL_DELIVERY_FAILED", disposition: "retry" };
  }
}

/** Credential links stay ephemeral and are never scheduled for automatic retry. */
export async function sendEmail(input: SendEmailInput): Promise<
  { success: true; id: string } | { success: false; error: string }
> {
  try {
    const config = getEmailConfig();
    const result = await sendPreparedEmail(await prepareEmail(input, config), getEmailTransport(config.apiKey));
    return result.success ? result : { success: false, error: result.error };
  } catch (error) {
    if (error instanceof Error && ["EMAIL_NOT_CONFIGURED", "NO_PRIMARY_RECIPIENT", "SENSITIVE_EMAIL_RECIPIENTS_FORBIDDEN"].includes(error.message)) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "EMAIL_DELIVERY_FAILED" };
  }
}
