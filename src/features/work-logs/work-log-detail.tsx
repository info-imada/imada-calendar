"use client";

import Image from "next/image";
import Link from "next/link";
import { ExternalLinkIcon, FileTextIcon, FileVideoIcon } from "lucide-react";

import { DetailHeader, MetadataRow } from "@/components/product/detail-header";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import type { WorkLogPresentation } from "@/features/work-logs/work-log-types";
import { formatDuration, formatWorkLogStatus, normalizeActivityTitle, normalizeCustomerDisplayName } from "@/lib/presentation/formatters";
import { cn } from "@/lib/utils";
import { formatWorkLogDateTime } from "@/lib/work-logs/time";

export function WorkLogDetail({ workLog }: { workLog: WorkLogPresentation }) {
  return (
    <article className="min-w-0 space-y-4">
      <div data-testid="work-log-detail-header">
        <DetailHeader
          description={`${workLog.machineReference ?? "Sin referencia"} · ${formatDuration(workLog.durationMinutes) ?? "En curso"}`}
          eyebrow="Registro de tarea"
          meta={(
            <>
              <Badge>{formatWorkLogStatus(workLog.status)}</Badge>
              {workLog.attachments.length ? (
                <Badge variant="secondary">
                  {workLog.attachments.length} adjunto{workLog.attachments.length === 1 ? "" : "s"}
                </Badge>
              ) : null}
            </>
          )}
          title={normalizeCustomerDisplayName(workLog.customer?.name) ?? "Trabajo sin cliente"}
        />
      </div>

      {workLog.source === "CONTROL_HORARIO" ? (
        <p className="rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
          Este registro está disponible solo para consulta.
        </p>
      ) : null}

      <div data-testid="work-log-detail-metadata">
        <MetadataRow
          className="text-sm"
          items={[
            { label: "Fecha e inicio", value: formatWorkLogDateTime(workLog.startedAt, workLog.timezone) },
            { label: "Finalización", value: workLog.endedAt ? formatWorkLogDateTime(workLog.endedAt, workLog.timezone) : "En curso" },
            { label: "Técnico", value: workLog.technician.name ?? workLog.technician.email },
            { label: "Ubicación", value: workLog.customerLocation?.name ?? workLog.location ?? "No indicada" },
          ]}
        />
      </div>

      {workLog.status === "COMPLETED" && (
        <a className={buttonVariants({ variant: "outline", size: "sm" })}
          href={`/api/work-logs/${encodeURIComponent(workLog.id)}/pdf?source=${workLog.source}`}>
          <FileTextIcon aria-hidden="true" /> Descargar PDF
        </a>
      )}

      {workLog.activity ? <Link className={cn(buttonVariants({ variant: "outline", size: "sm" }), "min-w-0 max-w-full justify-start")} href={`/calendar?view=agenda&activityId=${workLog.activity.id}`}><span className="min-w-0 truncate">{normalizeActivityTitle(workLog.activity.title)}</span><ExternalLinkIcon aria-label="Abrir actividad" className="size-4 shrink-0" /></Link> : null}
      {workLog.description ? (
        <section className="border-t border-border pt-4"><h3 className="text-sm font-semibold">Trabajo realizado</h3><p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-muted-foreground">{workLog.description}</p></section>
      ) : null}

      {workLog.attachments.length ? (
        <section className="min-w-0 border-t border-border pt-4"><h3 className="mb-2 text-sm font-semibold">Evidencia</h3><div className="grid min-w-0 gap-2 min-[420px]:grid-cols-2">
          {workLog.attachments.map((attachment) => {
            // The source discriminator is explicit. Shared R2 metadata is
            // never exposed through a legacy reference URL when Calendar can
            // mint an authenticated, short-lived download instead.
            const href = `/api/work-logs/${workLog.id}/attachments/${attachment.id}?source=${workLog.source}`;
            return href ? (
              <a className="group min-w-0 overflow-hidden rounded-lg border border-border bg-muted/30 p-2 focus-visible:outline-2 focus-visible:outline-primary" href={href} key={attachment.id} rel="noreferrer" target="_blank">
                {attachment.mimeType.startsWith("image/") ? (
                  <Image alt={attachment.originalName} className="h-24 w-full object-contain" height={96} src={href} unoptimized width={240} />
                ) : attachment.mimeType.startsWith("video/") ? (
                  <span className="flex min-h-16 items-center gap-2 text-xs">
                    <FileVideoIcon className="size-5 shrink-0 text-primary" />
                    <span className="min-w-0 break-all">Abrir vídeo: {attachment.originalName}</span>
                  </span>
                ) : (
                  <span className="flex min-h-16 items-center gap-2 text-xs">
                    <FileTextIcon className="size-5 shrink-0 text-primary" /><span className="min-w-0 break-all">Abrir archivo: {attachment.originalName}</span>
                  </span>
                )}
              </a>
            ) : null;
          })}
        </div></section>
      ) : null}
    </article>
  );
}
