import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ sendEmail: vi.fn(), issue: vi.fn() }));

vi.mock("@/lib/email/config", () => ({
  getEmailConfig: () => ({ appUrl: "https://calendar.example.com" }),
}));
vi.mock("@/lib/email/resend", () => ({ sendEmail: mocks.sendEmail }));
vi.mock("@/lib/security/password-recovery", () => ({ issuePasswordRecovery: mocks.issue }));

import { sendEphemeralCredentialEmail } from "@/lib/notifications/account-notifications";

describe("credential notifications", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.issue.mockResolvedValue({ token: "x".repeat(43), email: "user@example.com" });
  });

  it("replaces temporary credentials with a one-use link only to the affected user without cc", async () => {
    mocks.sendEmail.mockResolvedValue({ success: true, id: "resend-1" });
    await expect(sendEphemeralCredentialEmail({
      kind: "USER_WELCOME",
      user: { id: "user-1", email: "User@Example.com", name: "Usuario" },
      temporaryPassword: "Combi-temporal9!",
    })).resolves.toBe("SENT");
    expect(mocks.sendEmail).toHaveBeenCalledWith(expect.objectContaining({
      to: ["user@example.com"],
      cc: [],
      text: expect.stringContaining(`/recover-password#${"x".repeat(43)}`),
    }));
    expect(JSON.stringify(mocks.sendEmail.mock.calls)).not.toContain("Combi-temporal9!");
    expect(mocks.issue).toHaveBeenCalledWith("user@example.com");
  });

  it("fails safely when issuance is unavailable instead of mailing a password", async () => {
    mocks.issue.mockResolvedValue(null);
    await expect(sendEphemeralCredentialEmail({ kind: "PASSWORD_RESET", user: { id: "user-1", email: "user@example.com", name: "Usuario" }, temporaryPassword: "secret-not-for-email" })).resolves.toBe("FAILED");
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });
});
