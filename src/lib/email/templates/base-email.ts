import { escapeHtml } from "@/lib/email/escape-html";
import { IMADA_BRAND, IMADA_LOGOS, IMADA_LOGO_SIZE } from "@/lib/brand/imada";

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
  contentHtml?: string;
}): { html: string; text: string } {
  const details = input.details.filter((item) => item.value);
  const detailRows = details
    .map(
      ({ label, value }) => `<tr><td style="padding:12px 20px;border-bottom:1px solid ${DESIGN.colors.gray200};font-family:${DESIGN.fontFamily};font-size:12px;font-weight:400;color:${DESIGN.colors.gray600};width:38%;vertical-align:top;background-color:${DESIGN.colors.gray50}">${escapeHtml(label)}</td><td style="padding:12px 20px;border-bottom:1px solid ${DESIGN.colors.gray200};font-family:${DESIGN.fontFamily};font-size:14px;color:${DESIGN.colors.gray900};font-weight:400;line-height:1.5;word-break:break-word;background-color:${DESIGN.colors.white}">${escapeHtml(value ?? "")}</td></tr>`,
    )
    .join("");
  const actionLabel = input.actionLabel ?? `Abrir ${IMADA_BRAND.productName}`;
  const action = input.actionUrl
    ? `<table role="presentation" width="100%"><tr><td align="center" style="padding-top:22px"><a href="${escapeHtml(input.actionUrl)}" style="display:inline-block;min-height:44px;box-sizing:border-box;padding:13px 24px;border-radius:8px;background-color:${DESIGN.colors.primary};font-family:${DESIGN.fontFamily};color:${DESIGN.colors.gray900};text-decoration:none;font-size:14px;font-weight:700">${escapeHtml(actionLabel)}</a></td></tr></table>`
    : "";
  const note = input.note
    ? `<p style="margin:20px 0 0;font-family:${DESIGN.fontFamily};color:${DESIGN.colors.gray600};font-size:13px;line-height:1.6">${escapeHtml(input.note)}</p>`
    : "";

  const documentTitle = escapeHtml(input.title);
  const brandName = escapeHtml(IMADA_BRAND.productName);
  const detailsTable = detailRows ? `<table width="100%" cellspacing="0" cellpadding="0" style="border:1px solid ${DESIGN.colors.gray300};border-collapse:separate">${detailRows}</table>` : "";
  const logoWidth = 120;
  const logoHeight = logoWidth * IMADA_LOGO_SIZE.height / IMADA_LOGO_SIZE.width;
  const logoAttributes = `alt="${escapeHtml(IMADA_BRAND.logoAlt)}" width="${logoWidth}" height="${logoHeight}"`;
  const logoStyle = `width:${logoWidth}px;height:auto;margin:0 auto`;

  return {
    html: `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="color-scheme" content="light only">
  <title>${documentTitle}</title>
  <style>
    :root { color-scheme: light dark; }
    @media (prefers-color-scheme: dark) {
      .imada-mail-brand { background-color:#171717 !important; border-color:#393939 !important; }
      .imada-mail-name { color:#eeeeee !important; }
      .imada-mail-logo-light { display:none !important; }
      .imada-mail-logo-dark { display:block !important; max-height:none !important; overflow:visible !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background-color:${DESIGN.colors.gray100};font-family:${DESIGN.fontFamily};color:${DESIGN.colors.gray800}">
  <div aria-hidden="true" style="display:none;max-height:0;overflow:hidden;mso-hide:all">${escapeHtml(input.intro)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
    <tr><td align="center" style="padding:20px 12px">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px;table-layout:fixed;background-color:${DESIGN.colors.white};border:1px solid ${DESIGN.colors.gray300};border-top:4px solid ${DESIGN.colors.primary}">
        <tr><td align="center" bgcolor="${DESIGN.colors.white}" class="imada-mail-brand" style="padding:18px 20px;background-color:${DESIGN.colors.white};border-bottom:1px solid ${DESIGN.colors.gray200}">
          <img src="cid:${IMADA_LOGOS.light.contentId}" ${logoAttributes} class="imada-mail-logo-light" style="display:block;${logoStyle}">
          <!--[if !mso]><!-->
          <img src="cid:${IMADA_LOGOS.dark.contentId}" ${logoAttributes} class="imada-mail-logo-dark" style="display:none;max-height:0;overflow:hidden;mso-hide:all;${logoStyle}">
          <!--<![endif]-->
          <p class="imada-mail-name" style="margin:8px 0 0;font-size:13px;font-weight:700;color:${DESIGN.colors.gray700}">${brandName}</p>
        </td></tr>
        <tr><td style="padding:20px">
          <h1 style="margin:0 0 12px;font-size:22px;line-height:1.25;color:${DESIGN.colors.gray900}">${documentTitle}</h1>
          <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:${DESIGN.colors.gray700}">${escapeHtml(input.intro)}</p>
          ${detailsTable}${input.contentHtml ?? ""}${action}${note}
        </td></tr>
        <tr><td align="center" style="padding:16px 20px;background-color:${DESIGN.colors.gray100};border-top:1px solid ${DESIGN.colors.gray200}">
          <p style="margin:0;font-size:12px;line-height:1.5;color:${DESIGN.colors.gray700}">Mensaje automático de ${brandName}</p>
          <p style="margin:4px 0 0;font-size:11px;line-height:1.5;color:${DESIGN.colors.gray700}">© ${new Date().getFullYear()} ${IMADA_BRAND.name}. ${IMADA_BRAND.footerText}</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`,
    text: [
      input.title,
      "=".repeat(input.title.length),
      "",
      input.intro,
      "",
      ...details.map(({ label, value }) => `${label}: ${value}`),
      ...(input.actionUrl
        ? ["", `${actionLabel}: ${input.actionUrl}`]
        : []),
      ...(input.note ? ["", input.note] : []),
      "",
      `Mensaje automático de ${IMADA_BRAND.productName}`,
    ].join("\n"),
  };
}
