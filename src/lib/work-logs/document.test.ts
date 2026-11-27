// @vitest-environment node

import { PDFDict, PDFDocument, PDFName } from "pdf-lib";
import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";

import { fromWorkLogPresentation, renderWorkLogDocument } from "./document";
import { toWorkLogDocumentView, toWorkLogPresentation, type WorkLogDocumentView } from "./shared-view-model";

const snapshot = {
  id: "log-1", source: "CALENDAR", status: "COMPLETED", workDate: "2026-11-27", timezone: "America/Panama",
  technician: { id: "user-1", name: "Ana Pérez", email: "ana@example.invalid" },
  startedAt: "2026-11-27T12:00:00.000Z", endedAt: "2026-11-27T13:00:00.000Z", durationMinutes: 60,
  completedAt: "2026-11-27T13:00:00.000Z", country: "Panamá", team: "Soporte", customer: "IMADA",
  location: "Taller", reference: "SERIE-123", description: "Trabajo sintético", attachments: [],
} as WorkLogDocumentView;

describe("private document evidence", () => {
  if (process.env.IMADA_QA_HEIC_FIXTURE) {
    it("renders a valid HEVC file or preserves its original link when the decoder is unavailable", async () => {
      const original = await readFile(process.env.IMADA_QA_HEIC_FIXTURE!);
      const metadata = await sharp(original).metadata();
      expect(metadata).toMatchObject({ format: "heif", compression: "hevc" });
      const bytes = await renderWorkLogDocument({ ...snapshot, attachments: [
        { id: "heic", originalName: "original.heic", mimeType: "image/heic", sizeBytes: original.length },
      ] }, "https://imada.example.invalid", {
        loadKeys: async () => new Map([["heic", "private/heic"]]), readBytes: async () => original,
      });
      const pdf = await PDFDocument.load(bytes);
      expect(pdf.getPages()[0].node.Annots()?.size()).toBe(1);
      if (process.env.IMADA_PDF_QA_PATH) {
        await writeFile(process.env.IMADA_PDF_QA_PATH.replace(/\.pdf$/, "-heic.pdf"), bytes);
      }
    });
  }

  it("projects the download to the same document shape used for mail", () => {
    const fromDownload = fromWorkLogPresentation(toWorkLogPresentation(snapshot));
    expect(fromDownload).toEqual(snapshot);
    expect(toWorkLogDocumentView({ ...snapshot, workDate: "2026-11-27T00:00:00.000Z" })).toEqual(fromDownload);
    expect(fromDownload).not.toHaveProperty("historyId");
  });

  it("embeds an original JPEG larger than the old 3 MiB ceiling after safe conversion", async () => {
    const noise = Buffer.alloc(3000 * 2200 * 3);
    for (let index = 0; index < noise.length; index++) noise[index] = (index * 73 + Math.floor(index / 101)) % 256;
    const original = await sharp(noise, { raw: { width: 3000, height: 2200, channels: 3 } }).jpeg({ quality: 98 }).toBuffer();
    expect(original.byteLength).toBeGreaterThan(6 * 1024 * 1024);
    const readBytes = vi.fn(async () => original);
    const started = performance.now();
    const rssBefore = process.memoryUsage.rss();
    const bytes = await renderWorkLogDocument({ ...snapshot, attachments: [
      { id: "photo-1", originalName: "Fotografía horizontal.jpg", mimeType: "image/jpeg", sizeBytes: original.byteLength },
      { id: "photo-2", originalName: "Fotografía vertical.jpg", mimeType: "image/jpeg", sizeBytes: original.byteLength },
    ] }, "https://imada.example.invalid", {
      loadKeys: async () => new Map([["photo-1", "private/photo-1"], ["photo-2", "private/photo-2"]]), readBytes,
    });
    const pdf = await PDFDocument.load(bytes);
    const resources = pdf.getPages()[0].node.Resources()?.lookup(PDFName.of("XObject"), PDFDict);
    expect(resources?.keys()).toHaveLength(3); // IMADA logo and both previews.
    expect(readBytes).toHaveBeenCalledTimes(2);
    if (process.env.IMADA_PDF_QA_PATH) {
      const metrics = {
        originalsBytes: original.byteLength * 2,
        pdfBytes: bytes.byteLength,
        renderMs: Math.round(performance.now() - started),
        rssBeforeBytes: rssBefore,
        rssAfterBytes: process.memoryUsage.rss(),
        processPeakRssKiB: process.resourceUsage().maxRSS,
      };
      await writeFile(process.env.IMADA_PDF_QA_PATH, bytes);
      await writeFile(process.env.IMADA_PDF_QA_PATH.replace(/\.pdf$/, "-metrics.json"), JSON.stringify(metrics, null, 2));
    }
  });

  it("keeps authorized links for missing objects and temporary storage failures", async () => {
    const bytes = await renderWorkLogDocument({ ...snapshot, attachments: [
      { id: "missing-1", originalName: "objeto-faltante.jpg", mimeType: "image/jpeg", sizeBytes: 800 },
      { id: "unavailable-1", originalName: "almacenamiento-no-disponible.jpg", mimeType: "image/jpeg", sizeBytes: 800 },
    ] }, "https://imada.example.invalid", {
      loadKeys: async () => new Map([["missing-1", "private/missing-1"], ["unavailable-1", "private/unavailable-1"]]),
      readBytes: async (key) => {
        if (key === "private/missing-1") throw Object.assign(new Error("Object not found"), { name: "NoSuchKey" });
        throw new Error("R2_OBJECT_UNAVAILABLE");
      },
    });
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPages()[0].node.Resources()?.lookup(PDFName.of("XObject"), PDFDict).keys()).toHaveLength(1);
    expect(pdf.getPages()[0].node.Annots()?.size()).toBe(2);
    if (process.env.IMADA_PDF_QA_PATH) await writeFile(process.env.IMADA_PDF_QA_PATH.replace(/\.pdf$/, "-incidencias.pdf"), bytes);
  });

  it.each([["image/png", "png"], ["image/webp", "webp"]] as const)("converts %s evidence to a PDF preview", async (mimeType, format) => {
    const source = sharp({ create: { width: 500, height: 800, channels: 3, background: "#7CBB3B" } });
    const original = await (format === "png" ? source.png() : source.webp()).toBuffer();
    const bytes = await renderWorkLogDocument({ ...snapshot, attachments: [{ id: "photo", originalName: `vertical.${format}`, mimeType, sizeBytes: original.byteLength }] }, "https://imada.example.invalid", {
      loadKeys: async () => new Map([["photo", "private/photo"]]), readBytes: async () => original,
    });
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPages()[0].node.Resources()?.lookup(PDFName.of("XObject"), PDFDict).keys()).toHaveLength(2);
    if (process.env.IMADA_PDF_QA_PATH && format === "png") {
      await writeFile(process.env.IMADA_PDF_QA_PATH.replace(/\.pdf$/, "-png.pdf"), bytes);
    }
  });
});
