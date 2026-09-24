import { PDFDocument, PDFPage, PDFString, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { readFile } from "node:fs/promises";
import path from "node:path";

import type { WorkLogPresentation } from "@/features/work-logs/work-log-types";
import { formatDate, formatDateTime, formatDuration, formatWorkLogStatus, normalizeCustomerDisplayName } from "@/lib/presentation/formatters";
import type { WorkLogDocumentView } from "@/lib/work-logs/shared-view-model";

type PdfAttachment = { originalName: string; mimeType: string; bytes?: Uint8Array; url?: string; sizeBytes?: number | null };
const PAGE = { width: 612, height: 792, margin: 42, footer: 34, bottom: 58 };
const COLORS = { ink: rgb(0.1, 0.16, 0.28), muted: rgb(0.35, 0.4, 0.5), brand: rgb(0.09, 0.48, 0.35), border: rgb(0.86, 0.88, 0.9) };

function isPresentation(workLog: WorkLogPresentation | WorkLogDocumentView): workLog is WorkLogPresentation {
  return "historyId" in workLog;
}

function addUriLink(document: PDFDocument, page: PDFPage, url: string, x: number, y: number, width: number) {
  const annotation = document.context.obj({ Type: "Annot", Subtype: "Link", Rect: [x, y - 3, x + width, y + 12], Border: [0, 0, 0], A: { Type: "Action", S: "URI", URI: PDFString.of(url) } });
  page.node.addAnnot(document.context.register(annotation));
}

async function embedImadaLogo(document: PDFDocument) {
  try { return await document.embedJpg(await readFile(path.join(process.cwd(), "public", "imada-logo.jpg"))); } catch { return null; }
}

function splitLines(text: string, font: PDFFont, size: number, width: number) {
  const lines: string[] = [];
  for (const paragraph of text.replace(/\r/g, "").split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) > width && line) { lines.push(line); line = word; } else line = candidate;
    }
    if (line) lines.push(line);
    if (!paragraph.trim()) lines.push("");
  }
  return lines.length ? lines : [""];
}

function formatFileSize(value?: number | null) {
  if (!value || value < 1) return null;
  return value < 1024 * 1024 ? `${Math.ceil(value / 1024)} KB` : `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

export async function buildWorkLogPdf(workLog: WorkLogPresentation | WorkLogDocumentView, attachments: PdfAttachment[] = []): Promise<Uint8Array> {
  if (workLog.status !== "COMPLETED") throw new Error("PDF_REQUIRES_COMPLETED_WORK_LOG");
  const document = await PDFDocument.create();
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const logo = await embedImadaLogo(document);
  let pageNumber = 0;
  let page!: PDFPage;
  let y = 0;
  const newPage = (continuation = false) => {
    pageNumber += 1;
    page = document.addPage([PAGE.width, PAGE.height]);
    y = PAGE.height - PAGE.margin;
    if (logo) {
      const scale = Math.min(92 / logo.width, 30 / logo.height);
      page.drawImage(logo, { x: PAGE.margin, y: y - logo.height * scale, width: logo.width * scale, height: logo.height * scale });
    }
    page.drawText(continuation ? "Registro de Tarea completado (continuación)" : "Registro de Tarea completado", { x: logo ? 148 : PAGE.margin, y: y - 14, size: 16, font: bold, color: COLORS.ink });
    page.drawText("Resumen de jornada laboral completada · IMADA", { x: logo ? 148 : PAGE.margin, y: y - 29, size: 8.5, font: regular, color: COLORS.muted });
    page.drawLine({ start: { x: PAGE.margin, y: y - 38 }, end: { x: PAGE.width - PAGE.margin, y: y - 38 }, thickness: 0.8, color: COLORS.border });
    y -= 56;
    page.drawText(`Página ${pageNumber}`, { x: PAGE.width - PAGE.margin - 38, y: PAGE.footer, size: 8, font: regular, color: COLORS.muted });
  };
  const ensure = (height: number) => { if (y - height < PAGE.bottom) newPage(true); };
  const drawSection = (title: string) => { ensure(24); page.drawText(title, { x: PAGE.margin, y, size: 11, font: bold, color: COLORS.brand }); y -= 19; };
  const drawDetail = (label: string, value: string | null | undefined) => {
    if (!value) return;
    const lines = splitLines(value, regular, 9.5, 340);
    ensure(Math.max(17, lines.length * 13 + 4));
    page.drawText(label, { x: PAGE.margin, y, size: 9, font: bold, color: COLORS.muted });
    lines.forEach((line, index) => page.drawText(line, { x: 184, y: y - index * 13, size: 9.5, font: regular, color: COLORS.ink }));
    y -= Math.max(17, lines.length * 13 + 4);
  };
  const drawParagraph = (value: string) => {
    for (const line of splitLines(value, regular, 10, PAGE.width - PAGE.margin * 2)) {
      ensure(14);
      if (line) page.drawText(line, { x: PAGE.margin, y, size: 10, font: regular, color: COLORS.ink });
      y -= 14;
    }
  };

  newPage();
  const presentation = isPresentation(workLog);
  const technicianName = workLog.technician.name ?? workLog.technician.email ?? "";
  const technicianEmail = workLog.technician.email;
  const customer = normalizeCustomerDisplayName(presentation ? workLog.customer?.name : workLog.customer);
  const location = presentation ? workLog.customerLocation?.name ?? workLog.location : workLog.location;
  const reference = presentation ? workLog.machineReference : workLog.reference;
  drawSection("RESUMEN DE LA JORNADA");
  drawDetail("Técnico", technicianName);
  drawDetail("Email", technicianEmail);
  drawDetail("Estado", formatWorkLogStatus(workLog.status));
  drawDetail("Fecha de inicio", formatDate(workLog.workDate, workLog.timezone));
  drawDetail("Hora de inicio", formatDateTime(workLog.startedAt, workLog.timezone));
  drawDetail("Hora de finalización", workLog.endedAt ? formatDateTime(workLog.endedAt, workLog.timezone) : null);
  drawDetail("Fecha de completado", workLog.completedAt ? formatDateTime(workLog.completedAt, workLog.timezone) : null);
  drawDetail("Duración", formatDuration(workLog.durationMinutes));
  y -= 5;
  drawSection("TRABAJO REALIZADO");
  drawDetail("Cliente", customer);
  drawDetail("Ubicación", location);
  drawDetail("Modelo / serie", reference);
  ensure(32);
  page.drawText("Descripción", { x: PAGE.margin, y, size: 9, font: bold, color: COLORS.muted });
  y -= 16;
  drawParagraph(workLog.description ?? "Sin descripción.");
  if (attachments.length) {
    y -= 4;
    drawSection("GALERÍA DE ARCHIVOS");
    for (const attachment of attachments) {
      let image: Awaited<ReturnType<PDFDocument["embedJpg"]>> | null = null;
      try {
        if (attachment.bytes && attachment.mimeType === "image/jpeg") image = await document.embedJpg(attachment.bytes);
        if (attachment.bytes && attachment.mimeType === "image/png") image = await document.embedPng(attachment.bytes);
      } catch { image = null; }
      if (image) {
        const scale = Math.min(250 / image.width, 150 / image.height, 1);
        const imageHeight = image.height * scale;
        ensure(imageHeight + 36);
        page.drawImage(image, { x: PAGE.margin, y: y - imageHeight, width: image.width * scale, height: imageHeight });
        y -= imageHeight + 12;
        const name = `${attachment.originalName}${formatFileSize(attachment.sizeBytes) ? ` · ${formatFileSize(attachment.sizeBytes)}` : ""}`;
        page.drawText(name.slice(0, 100), { x: PAGE.margin, y, size: 8.5, font: regular, color: COLORS.muted });
        if (attachment.url) addUriLink(document, page, attachment.url, PAGE.margin, y, regular.widthOfTextAtSize(name.slice(0, 100), 8.5));
        y -= 16;
        continue;
      }
      ensure(28);
      const label = attachment.mimeType.startsWith("video/") ? `Vídeo: ${attachment.originalName}` : `Archivo: ${attachment.originalName}`;
      page.drawText(label.slice(0, 100), { x: PAGE.margin, y, size: 9.5, font: regular, color: COLORS.ink });
      const action = attachment.url ? (attachment.mimeType.startsWith("video/") ? "Ver vídeo" : "Abrir archivo") : "Archivo no disponible";
      page.drawText(action, { x: PAGE.margin, y: y - 13, size: 9, font: attachment.url ? bold : regular, color: attachment.url ? COLORS.brand : COLORS.muted });
      if (attachment.url) addUriLink(document, page, attachment.url, PAGE.margin, y - 13, bold.widthOfTextAtSize(action, 9));
      y -= 28;
    }
  }
  return document.save();
}
