import "server-only";
import sharp from "sharp";

import type { WorkLogPresentation, WorkLogSource } from "@/features/work-logs/work-log-types";
import { createPrismaControlHorarioExecutor, listControlHorarioWorkLogAttachments } from "@/lib/control-horario/work-log-writer";
import { getPrisma } from "@/lib/prisma";
import { getR2ObjectBytes } from "@/lib/storage/r2";
import { toDocumentActivity } from "./journey-activities";
import { buildWorkLogPdf } from "./pdf";
import { toWorkLogDocumentView, type WorkLogDocumentAttachment, type WorkLogDocumentView } from "./shared-view-model";

const maximumOriginalBytes = 20 * 1024 * 1024;
const totalOriginalBudget = 50 * 1024 * 1024;
const maximumPixels = 40_000_000;
const photoTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/heic"]);

export type PreviewIssue = "MISSING" | "TOO_LARGE" | "UNAVAILABLE" | "UNSUPPORTED" | "INVALID_IMAGE";

async function makePdfPreview(original: Uint8Array, mimeType: string, deadline: number) {
  const image = sharp(original, { limitInputPixels: maximumPixels, failOn: "error", pages: 1 });
  const metadata = await image.metadata();
  const expected = { "image/jpeg": "jpeg", "image/png": "png", "image/webp": "webp", "image/heic": "heif" }[mimeType];
  if (!expected || metadata.format !== expected) throw new Error("UNSUPPORTED_IMAGE_FORMAT");
  if (!metadata.width || !metadata.height || metadata.width * metadata.height > maximumPixels) throw new Error("INVALID_IMAGE_DIMENSIONS");
  const secondsLeft = Math.floor((deadline - Date.now()) / 1000);
  if (secondsLeft < 1) throw new Error("PREVIEW_TIMEOUT");
  return image
    .timeout({ seconds: Math.min(3, secondsLeft) })
    .rotate()
    .flatten({ background: "#ffffff" })
    .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 80, progressive: true })
    .toBuffer();
}

function storageIssue(error: unknown): PreviewIssue {
  if (error instanceof Error) {
    if (error.message === "R2_OBJECT_TOO_LARGE") return "TOO_LARGE";
    if (error.name === "NoSuchKey" || error.name === "NotFound") return "MISSING";
  }
  return "UNAVAILABLE";
}

type EvidenceReference = Pick<WorkLogDocumentView, "id" | "source">;

async function loadEvidenceKeys({ id, source }: EvidenceReference) {
  const prisma = getPrisma();
  if (source === "CONTROL_HORARIO") {
    return prisma.$transaction(async (transaction) => {
      const attachments = await listControlHorarioWorkLogAttachments(
        createPrismaControlHorarioExecutor(transaction),
        { workLogId: BigInt(id) },
      );
      return new Map(attachments.map((item) => [String(item.id), item.objectKey]));
    });
  }

  const attachments = await prisma.workLogAttachment.findMany({
    where: { workLogId: id }, select: { id: true, objectKey: true },
  });
  return new Map(attachments.map((item) => [item.id, item.objectKey]));
}

export function fromWorkLogPresentation(log: WorkLogPresentation): WorkLogDocumentView {
  return toWorkLogDocumentView({
    source: log.source,
    id: log.id,
    technician: log.technician,
    country: log.country.name,
    team: log.team?.name ?? null,
    customer: log.customer?.name ?? null,
    location: log.customerLocation?.name ?? log.location,
    reference: log.machineReference,
    workDate: log.workDate,
    timezone: log.timezone,
    startedAt: log.startedAt,
    endedAt: log.endedAt,
    completedAt: log.completedAt,
    durationMinutes: log.durationMinutes,
    status: log.status,
    description: log.description,
    primaryActivityTitle: log.activity?.title,
    activities: log.recordedActivities?.map(toDocumentActivity),
    attachments: log.attachments.map(({ id, originalName, mimeType, sizeBytes }) => ({ id, originalName, mimeType, sizeBytes })),
  });
}

export async function renderWorkLogDocument(
  snapshot: WorkLogDocumentView,
  appOrigin: string,
  {
    loadKeys = loadEvidenceKeys,
    readBytes = getR2ObjectBytes,
  }: {
    loadKeys?: (ref: { id: string; source: WorkLogSource }) => Promise<Map<string, string | null>>;
    readBytes?: (objectKey: string, maximumBytes: number, signal: AbortSignal) => Promise<Uint8Array>;
  } = {},
) {
  if (snapshot.status !== "COMPLETED") throw new Error("PDF_REQUIRES_COMPLETED_WORK_LOG");
  const origin = new URL(appOrigin);
  if (origin.protocol !== "https:" && origin.protocol !== "http:") throw new Error("INVALID_DOCUMENT_ORIGIN");

  const isPhoto = (item: WorkLogDocumentAttachment) => photoTypes.has(item.mimeType);
  let keys = new Map<string, string | null>();
  let keysUnavailable = false;
  const allAttachments = [...snapshot.attachments, ...(snapshot.activities ?? []).flatMap((activity) => activity.attachments)];
  if (allAttachments.some(isPhoto)) {
    try { keys = await loadKeys(snapshot); } catch { keysUnavailable = true; }
  }
  const deadline = Date.now() + 12_000;
  const signal = AbortSignal.timeout(12_000);
  let remaining = totalOriginalBudget;
  const evidence = [];
  for (const attachment of allAttachments) {
    const objectKey = keys.get(attachment.id);
    const limit = Math.min(maximumOriginalBytes, remaining);
    let bytes: Uint8Array | undefined;
    let previewIssue: PreviewIssue | undefined;
    if (isPhoto(attachment) && keysUnavailable) previewIssue = "UNAVAILABLE";
    else if (isPhoto(attachment) && !objectKey) previewIssue = "MISSING";
    else if (isPhoto(attachment) && ((attachment.sizeBytes ?? 0) > limit || limit <= 0)) previewIssue = "TOO_LARGE";
    else if (isPhoto(attachment) && Date.now() >= deadline) previewIssue = "UNAVAILABLE";
    if (objectKey && isPhoto(attachment) && !previewIssue) {
      let original: Uint8Array | undefined;
      try {
        original = await readBytes(objectKey, limit, signal);
        if (original.byteLength > limit) throw new Error("R2_OBJECT_TOO_LARGE");
        remaining -= original.byteLength;
      } catch (error) {
        previewIssue = storageIssue(error);
      }
      if (original && !previewIssue) {
        try {
          bytes = await makePdfPreview(original, attachment.mimeType, deadline);
        } catch (error) {
          const reason = error instanceof Error ? error.message : "";
          previewIssue = reason === "UNSUPPORTED_IMAGE_FORMAT" ||
            (attachment.mimeType === "image/heic" && /compression format has not been built|unsupported codec|no decoding plugin/i.test(reason)) ? "UNSUPPORTED"
            : /timeout/i.test(reason) ? "UNAVAILABLE" : "INVALID_IMAGE";
        }
      }
    }
    const path = `/api/work-logs/${encodeURIComponent(snapshot.id)}/attachments/${encodeURIComponent(attachment.id)}`;
    const url = new URL(path, origin);
    url.searchParams.set("source", snapshot.source);
    evidence.push({ ...attachment, bytes, mimeType: bytes ? "image/jpeg" : attachment.mimeType, previewIssue, url: url.href });
  }

  return buildWorkLogPdf(snapshot, evidence);
}
