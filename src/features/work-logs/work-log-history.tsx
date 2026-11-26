"use client";

import { DownloadIcon, ExternalLinkIcon, RefreshCwIcon } from "lucide-react";
import { useEffect, useMemo, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";

import { ResponsiveSheet } from "@/components/product/forms";
import { ResponsiveDataView } from "@/components/product/data-view";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { WorkLogDetail } from "@/features/work-logs/work-log-detail";
import {
  WorkLogFilters,
  type WorkLogFilterState,
} from "@/features/work-logs/work-log-filters";
import type {
  WorkLogHistoryModel,
  WorkLogPresentation,
} from "@/features/work-logs/work-log-types";
import {
  formatDate,
  formatDuration,
  formatWorkLogStatus,
  normalizeCustomerDisplayName,
} from "@/lib/presentation/formatters";

function statusClass(status: WorkLogPresentation["status"]) {
  if (status === "COMPLETED") return "status-success";
  if (status === "CANCELLED") return "status-danger";
  if (status === "COMPLETION_PENDING") return "status-warning";
  return "status-info";
}

function buildSearchParams(filters: WorkLogFilterState, page = 1) {
  const params = new URLSearchParams();
  if (filters.dateFrom) params.set("dateFrom", filters.dateFrom);
  if (filters.dateTo) params.set("dateTo", filters.dateTo);
  if (filters.reference) params.set("reference", filters.reference);
  if (filters.status) params.set("status", filters.status);
  if (page > 1) params.set("page", String(page));
  return params;
}

export function WorkLogHistory({
  initialFilters,
  initialWorkLogId,
  initialHistoryId,
  model,
}: {
  initialFilters: WorkLogFilterState;
  initialWorkLogId?: string;
  initialHistoryId?: string;
  model: WorkLogHistoryModel;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [filters, setFilters] = useState(initialFilters);
  const [exporting, setExporting] = useState(false);
  const [isPending, startTransition] = useTransition();
  const highlightedWorkLogId =
    initialWorkLogId ?? model.highlightedWorkLogId ?? null;
  const [selectedHistoryId, setSelectedHistoryId] = useState<string | null>(
    initialHistoryId ??
      model.highlightedHistoryId ??
      (highlightedWorkLogId ? `calendar:${highlightedWorkLogId}` : null),
  );

  useEffect(() => {
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 30_000);
    return () => window.clearInterval(interval);
  }, [router]);

  const selectedWorkLog =
    model.items.find((item) => item.historyId === selectedHistoryId) ??
    (model.highlightedItem?.historyId === selectedHistoryId ? model.highlightedItem : null);
  const resultSummary = useMemo(
    () => `${model.total} registro${model.total === 1 ? "" : "s"}`,
    [model.total],
  );

  function applyFilters(next: WorkLogFilterState, page = 1, direction?: "before" | "after", cursor?: string | null) {
    setFilters(next);
    const query = buildSearchParams(next, page);
    if (direction && cursor) query.set(direction, cursor);
    startTransition(() =>
      router.replace(query.size ? `${pathname}?${query}` : pathname, {
        scroll: false,
      }),
    );
  }

  async function exportExcel() {
    setExporting(true);
    try {
      const response = await fetch(
        `/api/work-logs/export?${buildSearchParams(filters).toString()}`,
      );
      if (!response.ok) throw new Error();
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "registro-de-tarea.xlsx";
      anchor.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error("No fue posible exportar el historial.");
    } finally {
      setExporting(false);
    }
  }

  const hasFilters = Object.values(filters).some(Boolean);

  const compactHistoryRows = (
    <ul
      aria-label="Registros de tarea"
      className="divide-y divide-border rounded-xl border border-border bg-card"
    >
      {model.items.map((item) => (
        <li className="min-w-0 space-y-2 px-3 py-3" key={item.historyId}>
          <div className="flex min-w-0 items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">
                {formatDate(item.workDate, item.timezone)}
              </p>
              <p
                className="truncate font-medium"
                title={normalizeCustomerDisplayName(item.customer?.name) ?? undefined}
              >
                {normalizeCustomerDisplayName(item.customer?.name) ?? "Sin cliente"}
              </p>
            </div>
            <Badge className={statusClass(item.status)} variant="outline">
              {formatWorkLogStatus(item.status)}
            </Badge>
          </div>
          <p className="truncate text-sm" title={item.machineReference ?? undefined}>
            {item.machineReference ?? "Sin referencia"}
          </p>
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="min-w-0 truncate">
              {item.technician.name ?? item.technician.email ?? "Técnico sin nombre"} · {formatDuration(item.durationMinutes) ?? "En curso"}
            </span>
            <Button
              aria-label={`Ver detalle de ${item.machineReference ?? item.id}`}
              className="min-h-11"
              onClick={() => setSelectedHistoryId(item.historyId)}
              size="sm"
              type="button"
              variant="ghost"
            >
              Ver detalle <ExternalLinkIcon aria-hidden="true" />
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );

  const desktopHistoryTable = (
    <div className="min-w-0 overflow-x-auto rounded-xl border border-border">
      <Table className="min-w-205">
        <TableHeader className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
          <TableRow>
            <TableHead className="px-3 py-3">Fecha</TableHead>
            <TableHead className="px-3 py-3">Técnico</TableHead>
            <TableHead className="px-3 py-3">Cliente</TableHead>
            <TableHead className="px-3 py-3">Referencia</TableHead>
            <TableHead className="px-3 py-3">Duración</TableHead>
            <TableHead className="px-3 py-3">Estado</TableHead>
            <TableHead className="px-3 py-3 text-right"><span className="sr-only">Acciones</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {model.items.map((item) => (
            <TableRow
              className={item.historyId === selectedHistoryId ? "bg-primary/5" : undefined}
              key={item.historyId}
            >
              <TableCell className="px-3 py-3">{formatDate(item.workDate, item.timezone)}</TableCell>
              <TableCell className="px-3 py-3">{item.technician.name ?? item.technician.email}</TableCell>
              <TableCell className="max-w-48 truncate px-3 py-3">{normalizeCustomerDisplayName(item.customer?.name) ?? "—"}</TableCell>
              <TableCell className="max-w-48 truncate px-3 py-3" title={item.machineReference ?? undefined}>{item.machineReference ?? "—"}</TableCell>
              <TableCell className="px-3 py-3">{formatDuration(item.durationMinutes) ?? "—"}</TableCell>
              <TableCell className="px-3 py-3"><Badge className={statusClass(item.status)} variant="outline">{formatWorkLogStatus(item.status)}</Badge></TableCell>
              <TableCell className="px-3 py-3 text-right">
                <Button aria-label={`Ver detalles de ${item.id}`} onClick={() => setSelectedHistoryId(item.historyId)} size="sm" type="button" variant="ghost">
                  <ExternalLinkIcon /> Detalles
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );

  return (
    <div aria-busy={isPending} className="min-w-0 space-y-3">
      <div className="flex min-w-0 flex-col gap-3 min-[1152px]:flex-row min-[1152px]:items-end min-[1152px]:justify-between">
        <WorkLogFilters
          onChange={applyFilters}
          showClear={Boolean(model.items.length)}
          value={filters}
        />
        <div className="flex flex-wrap gap-2 min-[1152px]:shrink-0">
          <Button
            aria-label="Actualizar historial ahora"
            onClick={() => router.refresh()}
            type="button"
            variant="ghost"
          >
            <RefreshCwIcon /> Actualizar
          </Button>
          <Button
            disabled={exporting}
            onClick={exportExcel}
            type="button"
            variant="outline"
          >
            <DownloadIcon /> {exporting ? "Generando…" : "Exportar Excel"}
          </Button>
        </div>
      </div>
      <p aria-live="polite" className="text-xs text-muted-foreground">
        {resultSummary} · actualización automática cada 30 segundos.
      </p>
      {isPending ? (
        <div
          className="space-y-2"
          role="status"
          aria-label="Cargando historial"
        >
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      ) : !model.items.length ? (
        <div className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm">
          <p>
            {hasFilters
              ? "No hay registros que coincidan con estos filtros."
              : "Aún no hay registros de tarea."}
          </p>
          {hasFilters ? (
            <Button
              className="mt-3"
              onClick={() =>
                applyFilters({
                  dateFrom: "",
                  dateTo: "",
                  reference: "",
                  status: "",
                })
              }
              type="button"
              variant="outline"
            >
              Limpiar filtros
            </Button>
          ) : null}
        </div>
      ) : (
        <>
          <ResponsiveDataView
            desktop={desktopHistoryTable}
            mobile={compactHistoryRows}
            tablet={compactHistoryRows}
          />
          {model.total > model.pageSize ? (
            <nav
              aria-label="Páginas del historial"
              className="flex items-center justify-between gap-3"
            >
              <Button
                disabled={!model.previousCursor}
                onClick={() => applyFilters(filters, Math.max(1, model.page - 1), "before", model.previousCursor)}
                type="button"
                variant="outline"
              >
                Anterior
              </Button>
              <span className="text-sm text-muted-foreground">
                Página {model.page}
              </span>
              <Button
                disabled={!model.nextCursor}
                onClick={() => applyFilters(filters, model.page + 1, "after", model.nextCursor)}
                type="button"
                variant="outline"
              >
                Siguiente
              </Button>
            </nav>
          ) : null}
        </>
      )}
      <ResponsiveSheet
        description={
          selectedWorkLog
            ? `${formatDate(selectedWorkLog.workDate, selectedWorkLog.timezone)} · ${formatWorkLogStatus(selectedWorkLog.status)}`
            : undefined
        }
        heading={
          normalizeCustomerDisplayName(selectedWorkLog?.customer?.name) ??
          "Registro de tarea"
        }
        onOpenChange={(open) => !open && setSelectedHistoryId(null)}
        open={Boolean(selectedWorkLog)}
        title="Detalle de la tarea"
      >
        {selectedWorkLog ? (
          <div className="min-h-0 overflow-y-auto p-4">
            <WorkLogDetail workLog={selectedWorkLog} />
          </div>
        ) : null}
      </ResponsiveSheet>
    </div>
  );
}
