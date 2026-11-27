"use client";

import Link from "next/link";
import { ExternalLinkIcon, FileTextIcon } from "lucide-react";

import { WorkLogEvidence } from "./work-log-evidence";
import { StatusBadge } from "@/components/product/badges";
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
              <StatusBadge
                label={formatWorkLogStatus(workLog.status)}
                tone={workLog.status === "COMPLETED" ? "success" : workLog.status === "CANCELLED" ? "danger" : workLog.status === "COMPLETION_PENDING" ? "warning" : "info"}
              />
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

      <section aria-label="Datos operativos" className="border-t border-border pt-4" data-testid="work-log-detail-metadata">
        <h3 className="mb-3 text-sm font-semibold">Datos operativos</h3>
        <MetadataRow
          className="text-sm"
          items={[
            { label: "Fecha e inicio", value: formatWorkLogDateTime(workLog.startedAt, workLog.timezone) },
            { label: "Finalización", value: workLog.endedAt ? formatWorkLogDateTime(workLog.endedAt, workLog.timezone) : "En curso" },
            { label: "Técnico", value: workLog.technician.name ?? workLog.technician.email },
            { label: "Ubicación", value: workLog.customerLocation?.name ?? workLog.location ?? "No indicada" },
          ]}
        />
      </section>

      {workLog.activity ? <Link className={cn(buttonVariants({ variant: "outline", size: "sm" }), "min-w-0 max-w-full justify-start")} href={`/calendar?view=agenda&activityId=${workLog.activity.id}`}><span className="min-w-0 truncate">{normalizeActivityTitle(workLog.activity.title)}</span><ExternalLinkIcon aria-label="Abrir actividad" className="size-4 shrink-0" /></Link> : null}
      <section className="border-t border-border pt-4"><h3 className="text-sm font-semibold">Trabajo realizado</h3><p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-muted-foreground">{workLog.description || "Sin descripción del trabajo."}</p></section>

      <section className="min-w-0 border-t border-border pt-4">
        <h3 className="mb-3 text-sm font-semibold">Evidencia</h3>
        {workLog.attachments.length ? <WorkLogEvidence key={workLog.historyId} attachments={workLog.attachments} source={workLog.source} workLogId={workLog.id} /> : <p className="text-sm text-muted-foreground">Sin evidencia adjunta.</p>}
      </section>
      {workLog.status === "COMPLETED" ? (
        <section className="border-t border-border pt-4">
          <a className={buttonVariants({ variant: "outline", className: "min-h-11 w-full sm:w-auto" })} href={`/api/work-logs/${encodeURIComponent(workLog.id)}/pdf?source=${workLog.source}`}>
            <FileTextIcon aria-hidden="true" /> Descargar PDF
          </a>
        </section>
      ) : null}
    </article>
  );
}
