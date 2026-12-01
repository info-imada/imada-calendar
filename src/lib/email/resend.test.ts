import { readFile } from "node:fs/promises";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ send: vi.fn(), constructor: vi.fn() }));

vi.mock("resend", () => ({
  Resend: class {
    constructor(key: string, options?: { baseUrl: string }) { mocks.constructor(key, options); }
    emails = { send: mocks.send };
  },
}));

import { resetResendClientForTests, sendEmail } from "@/lib/email/resend";
import { buildPasswordRecoveryEmail } from "@/lib/email/templates/account-email";

describe("sendEmail", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetResendClientForTests();
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.RESEND_FROM_EMAIL = "calendar@example.com";
    process.env.RESEND_FROM_NAME = "Calendar";
    process.env.NEXTAUTH_URL = "https://calendar.example.com";
  });

  it("sends one message with to and cc arrays", async () => {
    mocks.send.mockResolvedValue({ data: { id: "email-1" }, error: null });

    await expect(
      sendEmail({
        cc: ["admin@example.com"],
        html: "<p>Hola</p>",
        subject: "Actividad creada",
        text: "Hola",
        to: ["tech@example.com"],
      }),
    ).resolves.toEqual({ success: true, id: "email-1" });

    expect(mocks.send).toHaveBeenCalledWith(
      expect.objectContaining({
        cc: ["admin@example.com"],
        from: "Registro de Tarea IMADA <calendar@example.com>",
        to: ["tech@example.com"],
      }),
    );
  });

  it("attaches the PNG bytes for each logo CID in the template alongside the PDF", async () => {
    mocks.send.mockResolvedValue({ data: { id: "logo-mail" }, error: null });
    const { html } = buildPasswordRecoveryEmail("https://example.invalid/recover-password#fixture");
    const pdf = { filename: "registro-de-tarea.pdf", content: Buffer.from("fixture"), contentType: "application/pdf" };
    await sendEmail({ to: ["native@example.invalid"], subject: "Marca IMADA", text: "Registro de Tarea IMADA", html, attachments: [pdf] });
    expect([...html.matchAll(/src="cid:([^"]+)"/g)].map((match) => match[1])).toEqual(["imada-corporate-logo", "imada-corporate-logo-dark"]);
    expect(html).toContain("prefers-color-scheme: dark");
    expect(html).toContain("<!--[if !mso]><!-->");
    expect(html).not.toMatch(/<img\b[^>]*\bsrc="(https?:|\/)/i);
    const [light, dark] = await Promise.all([readFile("public/brand/imada-light.png", "base64"), readFile("public/brand/imada-dark.png", "base64")]);
    expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({
      html,
      attachments: [pdf,
        { filename: "imada-light.png", contentId: "imada-corporate-logo", contentType: "image/png", content: light },
        { filename: "imada-dark.png", contentId: "imada-corporate-logo-dark", contentType: "image/png", content: dark },
      ],
    }));
  });

  it("enforces the E2E recipient override at the final send boundary", async () => {
    process.env.E2E_EMAIL_RECIPIENT_OVERRIDE = "it1@combilift.es";
    mocks.send.mockResolvedValue({ data: { id: "email-e2e" }, error: null });

    await sendEmail({
      cc: ["admin@example.com"],
      subject: "Prueba",
      text: "Contenido",
      to: ["tech@example.com"],
    });

    expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({
      to: ["it1@combilift.es"],
      cc: undefined,
    }));
  });

  it("returns a typed failure without throwing provider errors", async () => {
    mocks.send.mockResolvedValue({ data: null, error: { message: "rate limited" } });

    await expect(
      sendEmail({ subject: "Aviso", text: "Texto", to: ["tech@example.com"] }),
    ).resolves.toEqual({ success: false, error: "rate limited" });
  });

  it("never reroutes recovery tokens through the QA override", async () => {
    process.env.E2E_EMAIL_RECIPIENT_OVERRIDE = "qa@example.invalid";
    await expect(sendEmail({ to: ["tech@example.com"], subject: "Recovery", text: "secret-link", sensitive: true }))
      .resolves.toEqual({ success: false, error: "SENSITIVE_EMAIL_RECIPIENTS_FORBIDDEN" });
    expect(mocks.send).not.toHaveBeenCalled();
    delete process.env.E2E_EMAIL_RECIPIENT_OVERRIDE;
  });

  it("fails safely when Resend is not configured", async () => {
    delete process.env.RESEND_API_KEY;

    await expect(
      sendEmail({ subject: "Aviso", text: "Texto", to: ["tech@example.com"] }),
    ).resolves.toEqual({ success: false, error: "EMAIL_NOT_CONFIGURED" });
  });

  it("uses the local fake provider only with the exact disposable QA target", async () => {
    process.env.IMADA_ISOLATED_QA = "1";
    process.env.IMADA_ISOLATED_EMAIL_QA = "1";
    process.env.DATABASE_URL = "mysql://fixture:fixture@127.0.0.1:33317/imada_qa_disposable";
    process.env.NEXTAUTH_URL = "http://127.0.0.1:39261";
    process.env.RESEND_TEST_BASE_URL = "http://127.0.0.1:39318";
    mocks.send.mockResolvedValue({ data: { id: "fake-1" }, error: null });
    await sendEmail({ to: ["fixture@example.invalid"], subject: "Prueba", text: "Texto" });
    expect(mocks.constructor).toHaveBeenCalledWith("re_test_key", { baseUrl: "http://127.0.0.1:39318" });
    delete process.env.RESEND_TEST_BASE_URL;
    delete process.env.IMADA_ISOLATED_QA;
    delete process.env.IMADA_ISOLATED_EMAIL_QA;
  });
});
