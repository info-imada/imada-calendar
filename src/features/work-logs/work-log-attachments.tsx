"use client";

import { CameraIcon, ExternalLinkIcon, FileImageIcon, FileTextIcon, FileVideoIcon, PaperclipIcon, VideoIcon } from "lucide-react";
import { useMemo, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { toast } from "sonner";

import { ResponsiveSheet } from "@/components/product/forms";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { WorkLogAttachmentPresentation } from "@/features/work-logs/work-log-types";
import type { WorkLogSource } from "@/features/work-logs/work-log-types";
import {
  WORK_LOG_ATTACHMENT_MAX_BYTES,
  WORK_LOG_ATTACHMENT_MAX_COUNT,
  workLogAttachmentMimeTypes,
} from "@/lib/validations/work-log-attachments";

const imageMimeTypes = workLogAttachmentMimeTypes.filter((mimeType) => mimeType.startsWith("image/"));
const videoMimeTypes = workLogAttachmentMimeTypes.filter((mimeType) => mimeType.startsWith("video/"));

export function WorkLogAttachments({ workLogId, source = "CALENDAR", attachments, onChange }: {
  workLogId: string | null;
  source?: WorkLogSource;
  attachments: WorkLogAttachmentPresentation[];
  onChange: (ids: string[]) => void;
}) {
  const [pending, setPending] = useState(false);
  const [uploadStatus, setUploadStatus] = useState("");
  const [captureOpen, setCaptureOpen] = useState(false);
  const [optimisticByWorkLog, setOptimisticByWorkLog] = useState<Record<string, WorkLogAttachmentPresentation[]>>({});
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const optimisticKey = `${source}:${workLogId ?? "new"}`;
  const disabled = pending || !workLogId;
  const local = useMemo(() => {
    const attachmentIds = new Set(attachments.map((attachment) => attachment.id));
    return [
      ...attachments,
      ...(optimisticByWorkLog[optimisticKey] ?? []).filter((attachment) => !attachmentIds.has(attachment.id)),
    ];
  }, [attachments, optimisticByWorkLog, optimisticKey]);

  async function upload(files: File[]) {
    if (!workLogId || !files.length) return;
    if (local.length + files.length > WORK_LOG_ATTACHMENT_MAX_COUNT) {
      toast.error("Puedes adjuntar máximo 5 archivos.");
      return;
    }

    setPending(true);
    setUploadStatus(`Subiendo 1 de ${files.length}…`);
    try {
      const created: WorkLogAttachmentPresentation[] = [];
      for (const [index, file] of files.entries()) {
        setUploadStatus(`Subiendo ${index + 1} de ${files.length}…`);
        if (file.size > WORK_LOG_ATTACHMENT_MAX_BYTES || !workLogAttachmentMimeTypes.includes(file.type as (typeof workLogAttachmentMimeTypes)[number])) {
          toast.error(`Archivo no permitido: ${file.name}`);
          continue;
        }
        const response = await fetch("/api/work-logs/attachments/presign", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ source, workLogId, name: file.name, type: file.type, size: file.size }),
        });
        const data = (await response.json()) as { attachmentId?: string; uploadUrl?: string; requiresConfirmation?: boolean };
        if (!response.ok || !data.attachmentId || !data.uploadUrl) {
          toast.error("No fue posible preparar el archivo.");
          continue;
        }
        const uploadResponse = await fetch(data.uploadUrl, {
          method: "PUT",
          headers: { "Content-Type": file.type },
          body: file,
        });
        if (!uploadResponse.ok) {
          toast.error(`No fue posible subir ${file.name}.`);
          continue;
        }
        if (data.requiresConfirmation) {
          const confirmation = await fetch("/api/work-logs/attachments/presign", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "confirm", source, workLogId, attachmentId: data.attachmentId }),
          });
          if (!confirmation.ok) {
            toast.error(`No fue posible confirmar ${file.name}.`);
            continue;
          }
        }
        created.push({ id: data.attachmentId, uploadUuid: "", originalName: file.name, mimeType: file.type, sizeBytes: file.size, referenceUrl: null });
      }
      const next = [...local, ...created];
      setOptimisticByWorkLog((current) => ({
        ...current,
        [optimisticKey]: next.filter((attachment) => !attachments.some((item) => item.id === attachment.id)),
      }));
      onChange(next.map((item) => item.id));
      setUploadStatus(created.length ? `${created.length} archivo${created.length === 1 ? "" : "s"} añadido${created.length === 1 ? "" : "s"}.` : "No se añadió ningún archivo.");
    } catch {
      toast.error("No fue posible subir los adjuntos.");
      setUploadStatus("No fue posible subir los adjuntos.");
    } finally {
      setPending(false);
    }
  }

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    void upload([...((event.target.files ?? []) as FileList)]);
    event.target.value = "";
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (!disabled) void upload([...event.dataTransfer.files]);
  }

  function openFilePicker() {
    if (!disabled) inputRef.current?.click();
  }

  function openCapture(kind: "photo" | "video") {
    if (disabled) return;
    setCaptureOpen(false);
    window.requestAnimationFrame(() => (kind === "photo" ? photoInputRef : videoInputRef).current?.click());
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <Label htmlFor={`work-log-files-${workLogId ?? "new"}`}>Adjuntos <span className="font-normal text-muted-foreground">(opcional)</span></Label>
          <p className="mt-1 text-xs text-muted-foreground">Hasta 5 fotos, vídeos o PDF; máximo 100 MB cada uno.</p>
        </div>
        {local.length ? <span className="text-xs text-muted-foreground">{local.length}/5 adjuntos</span> : null}
      </div>

      <div
        aria-disabled={disabled}
        aria-label="Zona para adjuntar evidencia"
        className={`hidden min-h-16 flex-col items-center justify-center rounded-lg border border-dashed px-3 py-3 text-center text-xs transition-colors sm:flex ${dragging ? "border-primary bg-primary/10" : "border-border bg-muted/20 hover:bg-muted/40"} ${disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}
        onClick={openFilePicker}
        onDragEnter={(event) => { event.preventDefault(); if (!disabled) setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDragOver={(event) => event.preventDefault()}
        onDrop={handleDrop}
        onKeyDown={(event) => { if (!disabled && (event.key === "Enter" || event.key === " ")) openFilePicker(); }}
        role="button"
        tabIndex={disabled ? -1 : 0}
      >
        <span className="font-medium text-primary">Arrastra la evidencia aquí</span>
        <span className="mt-1 text-xs text-muted-foreground">o usa uno de los botones para añadirla</span>
      </div>

      <input accept={workLogAttachmentMimeTypes.join(",")} className="sr-only" disabled={disabled} id={`work-log-files-${workLogId ?? "new"}`} multiple onChange={handleChange} ref={inputRef} type="file" />
      <input accept={imageMimeTypes.join(",")} capture="environment" className="sr-only" data-capture="photo" disabled={disabled} onChange={handleChange} ref={photoInputRef} type="file" />
      <input accept={videoMimeTypes.join(",")} capture="environment" className="sr-only" data-capture="video" disabled={disabled} onChange={handleChange} ref={videoInputRef} type="file" />

      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <Button className="min-h-11" disabled={disabled} onClick={() => setCaptureOpen(true)} type="button" variant="outline"><CameraIcon />Cámara</Button>
        <Button className="min-h-11" disabled={disabled} onClick={openFilePicker} type="button" variant="outline"><PaperclipIcon />{pending ? "Subiendo…" : "Archivos"}</Button>
      </div>
      {uploadStatus ? <p aria-live="polite" className="text-xs text-muted-foreground" role="status">{uploadStatus}</p> : null}

      {local.length ? <ul aria-label="Archivos adjuntos" className="grid min-w-0 gap-2 sm:grid-cols-2">{local.map((attachment) => {
        const isVideo = attachment.mimeType.startsWith("video/");
        const isImage = attachment.mimeType.startsWith("image/");
        const attachmentUrl = workLogId
          ? `/api/work-logs/${encodeURIComponent(workLogId)}/attachments/${encodeURIComponent(attachment.id)}?source=${source}`
          : null;
        return <li className="flex min-w-0 items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs" key={attachment.id}>
          {isImage && attachmentUrl ? <>
            {/* Authenticated, source-qualified attachment URLs redirect to a short-lived object URL; Next's optimizer cannot forward that session safely. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img alt={`Vista previa de ${attachment.originalName}`} className="size-11 shrink-0 rounded-md border border-border object-contain" src={attachmentUrl} />
          </> : isVideo ? <FileVideoIcon className="size-4 shrink-0 text-primary" /> : attachment.mimeType === "application/pdf" ? <FileTextIcon className="size-4 shrink-0 text-primary" /> : <FileImageIcon className="size-4 shrink-0 text-primary" />}
          <span className="min-w-0 flex-1"><span className="block truncate">{attachment.originalName}</span><span className="text-muted-foreground">{Math.round(attachment.sizeBytes / 1024)} KB</span></span>
          {attachmentUrl ? <a aria-label={isVideo ? `Abrir vídeo ${attachment.originalName}` : `Abrir archivo ${attachment.originalName}`} className="inline-flex shrink-0 items-center gap-1 font-medium text-primary underline-offset-4 hover:underline" href={attachmentUrl} rel="noreferrer" target="_blank"><ExternalLinkIcon className="size-3.5" />{isVideo ? "Abrir vídeo" : "Abrir"}</a> : null}
        </li>;
      })}</ul> : null}

      <ResponsiveSheet description="Elige cómo quieres capturar la evidencia. Se validará antes de subirla." onOpenChange={setCaptureOpen} open={captureOpen} title="Abrir cámara">
        <div className="grid gap-3 p-4 sm:p-6">
          <Button className="min-h-12 justify-start" onClick={() => openCapture("photo")} type="button" variant="outline"><CameraIcon />Tomar foto</Button>
          <Button className="min-h-12 justify-start" onClick={() => openCapture("video")} type="button" variant="outline"><VideoIcon />Grabar vídeo</Button>
        </div>
      </ResponsiveSheet>
    </div>
  );
}
