import { PDFDocument, PDFString, StandardFonts, rgb } from "pdf-lib";
import { readFile } from "node:fs/promises";
import path from "node:path";

import type { WorkLogPresentation } from "@/features/work-logs/work-log-types";
import { formatWorkLogDateTime } from "@/lib/work-logs/time";
import type { WorkLogDocumentView } from "@/lib/work-logs/shared-view-model";

type PdfAttachment = { originalName: string; mimeType: string; bytes?: Uint8Array; url?: string };

function isPresentation(workLog: WorkLogPresentation | WorkLogDocumentView): workLog is WorkLogPresentation {
  return "historyId" in workLog;
}

function drawWrapped(page: ReturnType<PDFDocument["addPage"]>, text: string, x: number, y: number, width: number, font: Awaited<ReturnType<PDFDocument["embedFont"]>>) {
  const words = text.split(/\s+/);
  let line = "";
  let currentY = y;
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, 10) > width && line) {
      page.drawText(line, { x, y: currentY, size: 10, font, color: rgb(0.15, 0.18, 0.25) });
      currentY -= 14;
      line = word;
    } else line = candidate;
  }
  if (line) page.drawText(line, { x, y: currentY, size: 10, font, color: rgb(0.15, 0.18, 0.25) });
  return currentY - 18;
}

function addUriLink({
  document,
  page,
  url,
  x,
  y,
  width,
}: {
  document: PDFDocument;
  page: ReturnType<PDFDocument["addPage"]>;
  url: string;
  x: number;
  y: number;
  width: number;
}) {
  const annotation = document.context.obj({
    Type: "Annot",
    Subtype: "Link",
    Rect: [x, y - 3, x + width, y + 12],
    Border: [0, 0, 0],
    A: { Type: "Action", S: "URI", URI: PDFString.of(url) },
  });
  page.node.addAnnot(document.context.register(annotation));
}

async function embedImadaLogo(document: PDFDocument) {
  try {
    // `public/` is shipped with the Next.js runtime. Reading this local asset
    // avoids a network dependency while preserving the same IMADA logo used
    // in the email templates.
    return await document.embedJpg(await readFile(path.join(process.cwd(), "public", "imada-logo.jpg")));
  } catch {
    // PDF generation remains available if an infrastructure packaging mistake
    // omits the logo; the textual IMADA heading still identifies the document.
    return null;
  }
}

export async function buildWorkLogPdf(workLog: WorkLogPresentation | WorkLogDocumentView, attachments: PdfAttachment[] = []): Promise<Uint8Array> {
  if (workLog.status !== "COMPLETED") throw new Error("PDF_REQUIRES_COMPLETED_WORK_LOG");
  const document = await PDFDocument.create();
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const page = document.addPage([612, 792]);
  const { height } = page.getSize();
  const logo = await embedImadaLogo(document);
  let y = height - 52;
  if (logo) {
    const scale = Math.min(74 / logo.width, 34 / logo.height);
    page.drawImage(logo, { x: 42, y: y - 20, width: logo.width * scale, height: logo.height * scale });
  }
  page.drawText("IMADA · Registro de tarea", { x: logo ? 126 : 42, y, size: 18, font: bold, color: rgb(0.1, 0.16, 0.28) });
  y -= 34;
  const presentation = isPresentation(workLog);
  const customerName = presentation ? workLog.customer?.name : workLog.customer;
  const technicianName = "technician" in workLog && "name" in workLog.technician
    ? workLog.technician.name ?? workLog.technician.email ?? ""
    : "";
  const customerLocationName = presentation
    ? workLog.customerLocation?.name ?? workLog.location ?? ""
    : workLog.location ?? "";
  page.drawText(customerName ?? "Trabajo sin cliente", { x: 42, y, size: 15, font: bold });
  y -= 28;
  const details = [
    ["Técnico", technicianName],
    ["Estado", "Completada"],
    ["Fecha", workLog.workDate],
    ["Inicio", formatWorkLogDateTime(workLog.startedAt, workLog.timezone)],
    ["Fin", workLog.endedAt ? formatWorkLogDateTime(workLog.endedAt, workLog.timezone) : ""],
    ["Duración", workLog.durationMinutes === null ? "" : `${workLog.durationMinutes} min`],
    ["Ubicación", customerLocationName],
    ["Modelo o serie", presentation ? workLog.machineReference ?? "" : workLog.reference ?? ""],
    ["Zona horaria", workLog.timezone],
  ];
  for (const [label, value] of details) {
    page.drawText(`${label}:`, { x: 42, y, size: 10, font: bold, color: rgb(0.35, 0.4, 0.5) });
    page.drawText(value, { x: 150, y, size: 10, font: regular });
    y -= 17;
  }
  y -= 8;
  page.drawText("Descripción", { x: 42, y, size: 12, font: bold });
  y -= 18;
  y = drawWrapped(page, workLog.description ?? "Sin descripción", workLog.description ? 42 : 42, y, 528, regular);
  if (attachments.length) {
    page.drawText("Adjuntos", { x: 42, y, size: 12, font: bold });
    y -= 18;
    for (const attachment of attachments) {
      if (attachment.bytes && attachment.mimeType === "image/jpeg") {
        const image = await document.embedJpg(attachment.bytes);
        const scale = Math.min(220 / image.width, 130 / image.height, 1);
        page.drawImage(image, { x: 42, y: y - image.height * scale, width: image.width * scale, height: image.height * scale });
        y -= image.height * scale + 16;
      } else if (attachment.bytes && attachment.mimeType === "image/png") {
        const image = await document.embedPng(attachment.bytes);
        const scale = Math.min(220 / image.width, 130 / image.height, 1);
        page.drawImage(image, { x: 42, y: y - image.height * scale, width: image.width * scale, height: image.height * scale });
        y -= image.height * scale + 16;
      } else if (attachment.url) {
        const label = attachment.mimeType.startsWith("video/")
          ? `Abrir vídeo: ${attachment.originalName}`
          : `Abrir archivo: ${attachment.originalName}`;
        page.drawText(label, { x: 42, y, size: 10, font: regular, color: rgb(0.2, 0.45, 0.2) });
        addUriLink({
          document,
          page,
          url: attachment.url,
          x: 42,
          y,
          width: regular.widthOfTextAtSize(label, 10),
        });
        y -= 18;
      } else {
        y = drawWrapped(page, `${attachment.originalName} · no disponible`, 42, y, 528, regular);
      }
      if (y < 60) break;
    }
  }
  return document.save();
}
