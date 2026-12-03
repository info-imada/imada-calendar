import { readFile } from "node:fs/promises";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { sendEmail } from "@/lib/email/resend";
import { buildPasswordRecoveryEmail } from "@/lib/email/templates/account-email";

const fetchEmail = vi.fn<typeof fetch>();
const accepted = (id: string) => Response.json({ id });
function sentBody() {
  return JSON.parse(fetchEmail.mock.calls.at(-1)?.[1]?.body as string);
}

describe("sendEmail", () => {
  beforeEach(() => {
    fetchEmail.mockReset();
    vi.stubGlobal("fetch", fetchEmail);
    vi.stubEnv("E2E_EMAIL_RECIPIENT_OVERRIDE", "");
    vi.stubEnv("IMADA_ISOLATED_EMAIL_QA", "0");
    vi.stubEnv("RESEND_TEST_BASE_URL", "");
    vi.stubEnv("RESEND_API_KEY", "re_test_key");
    vi.stubEnv("RESEND_FROM_EMAIL", "calendar@example.com");
    vi.stubEnv("RESEND_FROM_NAME", "Calendar");
    vi.stubEnv("NEXTAUTH_URL", "https://calendar.example.com");
  });

  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it("sends one message with to and cc arrays", async () => {
    fetchEmail.mockResolvedValue(accepted("email-1"));

    await expect(
      sendEmail({
        cc: ["admin@example.com"],
        html: "<p>Hola</p>",
        subject: "Actividad creada",
        text: "Hola",
        to: ["tech@example.com"],
      }),
    ).resolves.toEqual({ success: true, id: "email-1" });

    expect(sentBody()).toMatchObject({
        cc: ["admin@example.com"],
        from: "Registro de Tarea IMADA <calendar@example.com>",
        to: ["tech@example.com"],
    });
    expect(fetchEmail).toHaveBeenCalledWith("https://api.resend.com/emails", expect.objectContaining({
      signal: expect.any(AbortSignal), redirect: "error",
    }));
  });

  it("attaches the PNG bytes for each logo CID in the template alongside the PDF", async () => {
    fetchEmail.mockResolvedValue(accepted("logo-mail"));
    const { html } = buildPasswordRecoveryEmail("https://example.invalid/recover-password#fixture");
    const pdf = { filename: "registro-de-tarea.pdf", content: Buffer.from("fixture"), contentType: "application/pdf" };
    await sendEmail({ to: ["native@example.invalid"], subject: "Marca IMADA", text: "Registro de Tarea IMADA", html, attachments: [pdf] });
    expect([...html.matchAll(/src="cid:([^"]+)"/g)].map((match) => match[1])).toEqual(["imada-corporate-logo", "imada-corporate-logo-dark"]);
    expect(html).toContain("prefers-color-scheme: dark");
    expect(html).toContain("<!--[if !mso]><!-->");
    expect(html).not.toMatch(/<img\b[^>]*\bsrc="(https?:|\/)/i);
    const [light, dark] = await Promise.all([readFile("public/brand/imada-light.png", "base64"), readFile("public/brand/imada-dark.png", "base64")]);
    expect(sentBody()).toMatchObject({
      html,
      attachments: [{ filename: pdf.filename, content: pdf.content.toString("base64"), content_type: pdf.contentType },
        { filename: "imada-light.png", content_id: "imada-corporate-logo", content_type: "image/png", content: light },
        { filename: "imada-dark.png", content_id: "imada-corporate-logo-dark", content_type: "image/png", content: dark },
      ],
    });
  });

  it("enforces the E2E recipient override at the final send boundary", async () => {
    vi.stubEnv("E2E_EMAIL_RECIPIENT_OVERRIDE", "operador@example.invalid");
    fetchEmail.mockResolvedValue(accepted("email-e2e"));

    await sendEmail({
      cc: ["admin@example.com"],
      subject: "Prueba",
      text: "Contenido",
      to: ["tech@example.com"],
    });

    expect(sentBody()).toMatchObject({
      to: ["operador@example.invalid"],

    });
  });

  it("returns a typed failure without throwing provider errors", async () => {
    fetchEmail.mockResolvedValue(Response.json({ message: "rate limited" }, { status: 429 }));

    await expect(
      sendEmail({ subject: "Aviso", text: "Texto", to: ["tech@example.com"] }),
    ).resolves.toEqual({ success: false, error: "EMAIL_PROVIDER_HTTP_429" });
  });

  it("never reroutes recovery tokens through the QA override", async () => {
    vi.stubEnv("E2E_EMAIL_RECIPIENT_OVERRIDE", "qa@example.invalid");
    await expect(sendEmail({ to: ["tech@example.com"], subject: "Recovery", text: "secret-link", sensitive: true }))
      .resolves.toEqual({ success: false, error: "SENSITIVE_EMAIL_RECIPIENTS_FORBIDDEN" });
    expect(fetchEmail).not.toHaveBeenCalled();
  });

  it("fails safely when Resend is not configured", async () => {
    vi.stubEnv("RESEND_API_KEY", "");

    await expect(
      sendEmail({ subject: "Aviso", text: "Texto", to: ["tech@example.com"] }),
    ).resolves.toEqual({ success: false, error: "EMAIL_NOT_CONFIGURED" });
  });

  it("uses the local fake provider only with the exact disposable QA target", async () => {
    vi.stubEnv("IMADA_ISOLATED_QA", "1");
    vi.stubEnv("IMADA_ISOLATED_EMAIL_QA", "1");
    vi.stubEnv("DATABASE_URL", "mysql://fixture:fixture@127.0.0.1:33317/imada_qa_disposable");
    vi.stubEnv("NEXTAUTH_URL", "http://127.0.0.1:39261");
    vi.stubEnv("RESEND_TEST_BASE_URL", "http://127.0.0.1:39318");
    fetchEmail.mockResolvedValue(accepted("fake-1"));
    await sendEmail({ to: ["fixture@example.invalid"], subject: "Prueba", text: "Texto" });
    expect(fetchEmail).toHaveBeenCalledWith("http://127.0.0.1:39318/emails", expect.objectContaining({
      headers: expect.objectContaining({ Authorization: "Bearer re_test_key" }),
    }));
    vi.stubEnv("IMADA_ISOLATED_QA", "0");
    await expect(sendEmail({ to: ["fixture@example.invalid"], subject: "Prueba", text: "Texto" }))
      .resolves.toEqual({ success: false, error: "EMAIL_DELIVERY_FAILED" });
    expect(fetchEmail).toHaveBeenCalledTimes(1);
  });
});
