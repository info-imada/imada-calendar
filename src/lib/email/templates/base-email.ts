import { escapeHtml } from "@/lib/email/escape-html";
import { IMADA_BRAND } from "@/lib/brand/imada";

export type EmailContent = { subject: string; html: string; text: string; attachments?: { filename: string; content: Buffer | string; contentType?: string }[] };

// Email clients do not load the application's CSS, so IMADA's compact
// transactional design tokens are intentionally inlined here.
const DESIGN = {
  colors: {
    primary: "#7CBB3B",
    white: "#FFFFFF",
    gray50: "#FAFAFA",
    gray100: "#F5F5F5",
    gray200: "#EEEEEE",
    gray300: "#E0E0E0",
    gray600: "#757575",
    gray700: "#616161",
    gray800: "#424242",
    gray900: "#212121",
  },
  fontFamily: "'Segoe UI',-apple-system,BlinkMacSystemFont,Roboto,'Helvetica Neue',Arial,sans-serif",
} as const;

export function buildBaseEmail(input: {
  title: string;
  intro: string;
  details: Array<{ label: string; value: string | null | undefined }>;
  actionLabel?: string;
  actionUrl?: string;
  note?: string;
  logoUrl: string;
  contentHtml?: string;
}): { html: string; text: string } {
  const details = input.details.filter((item) => item.value);
  const detailRows = details
    .map(
      ({ label, value }) => `<tr><td style="padding:12px 20px;border-bottom:1px solid ${DESIGN.colors.gray200};font-family:${DESIGN.fontFamily};font-size:12px;font-weight:400;color:${DESIGN.colors.gray600};width:38%;vertical-align:top;background-color:${DESIGN.colors.gray50}">${escapeHtml(label)}</td><td style="padding:12px 20px;border-bottom:1px solid ${DESIGN.colors.gray200};font-family:${DESIGN.fontFamily};font-size:14px;color:${DESIGN.colors.gray900};font-weight:400;line-height:1.5;word-break:break-word;background-color:${DESIGN.colors.white}">${escapeHtml(value ?? "")}</td></tr>`,
    )
    .join("");
  const action = input.actionUrl
    ? `<table role="presentation" width="100%"><tr><td align="center" style="padding-top:22px"><a href="${escapeHtml(input.actionUrl)}" style="display:inline-block;min-height:44px;box-sizing:border-box;padding:13px 24px;border-radius:8px;background-color:${DESIGN.colors.primary};font-family:${DESIGN.fontFamily};color:${DESIGN.colors.gray900};text-decoration:none;font-size:14px;font-weight:700">${escapeHtml(input.actionLabel ?? "Abrir Registro de Tarea IMADA")}</a></td></tr></table>`
    : "";
  const note = input.note
    ? `<p style="margin:20px 0 0;font-family:${DESIGN.fontFamily};color:${DESIGN.colors.gray600};font-size:13px;line-height:1.6">${escapeHtml(input.note)}</p>`
    : "";

  return {
    html: `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:0;background-color:${DESIGN.colors.gray100};font-family:${DESIGN.fontFamily};color:${DESIGN.colors.gray800};-webkit-font-smoothing:antialiased"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;table-layout:fixed;background-color:${DESIGN.colors.gray100}"><tr><td align="center" style="padding:20px 12px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;max-width:640px;table-layout:fixed;margin:0 auto;background-color:${DESIGN.colors.white};border:1px solid ${DESIGN.colors.gray300};border-radius:12px;overflow:hidden"><tr><td align="center" style="background-color:${DESIGN.colors.primary};padding:18px 24px"><img src="${escapeHtml(input.logoUrl)}" alt="${escapeHtml(IMADA_BRAND.logoAlt)}" width="118" style="max-width:118px;height:auto;display:block;margin-bottom:8px"><h1 style="margin:0;font-family:${DESIGN.fontFamily};font-size:18px;font-weight:700;line-height:1.3;color:${DESIGN.colors.gray900}">${escapeHtml(input.title)}</h1></td></tr><tr><td style="padding:20px"><p style="margin:0 0 16px;font-family:${DESIGN.fontFamily};font-size:14px;line-height:1.6;color:${DESIGN.colors.gray700}">${escapeHtml(input.intro)}</p><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;border:1px solid ${DESIGN.colors.gray300};border-radius:8px;overflow:hidden;border-collapse:separate">${detailRows}</table>${input.contentHtml ?? ""}${action}${note}</td></tr><tr><td align="center" style="padding:16px 24px;background-color:${DESIGN.colors.gray100};border-top:1px solid ${DESIGN.colors.gray200}"><p style="margin:0 0 4px;font-family:${DESIGN.fontFamily};font-size:11px;line-height:1.5;color:${DESIGN.colors.gray600}">Mensaje automático de <strong style="color:${DESIGN.colors.gray700}">Registro de Tarea IMADA</strong></p><p style="margin:0;font-family:${DESIGN.fontFamily};font-size:10px;color:${DESIGN.colors.gray600}">© ${new Date().getFullYear()} ${IMADA_BRAND.name}. ${IMADA_BRAND.footerText}</p></td></tr></table></td></tr></table></body></html>`,
    text: [
      input.title,
      "=".repeat(input.title.length),
      "",
      input.intro,
      "",
      ...details.map(({ label, value }) => `${label}: ${value}`),
      ...(input.actionUrl
        ? ["", `${input.actionLabel ?? "Abrir Registro de Tarea IMADA"}: ${input.actionUrl}`]
        : []),
      ...(input.note ? ["", input.note] : []),
    ].join("\n"),
  };
}
