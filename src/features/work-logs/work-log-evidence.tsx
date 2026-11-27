"use client";

import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ExternalLinkIcon,
  FileTextIcon,
  FileVideoIcon,
} from "lucide-react";
import { useRef, useState } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type {
  WorkLogAttachmentPresentation,
  WorkLogSource,
} from "./work-log-types";

function EvidenceImage({
  attachment,
  href,
  enlarged = false,
}: {
  attachment: WorkLogAttachmentPresentation;
  href: string;
  enlarged?: boolean;
}) {
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);

  return (
    <div
      aria-busy={state === "loading"}
      className={enlarged
        ? "relative flex min-h-48 min-w-0 flex-1 items-center justify-center overflow-hidden"
        : "relative flex h-32 items-center justify-center overflow-hidden"}
    >
      {state === "loading" ? (
        <p className="absolute inset-0 flex items-center justify-center text-xs text-muted-foreground" role="status">
          Cargando imagen…
        </p>
      ) : null}
      {state === "error" ? (
        <div className="space-y-2 p-3 text-center">
          <p className="text-sm text-muted-foreground" role={enlarged ? "alert" : undefined}>
            {attachment.mimeType === "image/heic"
              ? "Vista previa HEIC no disponible. Abre el archivo original en un dispositivo compatible."
              : "No fue posible cargar la imagen."}
          </p>
          {enlarged ? (
            <Button
              onClick={() => {
                setState("loading");
                setAttempt((value) => value + 1);
              }}
              type="button"
              variant="outline"
            >
              Reintentar
            </Button>
          ) : null}
        </div>
      ) : (
        // Session-authenticated media cannot use Next's image optimizer.
        // object-contain preserves both portrait and landscape evidence.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          alt={enlarged ? attachment.originalName : `Vista previa de ${attachment.originalName}`}
          className={enlarged ? "max-h-[60dvh] w-full object-contain" : "h-32 w-full object-contain"}
          key={attempt}
          loading={enlarged ? "eager" : "lazy"}
          onError={() => setState("error")}
          onLoad={() => setState("ready")}
          src={href}
        />
      )}
    </div>
  );
}

function EvidenceVideo({ attachment, href }: {
  attachment: WorkLogAttachmentPresentation;
  href: string;
}) {
  const [failed, setFailed] = useState(false);

  return (
    <div className="space-y-3">
      <video
        aria-label={attachment.originalName}
        className="max-h-[60dvh] w-full"
        controls
        onError={() => setFailed(true)}
        playsInline
        preload="metadata"
        src={href}
        tabIndex={0}
      />
      {failed ? (
        <p className="p-3 text-sm text-muted-foreground" role="alert">
          No fue posible reproducir el vídeo. Usa Abrir archivo para verlo en tu dispositivo.
        </p>
      ) : null}
    </div>
  );
}

export function WorkLogEvidence({ attachments, workLogId, source }: {
  attachments: WorkLogAttachmentPresentation[];
  workLogId: string;
  source: WorkLogSource;
}) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const selected = selectedIndex === null ? null : attachments[selectedIndex];
  const attachmentUrl = (attachment: WorkLogAttachmentPresentation) =>
    `/api/work-logs/${encodeURIComponent(workLogId)}/attachments/${encodeURIComponent(attachment.id)}?source=${source}`;

  function move(direction: number) {
    setSelectedIndex((index) => index === null
      ? null
      : Math.max(0, Math.min(attachments.length - 1, index + direction)));
  }

  return (
    <>
      <ul aria-label="Archivos adjuntos" className="grid min-w-0 grid-cols-1 gap-2 min-[420px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-2">
        {attachments.map((attachment, index) => {
          const isImage = attachment.mimeType.startsWith("image/");
          const isVideo = attachment.mimeType.startsWith("video/");
          return (
            <li className="min-w-0 overflow-hidden rounded-lg border border-border" key={attachment.id}>
              <button
                aria-label={`Ampliar ${attachment.originalName}`}
                className="block w-full min-w-0 bg-muted/20 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
                onClick={(event) => {
                  triggerRef.current = event.currentTarget;
                  setSelectedIndex(index);
                }}
                type="button"
              >
                {isImage ? (
                  <EvidenceImage attachment={attachment} href={attachmentUrl(attachment)} />
                ) : (
                  <span className="flex h-32 flex-col items-center justify-center gap-2 text-muted-foreground">
                    {isVideo
                      ? <FileVideoIcon aria-hidden="true" className="size-7" />
                      : <FileTextIcon aria-hidden="true" className="size-7" />}
                    <span className="text-xs">{isVideo ? "Reproducir vídeo" : "Ver archivo"}</span>
                  </span>
                )}
                <span className="block truncate border-t border-border px-3 py-2 text-sm font-medium" title={attachment.originalName}>
                  {attachment.originalName}
                </span>
              </button>
              <div className="flex min-w-0 items-center justify-between gap-2 px-3 text-xs text-muted-foreground">
                <span>{Math.max(1, Math.round(attachment.sizeBytes / 1024))} KB</span>
                <a
                  aria-label={isVideo ? `Abrir vídeo: ${attachment.originalName}` : `Abrir archivo ${attachment.originalName}`}
                  className="inline-flex min-h-11 items-center gap-1 text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-primary"
                  href={attachmentUrl(attachment)}
                  rel="noreferrer"
                  target="_blank"
                >
                  <ExternalLinkIcon aria-hidden="true" className="size-3.5" /> Abrir
                </a>
              </div>
            </li>
          );
        })}
      </ul>
      <Dialog onOpenChange={(open) => { if (!open) setSelectedIndex(null); }} open={Boolean(selected)}>
        <DialogContent
          className="flex max-h-[calc(100dvh-2rem)] min-w-0 flex-col sm:max-w-5xl"
          finalFocus={triggerRef}
          onKeyDown={(event) => {
            // Arrow keys inside media belong to the native playback controls.
            if (event.target instanceof HTMLElement && event.target.closest("video")) return;
            if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
              event.preventDefault();
              move(event.key === "ArrowRight" ? 1 : -1);
            }
          }}
          showCloseButton={false}
        >
          {selected ? (
            <>
              <DialogHeader className="min-w-0 border-b border-border pb-3">
                <div className="flex min-w-0 items-start justify-between gap-3">
                  <DialogTitle className="min-w-0 break-words leading-6">{selected.originalName}</DialogTitle>
                  <DialogClose render={<Button className="min-h-11 shrink-0" type="button" variant="outline" />}>
                    Cerrar
                  </DialogClose>
                </div>
                <DialogDescription>
                  Evidencia {(selectedIndex ?? 0) + 1} de {attachments.length}. Usa las flechas para navegar.
                </DialogDescription>
              </DialogHeader>
              <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto bg-muted/20" key={selected.id}>
                {selected.mimeType.startsWith("image/") ? (
                  <EvidenceImage attachment={selected} enlarged href={attachmentUrl(selected)} />
                ) : selected.mimeType.startsWith("video/") ? (
                  <EvidenceVideo attachment={selected} href={attachmentUrl(selected)} />
                ) : (
                  <div className="flex min-h-48 flex-col items-center justify-center gap-3 p-4 text-center">
                    <FileTextIcon aria-hidden="true" className="size-10 text-muted-foreground" />
                    <p className="text-sm text-muted-foreground">Abre el archivo para consultarlo en tu dispositivo.</p>
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                <div className="flex gap-2">
                  <Button aria-label="Evidencia anterior" className="min-h-11 min-w-11" disabled={selectedIndex === 0} onClick={() => move(-1)} size="icon" type="button" variant="outline">
                    <ChevronLeftIcon aria-hidden="true" />
                  </Button>
                  <Button aria-label="Siguiente evidencia" className="min-h-11 min-w-11" disabled={selectedIndex === attachments.length - 1} onClick={() => move(1)} size="icon" type="button" variant="outline">
                    <ChevronRightIcon aria-hidden="true" />
                  </Button>
                </div>
                <a className={buttonVariants({ variant: "outline", className: "min-h-11" })} href={attachmentUrl(selected)} rel="noreferrer" target="_blank">
                  <ExternalLinkIcon aria-hidden="true" /> Abrir archivo
                </a>
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
