"use client";

import Link from "next/link";
import { ExternalLinkIcon } from "lucide-react";

import { DownloadButton } from "@/components/product/download-button";
import { JourneyActivities } from "./journey-activities";
import { WorkLogEvidence } from "./work-log-evidence";
import { StatusBadge } from "@/components/product/badges";
import { DetailHeader, MetadataRow } from "@/components/product/detail-header";
import { buttonVariants } from "@/components/ui/button";
import type { WorkLogPresentation } from "@/features/work-logs/work-log-types";
import { formatDuration, formatWorkLogStatus, normalizeActivityTitle, normalizeCustomerDisplayName } from "@/lib/presentation/formatters";
import { cn } from "@/lib/utils";
import { workLogTemporalDisplay } from "@/lib/work-logs/time";

export function WorkLogDetail({ workLog }: { workLog: WorkLogPresentation }) {
  const temporal = workLogTemporalDisplay(workLog);
  const recordedCount = workLog.recordedActivities?.length ?? 0;
  return (
    <article className="min-w-0 space-y-4">
      <div data-testid="work-log-detail-header">
        <DetailHeader
          description={`${workLog.machineReference ?? (recordedCount ? `${recordedCount + Number(Boolean(workLog.activity))} actividades` : "Sin referencia")} · ${formatDuration(workLog.durationMinutes) ?? "En curso"}`}
          meta={(
            <>
              <StatusBadge
                label={formatWorkLogStatus(workLog.status)}
                tone={workLog.status === "COMPLETED" ? "success" : workLog.status === "CANCELLED" ? "danger" : workLog.status === "COMPLETION_PENDING" ? "warning" : "info"}
              />
            </>
          )}
          actions={workLog.status === "COMPLETED" ? (
            <DownloadButton filename="registro-de-tarea.pdf" href={`/api/work-logs/${encodeURIComponent(workLog.id)}/pdf?source=${workLog.source}`} />
          ) : undefined}
          title={workLog.recordedActivities?.length ? "Jornada de trabajo" : normalizeCustomerDisplayName(workLog.customer?.name) ?? "Trabajo sin cliente"}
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
            { label: "Fecha laboral", value: temporal.date },
            { label: "Inicio", value: temporal.start },
            { label: "Zona horaria", value: temporal.timezone },
            { label: "Finalización", value: temporal.end ?? "En curso" },
            { label: "Completado", value: temporal.completed },
            { label: "Técnico", value: workLog.technician.name ?? workLog.technician.email },
            { label: "Ubicación", value: workLog.customerLocation?.name ?? workLog.location ?? "No indicada" },
          ]}
        />
      </section>

      {Boolean(workLog.recordedActivities?.length) && <JourneyActivities journey={workLog} />}
      {workLog.activity && !workLog.recordedActivities?.length ? <Link className={cn(buttonVariants({ variant: "outline", size: "sm" }), "min-w-0 max-w-full justify-start")} href={`/calendar?view=agenda&activityId=${workLog.activity.id}`}><span className="min-w-0 truncate">{normalizeActivityTitle(workLog.activity.title)}</span><ExternalLinkIcon aria-label="Abrir actividad" className="size-4 shrink-0" /></Link> : null}
      {(!recordedCount || workLog.description) && <section className="border-t border-border pt-4"><h3 className="text-sm font-semibold">{recordedCount ? "Resumen de la jornada" : "Trabajo realizado"}</h3><p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-muted-foreground">{workLog.description || "Sin descripción del trabajo."}</p></section>}

      {(!recordedCount || workLog.attachments.length > 0) && <section className="min-w-0 border-t border-border pt-4">
        <h3 className="mb-3 text-sm font-semibold">{recordedCount ? "Evidencia general" : "Evidencia"}</h3>
        {workLog.attachments.length ? <WorkLogEvidence key={workLog.historyId} attachments={workLog.attachments} source={workLog.source} workLogId={workLog.id} /> : <p className="text-sm text-muted-foreground">Sin evidencia adjunta.</p>}
      </section>}
    </article>
  );
}
