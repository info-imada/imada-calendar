import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import type { WorkLogRecordSource } from "@/lib/control-horario/types";

const DEFAULT_TTL_SECONDS = 60 * 60 * 24 * 30;

function getSecret() {
  const secret = process.env.NEXTAUTH_SECRET?.trim();
  if (!secret) throw new Error("EMAIL_ATTACHMENT_CAPABILITY_SECRET_MISSING");
  return secret;
}

function signature(value: string) {
  return createHmac("sha256", getSecret()).update(value).digest("base64url");
}

function payload(source: WorkLogRecordSource, workLogId: string, attachmentId: string, expiresAt: number) {
  return `${source}:${workLogId}:${attachmentId}:${expiresAt}`;
}

function legacyPayload(workLogId: string, attachmentId: string, expiresAt: number) {
  return `${workLogId}:${attachmentId}:${expiresAt}`;
}

export function createEmailAttachmentCapability(
  workLogId: string,
  attachmentId: string,
  sourceOrNow: WorkLogRecordSource | Date = "CALENDAR",
  now = new Date(),
) {
  const source = sourceOrNow instanceof Date ? "CALENDAR" : sourceOrNow;
  const issuedAt = sourceOrNow instanceof Date ? sourceOrNow : now;
  const expiresAt = Math.floor(issuedAt.getTime() / 1_000) + DEFAULT_TTL_SECONDS;
  return { expiresAt, token: signature(payload(source, workLogId, attachmentId, expiresAt)) };
}

export function verifyEmailAttachmentCapability(input: {
  workLogId: string;
  attachmentId: string;
  source?: WorkLogRecordSource;
  expiresAt: string | null;
  token: string | null;
}, now = new Date()) {
  const expiresAt = Number(input.expiresAt);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= Math.floor(now.getTime() / 1_000) || !input.token) return false;
  const source = input.source ?? "CALENDAR";
  const expected = signature(payload(source, input.workLogId, input.attachmentId, expiresAt));
  const actual = Buffer.from(input.token);
  const expectedBuffer = Buffer.from(expected);
  if (actual.length === expectedBuffer.length && timingSafeEqual(actual, expectedBuffer)) return true;
  // Existing Calendar email links were signed before source became explicit.
  // Retain only that safe compatibility path; shared rows have no ambiguity.
  if (source !== "CALENDAR") return false;
  const legacy = Buffer.from(signature(legacyPayload(input.workLogId, input.attachmentId, expiresAt)));
  return actual.length === legacy.length && timingSafeEqual(actual, legacy);
}

export function buildEmailAttachmentUrl(
  appUrl: string,
  workLogId: string,
  attachmentId: string,
  source: WorkLogRecordSource = "CALENDAR",
) {
  const capability = createEmailAttachmentCapability(workLogId, attachmentId, source);
  const url = new URL(`/api/email/work-logs/${workLogId}/attachments/${attachmentId}`, appUrl);
  url.searchParams.set("source", source);
  url.searchParams.set("expires", String(capability.expiresAt));
  url.searchParams.set("token", capability.token);
  return url.toString();
}
