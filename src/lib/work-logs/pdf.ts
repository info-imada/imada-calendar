import { workLogTemporalDisplay } from "@/lib/work-logs/time";
import { PDFDocument, PDFPage, PDFString, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { readFile } from "node:fs/promises";
import path from "node:path";

import { IMADA_LOGOS } from "@/lib/brand/imada";
import type { WorkLogPresentation } from "@/features/work-logs/work-log-types";
import { normalizeCustomerDisplayName } from "@/lib/presentation/formatters";
import { toDocumentActivity } from "./journey-activities";
import type { WorkLogDocumentView } from "@/lib/work-logs/shared-view-model";
import type { PreviewIssue } from "./document";

type PdfAttachment = { id?: string; originalName: string; mimeType: string; bytes?: Uint8Array; url?: string; sizeBytes?: number | null; previewIssue?: PreviewIssue };
const previewLabels: Record<PreviewIssue, string> = {
  MISSING: "ORIGINAL NO ENCONTRADO",
  TOO_LARGE: "ORIGINAL SUPERA EL LÍMITE DE VISTA",
  UNAVAILABLE: "VISTA PREVIA TEMPORALMENTE NO DISPONIBLE",
  UNSUPPORTED: "FORMATO SIN VISTA PREVIA",
  INVALID_IMAGE: "IMAGEN NO LEGIBLE",
};
const PAGE = { width: 595.28, height: 841.89, margin: 42, footer: 34, bottom: 58 };
const COLORS = { ink: rgb(0.1, 0.16, 0.28), muted: rgb(0.35, 0.4, 0.5), brand: rgb(0.24, 0.38, 0.12), accent: rgb(124 / 255, 187 / 255, 59 / 255), surface: rgb(0.97, 0.98, 0.96), border: rgb(0.86, 0.88, 0.9) };

function isPresentation(workLog: WorkLogPresentation | WorkLogDocumentView): workLog is WorkLogPresentation {
  return "historyId" in workLog;
}

function addUriLink(document: PDFDocument, page: PDFPage, url: string, x: number, y: number, width: number) {
  const annotation = document.context.obj({ Type: "Annot", Subtype: "Link", Rect: [x, y - 3, x + width, y + 12], Border: [0, 0, 0], A: { Type: "Action", S: "URI", URI: PDFString.of(url) } });
  page.node.addAnnot(document.context.register(annotation));
}

async function embedImadaLogo(document: PDFDocument) {
  try { return await document.embedPng(await readFile(path.join(process.cwd(), "public", IMADA_LOGOS.light.path))); } catch { return null; }
}

function splitLines(text: string, font: PDFFont, size: number, width: number) {
  const supported = new Set(font.getCharacterSet());
  const printable = [...text.normalize("NFC")].map((char) =>
    /[\n\r\t]/.test(char) || supported.has(char.codePointAt(0)!) ? char : "�"
  ).join("").replaceAll("�", "?");
  text = printable;
  const lines: string[] = [];
  for (const paragraph of text.replace(/\r/g, "").split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= width) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      line = "";
      for (const character of word) {
        if (line && font.widthOfTextAtSize(line + character, size) > width) {
          lines.push(line);
          line = "";
        }
        line += character;
      }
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

function canEmbedPng(bytes: Uint8Array) {
  if (bytes.byteLength < 24) return false;
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = header.getUint32(16);
  const height = header.getUint32(20);
  return width > 0 && height > 0 && width * height <= 12_000_000;
}

export async function buildWorkLogPdf(workLog: WorkLogPresentation | WorkLogDocumentView, attachments: PdfAttachment[] = []): Promise<Uint8Array> {
  const temporal = workLogTemporalDisplay(workLog);
  if (workLog.status !== "COMPLETED") throw new Error("PDF_REQUIRES_COMPLETED_WORK_LOG");
  const document = await PDFDocument.create();
  document.setTitle("Informe de trabajo · IMADA");
  document.setSubject("Registro de tarea IMADA · plantilla 3");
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
    const titleX = logo ? PAGE.margin + 124 : PAGE.margin;
    if (logo) {
      const size = logo.scaleToFit(110, 70);
      page.drawImage(logo, { x: PAGE.margin, y: y - (70 + size.height) / 2, ...size });
    }
    page.drawText(continuation ? "Informe de trabajo · continuación" : "Informe de trabajo", { x: titleX, y: y - 18, size: 20, font: bold, color: COLORS.ink });
    page.drawText(`${temporal.date}  ·  Completado`, { x: titleX, y: y - 37, size: 9.5, font: regular, color: COLORS.brand });
    page.drawText(`Documento ${workLog.id.slice(0, 18)}`, { x: titleX, y: y - 53, size: 8, font: regular, color: COLORS.muted });
    page.drawLine({ start: { x: PAGE.margin, y: y - 75 }, end: { x: PAGE.width - PAGE.margin, y: y - 75 }, thickness: 1.5, color: COLORS.accent });
    y -= 98;
    page.drawText("IMADA  ·  Informe de trabajo", { x: PAGE.margin, y: PAGE.footer, size: 8, font: regular, color: COLORS.muted });
    page.drawText(`Página ${pageNumber}`, { x: PAGE.width - PAGE.margin - 38, y: PAGE.footer, size: 8, font: regular, color: COLORS.muted });
  };
  const ensure = (height: number) => { if (y - height < PAGE.bottom) newPage(true); };
  const drawSection = (title: string) => { ensure(54); page.drawText(title, { x: PAGE.margin, y, size: 11, font: bold, color: COLORS.brand }); y -= 19; };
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
  const drawPair = (first: [string, string | null | undefined], second: [string, string | null | undefined]) => {
    const columnWidth = (PAGE.width - PAGE.margin * 2 - 20) / 2;
    const items = [first, second];
    const lines = items.map(([, value]) => splitLines(value || "—", regular, 9.5, columnWidth - 4));
    const height = Math.max(...lines.map((item) => item.length)) * 13 + 23;
    ensure(height);
    items.forEach(([label], index) => {
      const x = PAGE.margin + index * (columnWidth + 20);
      page.drawText(label, { x, y, size: 8, font: bold, color: COLORS.muted });
      lines[index].forEach((line, lineIndex) => page.drawText(line, { x, y: y - 15 - lineIndex * 13, size: 9.5, font: regular, color: COLORS.ink }));
    });
    y -= height;
  };

  newPage();
  const presentation = isPresentation(workLog);
  const activities = presentation ? workLog.recordedActivities?.map(toDocumentActivity) : workLog.activities;
  const technicianName = workLog.technician.name ?? workLog.technician.email ?? "";
  const customer = normalizeCustomerDisplayName(presentation ? workLog.customer?.name : workLog.customer);
  const location = presentation ? workLog.customerLocation?.name ?? workLog.location : workLog.location;
  const reference = presentation ? workLog.machineReference : workLog.reference;
  drawSection("RESUMEN DE LA JORNADA");
  drawPair(["Técnico", technicianName], activities?.length && !customer
    ? ["Actividades registradas", String(activities.length)] : ["Cliente", customer]);
  drawPair(["Inicio", temporal.start], ["Finalización", temporal.end]);
  drawPair(["Zona horaria", temporal.timezone], ["Completado", temporal.completed]);
  drawPair(["Duración", temporal.duration], ["Territorio", [presentation ? workLog.country.name : workLog.country, presentation ? workLog.team?.name : workLog.team].filter(Boolean).join(" · ")]);
  y -= 3;
  const primaryTitle = presentation ? workLog.activity?.title : workLog.primaryActivityTitle;
  if (!activities?.length || primaryTitle || location || reference || workLog.description) {
    drawSection("TRABAJO REALIZADO");
    drawDetail("Actividad vinculada", primaryTitle);
    drawDetail("Ubicación", location);
    drawDetail("Modelo / serie", reference);
    if (workLog.description || !activities?.length) {
      ensure(32);
      page.drawText("Descripción", { x: PAGE.margin, y, size: 9, font: bold, color: COLORS.muted });
      y -= 16;
      drawParagraph(workLog.description ?? "Sin descripción.");
    }
  }
  async function drawEvidence(items: PdfAttachment[]) {
    if (!items.length) return;
    y -= 8;
    const gap = 12;
    const width = (PAGE.width - PAGE.margin * 2 - gap) / 2;
    for (let index = 0; index < items.length; index += 2) {
      const row = await Promise.all(items.slice(index, index + 2).map(async (attachment) => {
        try {
          const bytes = attachment.bytes;
          let image = null;
          if (bytes && attachment.mimeType === "image/jpeg") image = await document.embedJpg(bytes);
          if (bytes && attachment.mimeType === "image/png" && canEmbedPng(bytes)) image = await document.embedPng(bytes);
          return { attachment, image };
        } catch {
          return { attachment, image: null };
        }
      }));
      const previewHeight = row.some(({ image }) => image) ? 168 : 30;
      const captions = row.map(({ attachment }) => splitLines(attachment.originalName, bold, 9, width - 20));
      const height = previewHeight + Math.max(...captions.map((lines) => lines.length)) * 12 + 35;
      if (index === 0) {
        ensure(height + gap + 19);
        drawSection("GALERÍA DE EVIDENCIAS");
      } else if (y - height - gap < PAGE.bottom) {
        newPage(true);
        drawSection("EVIDENCIAS · CONTINUACIÓN");
      }
      row.forEach(({ attachment, image }, column) => {
        const x = PAGE.margin + column * (width + gap);
        const itemPreviewHeight = image ? previewHeight : 30;
        const itemHeight = itemPreviewHeight + captions[column].length * 12 + 35;
        page.drawRectangle({ x, y: y - itemHeight, width, height: itemHeight, color: COLORS.surface });
        const isVideo = attachment.mimeType.startsWith("video/");
        if (image) {
          const scale = Math.min((width - 20) / image.width, (previewHeight - 12) / image.height, 1);
          page.drawImage(image, { x: x + (width - image.width * scale) / 2, y: y - (previewHeight + image.height * scale) / 2, width: image.width * scale, height: image.height * scale });
        } else {
          const label = isVideo ? "VÍDEO" : attachment.previewIssue
            ? previewLabels[attachment.previewIssue]
            : attachment.mimeType.startsWith("image/") ? "VISTA PREVIA NO DISPONIBLE" : "ARCHIVO";
          page.drawText(label, { x: x + 10, y: y - 19, size: 7.5, font: bold, color: COLORS.brand });
          if (isVideo) page.drawSvgPath("M 0 0 L 0 10 L 7 5 Z", { x: x + width - 19, y: y - 11, color: COLORS.brand });
        }
        const caption = y - itemPreviewHeight - 10;
        captions[column].forEach((line, lineIndex) => page.drawText(line, { x: x + 10, y: caption - lineIndex * 12, size: 9, font: bold, color: COLORS.ink }));
        const action = [attachment.url ? "Abrir en IMADA" : "Sin enlace", formatFileSize(attachment.sizeBytes)].filter(Boolean).join(" · ");
        const actionY = y - itemHeight + 12;
        page.drawText(action, { x: x + 10, y: actionY, size: 8, font: regular, color: COLORS.brand });
        if (attachment.url) addUriLink(document, page, attachment.url, x + 10, actionY, regular.widthOfTextAtSize(action, 8));
      });
      y -= height + gap;
    }
  }
  const activityFileIds = new Set(activities?.flatMap((activity) => activity.attachments.map(({ id }) => id)));
  await drawEvidence(attachments.filter(({ id }) => !id || !activityFileIds.has(id)));
  const evidenceById = new Map(attachments.flatMap((attachment) => attachment.id ? [[attachment.id, attachment] as const] : []));
  if (activities?.length) {
    y -= 10;
    drawSection("ACTIVIDADES DE LA JORNADA");
    for (const [index, activity] of activities.entries()) {
      ensure(76);
      drawParagraph(`${index + 1}. ${activity.title}`);
      drawPair(["Cliente", activity.customer], ["Referencia", activity.reference]);
      drawPair(["Estado", activity.status], ["Prioridad", activity.priority]);
      if (activity.description) drawParagraph(activity.description);
      await drawEvidence(activity.attachments.flatMap(({ id }) => {
        const evidence = evidenceById.get(id);
        return evidence ? [evidence] : [];
      }));
      y -= 10;
    }
  }
  return document.save();
}
