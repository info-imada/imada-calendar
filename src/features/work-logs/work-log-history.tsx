"use client";

import { formatCivilDate } from "@/lib/dates/timezone";

import { ChevronRightIcon, DownloadIcon, ExternalLinkIcon, RefreshCwIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";

import { CollectionPagination } from "@/components/product/collection-pagination";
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
  formatDuration,
  formatWorkLogStatus,
  normalizeCustomerDisplayName,
} from "@/lib/presentation/formatters";

function referenceLabel(item: WorkLogPresentation) {
  return item.machineReference ?? (item.recordedActivities?.length
    ? `${item.recordedActivities.length + Number(Boolean(item.activity))} actividades` : null);
}

function customerLabel(item: WorkLogPresentation) {
  if (item.customer) return normalizeCustomerDisplayName(item.customer.name);
  const names = [...new Set(item.recordedActivities?.flatMap((entry) => entry.customer ? [entry.customer.name] : []))];
  return names.length === 1 ? names[0] : names.length > 1 ? `${names.length} clientes` : null;
}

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
  const savedFilterKey = buildSearchParams(initialFilters).toString();
  const [lastFilterKey, setLastFilterKey] = useState(savedFilterKey);
  if (lastFilterKey !== savedFilterKey) {
    setLastFilterKey(savedFilterKey);
    setFilters(initialFilters);
  }
  const [exporting, setExporting] = useState(false);
  const [isPending, startTransition] = useTransition();
  const highlightedWorkLogId =
    initialWorkLogId ?? model.highlightedWorkLogId ?? null;
  const requestedHistoryId = initialHistoryId ?? model.highlightedHistoryId ??
    (highlightedWorkLogId ? `calendar:${highlightedWorkLogId}` : null);
  const [lastRequestedId, setLastRequestedId] = useState(requestedHistoryId);
  const [selectedHistoryId, setSelectedHistoryId] = useState(requestedHistoryId);
  if (requestedHistoryId !== lastRequestedId) {
    setLastRequestedId(requestedHistoryId);
    setSelectedHistoryId(requestedHistoryId);
  }

  const resultsStart = useRef<HTMLDivElement>(null);
  const lastPage = useRef(model.page);
  useEffect(() => {
    if (lastPage.current !== model.page) {
      lastPage.current = model.page;
      resultsStart.current?.scrollIntoView?.({ block: "nearest" });
    }
  }, [model.page]);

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
    query.set("tab", "history");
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
      if (response.status === 422) {
        const error: { errorCode?: string; limit?: number } = await response.json();
        if (error.errorCode === "EXPORT_LIMIT" && typeof error.limit === "number" && error.limit > 0) {
          const limit = new Intl.NumberFormat("es-ES", { useGrouping: true }).format(error.limit);
          toast.error(`Puedes exportar hasta ${limit} registros. Reduce el rango de fechas o filtra por modelo, serie o estado.`);
          return;
        }
      }
      if (!response.ok) throw new Error();
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "registro-de-tarea.xlsx";
      anchor.click();
      toast.success("Exportación iniciada.");
      URL.revokeObjectURL(url);
    } catch {
      toast.error("No fue posible exportar el historial.");
    } finally {
      setExporting(false);
    }
  }

  const pagination = (model.previousCursor || model.nextCursor) ? <CollectionPagination
    compact label="Páginas del historial" page={model.page} pending={isPending}
    pageSize={model.pageSize} visibleCount={model.items.length} total={model.total} noun="registros"
    canPrevious={Boolean(model.previousCursor)} canNext={Boolean(model.nextCursor)}
    onPrevious={() => applyFilters(filters, Math.max(1, model.page - 1), "before", model.previousCursor)}
    onNext={() => applyFilters(filters, model.page + 1, "after", model.nextCursor)}
  /> : null;

  const hasFilters = Object.values(filters).some(Boolean);

  const compactHistoryRows = (
    <ul
      aria-label="Registros de tarea"
      className="divide-y divide-border-subtle border-y border-border-subtle"
    >
      {model.items.map((item) => (
        <li className="min-w-0" key={item.historyId}>
          <button
            aria-label={`Ver detalle de ${referenceLabel(item) ?? item.id} · ${customerLabel(item) ?? "Sin cliente"} · ${formatCivilDate(item.workDate)} · ${formatWorkLogStatus(item.status)}`}
            className="flex min-h-16 w-full min-w-0 items-center gap-2 px-2.5 py-2 text-left transition-colors hover:bg-muted/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary md:px-4"
            onClick={() => setSelectedHistoryId(item.historyId)}
            type="button"
          >
            <span className="grid min-w-0 flex-1 gap-0.5">
              <span className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">{formatCivilDate(item.workDate)}</span>
                <Badge className={statusClass(item.status)} variant="outline">{formatWorkLogStatus(item.status)}</Badge>
              </span>
              <span className="block wrap-anywhere text-sm font-semibold">{customerLabel(item) ?? "Sin cliente"}</span>
              <span className="block wrap-anywhere text-sm text-muted-foreground">{referenceLabel(item) ?? "Sin referencia"}</span>
              <span className="flex min-w-0 flex-wrap justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span className="min-w-0 wrap-anywhere">{item.technician.name ?? item.technician.email ?? "Técnico sin nombre"}</span>
                <span className="shrink-0 tabular-nums">{formatDuration(item.durationMinutes) ?? "En curso"}</span>
              </span>
            </span>
            <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          </button>
        </li>
      ))}
    </ul>
  );

  const desktopHistoryTable = (
    <div className="min-w-0 overflow-x-auto border-y border-border">
      <Table className="min-w-205 text-sm">
        <TableHeader className="bg-muted/50">
          <TableRow>
            <TableHead className="px-3 py-3">Fecha</TableHead>
            <TableHead className="px-3 py-3">Técnico</TableHead>
            <TableHead className="px-3 py-3">Cliente</TableHead>
            <TableHead className="px-3 py-3">Referencia</TableHead>
            <TableHead className="px-3 py-3 text-right">Duración</TableHead>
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
              <TableCell className="px-3 py-3 tabular-nums">{formatCivilDate(item.workDate)}</TableCell>
              <TableCell className="px-3 py-3">{item.technician.name ?? item.technician.email}</TableCell>
              <TableCell className="max-w-48 truncate px-3 py-3">{customerLabel(item) ?? "—"}</TableCell>
              <TableCell className="max-w-48 truncate px-3 py-3" title={item.machineReference ?? undefined}>{referenceLabel(item) ?? "—"}</TableCell>
              <TableCell className="px-3 py-3 text-right tabular-nums">{formatDuration(item.durationMinutes) ?? "—"}</TableCell>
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
      {model.legacyUnavailable && (
        <p className="rounded-lg bg-muted px-4 py-3 text-sm text-muted-foreground" role="status">
          El archivo histórico no está disponible en este momento. Puedes seguir consultando los registros de IMADA.
        </p>
      )}
      <WorkLogFilters
        onChange={applyFilters}
        showClear={Boolean(model.items.length)}
        value={filters}
        actions={<div aria-label="Acciones del historial" className="flex shrink-0 items-center gap-1 md:ml-auto" role="group">
          <Button aria-label="Actualizar historial ahora" title="Actualizar historial" className="size-11 sm:w-auto sm:px-2.5 xl:h-9" onClick={() => router.refresh()} type="button" variant="ghost">
            <RefreshCwIcon aria-hidden="true" /> <span className="max-sm:sr-only">Actualizar</span>
          </Button>
          <Button aria-label={exporting ? "Generando Excel" : "Exportar Excel"} aria-busy={exporting} title="Exportar Excel" className="size-11 sm:w-auto sm:px-2.5 xl:h-9" disabled={exporting} onClick={exportExcel} type="button" variant="secondary">
            <DownloadIcon aria-hidden="true" /> <span className="max-sm:sr-only">{exporting ? "Generando…" : "Exportar Excel"}</span>
          </Button>
        </div>}
      />
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground empty:hidden">
        {pagination ? <p className="xl:sr-only" aria-live="polite">{resultSummary}</p> : <p aria-live="polite">{resultSummary}</p>}
        {filters.reference && <span>Modelo o serie: <strong className="font-medium text-foreground">{filters.reference}</strong></span>}
        {filters.status && <span>{formatWorkLogStatus(filters.status)}</span>}
        {(filters.dateFrom || filters.dateTo) && <span>{filters.dateFrom || "Cualquier inicio"} – {filters.dateTo || "Cualquier fin"}</span>}
      </div>
      {isPending && !model.items.length ? (
        <div
          className="space-y-2"
          role="status"
          aria-label="Cargando historial"
        >
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      ) : !model.items.length ? (
        <div className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm">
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
          <div ref={resultsStart} className="scroll-mt-16"><div className="hidden xl:block">{pagination}</div></div>
          <div aria-busy={isPending}>
          <ResponsiveDataView
            desktop={desktopHistoryTable}
            mobile={compactHistoryRows}
            tablet={compactHistoryRows}
          />
          </div>
          {pagination}

        </>
      )}
      <ResponsiveSheet
        onOpenChange={(open) => !open && setSelectedHistoryId(null)}
        open={Boolean(selectedWorkLog)}
        title="Detalle de la tarea"
      >
        {selectedWorkLog ? (
          <div className="min-h-0 flex-1 overflow-y-auto p-4 md:p-6">
            <WorkLogDetail workLog={selectedWorkLog} />
          </div>
        ) : null}
      </ResponsiveSheet>
    </div>
  );
}
