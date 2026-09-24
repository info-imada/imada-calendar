import { describe, expect, it, vi } from "vitest";

import { createEmailAttachmentCapability, verifyEmailAttachmentCapability } from "@/lib/storage/email-attachment-capability";

describe("email attachment capabilities", () => {
  it("validates the precise work-log and attachment without exposing an R2 URL", () => {
    vi.stubEnv("NEXTAUTH_SECRET", "test-capability-secret-long-enough");
    const now = new Date("2026-09-10T12:00:00.000Z");
    const capability = createEmailAttachmentCapability("work-log-1", "attachment-1", now);
    expect(verifyEmailAttachmentCapability({ workLogId: "work-log-1", attachmentId: "attachment-1", expiresAt: String(capability.expiresAt), token: capability.token }, now)).toBe(true);
    expect(verifyEmailAttachmentCapability({ workLogId: "work-log-1", attachmentId: "attachment-2", expiresAt: String(capability.expiresAt), token: capability.token }, now)).toBe(false);
  });

  it("binds a numeric Control Horario ID to its explicit source", () => {
    vi.stubEnv("NEXTAUTH_SECRET", "test-capability-secret-long-enough");
    const now = new Date("2026-09-10T12:00:00.000Z");
    const capability = createEmailAttachmentCapability("71", "712", "CONTROL_HORARIO", now);

    expect(verifyEmailAttachmentCapability({
      source: "CONTROL_HORARIO",
      workLogId: "71",
      attachmentId: "712",
      expiresAt: String(capability.expiresAt),
      token: capability.token,
    }, now)).toBe(true);
    expect(verifyEmailAttachmentCapability({
      source: "CALENDAR",
      workLogId: "71",
      attachmentId: "712",
      expiresAt: String(capability.expiresAt),
      token: capability.token,
    }, now)).toBe(false);
  });
});
