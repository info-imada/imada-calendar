import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  after: vi.fn(),
  sendEmail: vi.fn(),
  appUrl: "https://calendar.example.test",
  issue: vi.fn(),
  redeem: vi.fn(),
  enabled: vi.fn(),
}));
vi.mock("next/server", () => ({ after: mocks.after }));
vi.mock("@/lib/email/config", () => ({ getEmailConfig: () => ({ appUrl: mocks.appUrl }) }));
vi.mock("@/lib/email/resend", () => ({ sendEmail: mocks.sendEmail }));
vi.mock("@/lib/security/password-recovery", () => ({
  issuePasswordRecovery: mocks.issue,
  redeemPasswordRecovery: mocks.redeem,
}));

import { requestHistoricalPasswordRecovery, resetHistoricalPassword } from "./password-recovery";

describe("historical password recovery actions", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.appUrl = "https://calendar.example.test";
    mocks.enabled.mockReturnValue(true);
  });

  it("permits a loopback recovery link only with the disposable QA email provider", async () => {
    mocks.appUrl = "http://127.0.0.1:39261";
    process.env.IMADA_ISOLATED_QA = "1";
    process.env.IMADA_ISOLATED_EMAIL_QA = "1";
    process.env.DATABASE_URL = "mysql://fixture:fixture@127.0.0.1:33317/imada_qa_disposable";
    process.env.NEXTAUTH_URL = mocks.appUrl;
    process.env.RESEND_TEST_BASE_URL = "http://127.0.0.1:39318";
    const token = "x".repeat(43);
    mocks.issue.mockResolvedValue({ token, email: "fixture@example.invalid" });
    await requestHistoricalPasswordRecovery("fixture@example.invalid");
    for (const [send] of mocks.after.mock.calls) await send();
    expect(mocks.sendEmail).toHaveBeenCalledWith(expect.objectContaining({
      text: expect.stringContaining(`http://127.0.0.1:39261/recover-password#${token}`),
    }));
    delete process.env.RESEND_TEST_BASE_URL;
    delete process.env.IMADA_ISOLATED_QA;
    delete process.env.IMADA_ISOLATED_EMAIL_QA;
  });

  it("returns an indistinguishable response and sends the token only in a direct email for an eligible account", async () => {
    const token = "x".repeat(43);
    mocks.issue.mockResolvedValueOnce(null).mockResolvedValueOnce({ token, email: "one@example.test" });
    const unknown = await requestHistoricalPasswordRecovery("unknown@example.test");
    const known = await requestHistoricalPasswordRecovery("one@example.test");
    expect(known).toEqual(unknown);
    expect(known).toEqual({ accepted: true });
    for (const [send] of mocks.after.mock.calls) await send();
    expect(mocks.sendEmail).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      to: ["one@example.test"], text: expect.stringContaining(`https://calendar.example.test/recover-password#${token}`),
    }));
  });

  it("allows native recovery with the historical write contract off", async () => {
    mocks.enabled.mockReturnValue(false);
    mocks.issue.mockResolvedValue({ token: "n".repeat(43), email: "one@example.test" });
    await expect(requestHistoricalPasswordRecovery("one@example.test")).resolves.toEqual({ accepted: true });
    for (const [send] of mocks.after.mock.calls) await send();
    expect(mocks.sendEmail).toHaveBeenCalledWith(expect.objectContaining({ sensitive: true, cc: [], text: expect.stringContaining(`/recover-password#${"n".repeat(43)}`) }));
  });

  it("rejects malformed tokens and mismatched passwords before attempting redemption", async () => {
    await expect(resetHistoricalPassword({ token: "short", password: "fixture-12345", confirmPassword: "fixture-12345" }))
      .resolves.toEqual({ success: false });
    await expect(resetHistoricalPassword({ token: "a".repeat(43), password: "fixture-12345", confirmPassword: "fixture-12346" }))
      .resolves.toEqual({ success: false });
    expect(mocks.redeem).not.toHaveBeenCalled();
  });
});
