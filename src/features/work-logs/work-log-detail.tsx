"use client";

import Image from "next/image";
import Link from "next/link";
import { ExternalLinkIcon, FileVideoIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import type { WorkLogPresentation } from "@/features/work-logs/work-log-types";
import { cn } from "@/lib/utils";
import { formatWorkLogDateTime } from "@/lib/work-logs/time";

const labels = {
  IN_PROGRESS: "Jornada en curso",
  COMPLETION_PENDING: "Finalización marcada",
  COMPLETED: "Completada",
  CANCELLED: "Cancelada",
} as const;

export function WorkLogDetail({ workLog }: { workLog: WorkLogPresentation }) {
  return (
    <article className="card-enterprise min-w-0 p-4 sm:p-5">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <Badge>{labels[workLog.status]}</Badge>
          {workLog.source === "CONTROL_HORARIO" ? <Badge variant="secondary">Control Horario</Badge> : null}
          {workLog.attachments.length ? (
            <Badge variant="secondary">
              {workLog.attachments.length} adjunto{workLog.attachments.length === 1 ? "" : "s"}
            </Badge>
          ) : null}
        </div>
        {workLog.activity ? (
          <Link
            className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
            href={`/dashboard?activityId=${workLog.activity.id}`}
          >
            {workLog.activity.title}
            <ExternalLinkIcon aria-label="Abrir actividad" className="size-4" />
          </Link>
        ) : null}
      </div>

      {workLog.source === "CONTROL_HORARIO" ? (
        <p className="mt-3 rounded-md border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
          Este registro se consulta en vivo desde Control Horario y permanece en modo de solo lectura en Calendar.
        </p>
      ) : null}

      <h2 className="mt-3 font-display text-lg font-semibold">{workLog.customer?.name ?? "Trabajo sin cliente"}</h2>
      <dl className="mt-3 grid min-w-0 gap-2 text-sm text-muted-foreground sm:grid-cols-2">
        <div>
          <dt className="font-medium text-foreground">Técnico</dt>
          <dd className="truncate">{workLog.technician.name ?? workLog.technician.email}</dd>
        </div>
        <div>
          <dt className="font-medium text-foreground">Ubicación</dt>
          <dd>{workLog.customerLocation?.name ?? workLog.location ?? "No indicada"}</dd>
        </div>
        <div>
          <dt className="font-medium text-foreground">Inicio</dt>
          <dd>{formatWorkLogDateTime(workLog.startedAt, workLog.timezone)}</dd>
        </div>
        <div>
          <dt className="font-medium text-foreground">Fin / duración</dt>
          <dd>
            {workLog.endedAt
              ? `${formatWorkLogDateTime(workLog.endedAt, workLog.timezone)} · ${workLog.durationMinutes ?? 0} min`
              : "En curso"}
          </dd>
        </div>
      </dl>

      {workLog.machineReference ? (
        <p className="mt-3 text-sm"><span className="font-medium">Modelo o serie:</span> {workLog.machineReference}</p>
      ) : null}
      {workLog.description ? (
        <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-muted-foreground">{workLog.description}</p>
      ) : null}

      {workLog.attachments.length ? (
        <div className="mt-4 grid min-w-0 gap-2 min-[420px]:grid-cols-2">
          {workLog.attachments.map((attachment) => {
            // The source discriminator is explicit. Shared R2 metadata is
            // never exposed through a legacy reference URL when Calendar can
            // mint an authenticated, short-lived download instead.
            const href = `/api/work-logs/${workLog.id}/attachments/${attachment.id}?source=${workLog.source}`;
            return href ? (
              <a className="group min-w-0 overflow-hidden rounded-lg border border-border bg-muted/30 p-1" href={href} key={attachment.id} rel="noreferrer" target="_blank">
                {attachment.mimeType.startsWith("image/") ? (
                  <Image alt={attachment.originalName} className="h-32 w-full object-contain" height={128} src={href} unoptimized width={240} />
                ) : attachment.mimeType.startsWith("video/") ? (
                  <span className="flex min-h-32 flex-col items-center justify-center gap-2 px-2 text-center text-xs text-muted-foreground">
                    <FileVideoIcon className="size-6 text-primary" />
                    <span className="max-w-full truncate">{attachment.originalName}</span>
                    <span className="font-medium text-primary">Abrir vídeo: {attachment.originalName}</span>
                  </span>
                ) : (
                  <span className="flex min-h-32 items-center justify-center px-2 text-center text-xs text-muted-foreground">
                    {attachment.originalName}<br />Abrir archivo
                  </span>
                )}
              </a>
            ) : (
              <div className="flex min-h-32 items-center justify-center rounded-lg border border-dashed border-border px-2 text-center text-xs text-muted-foreground" key={attachment.id}>
                {attachment.originalName}<br />Archivo no disponible
              </div>
            );
          })}
        </div>
      ) : null}
    </article>
  );
}
