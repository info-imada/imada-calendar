"use client";

import { DownloadIcon, ExternalLinkIcon, RefreshCwIcon } from "lucide-react";
import { useEffect, useMemo, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";

import { ResponsiveSheet } from "@/components/product/forms";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { WorkLogDetail } from "@/features/work-logs/work-log-detail";
import { WorkLogFilters, type WorkLogFilterState } from "@/features/work-logs/work-log-filters";
import type { WorkLogHistoryModel, WorkLogPresentation } from "@/features/work-logs/work-log-types";
import { formatDate, formatDuration, formatWorkLogStatus, normalizeCustomerDisplayName } from "@/lib/presentation/formatters";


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

export function WorkLogHistory({ initialFilters, initialWorkLogId, initialHistoryId, model }: {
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
  const highlightedWorkLogId = initialWorkLogId ?? model.highlightedWorkLogId ?? null;
  const [selectedHistoryId, setSelectedHistoryId] = useState<string | null>(initialHistoryId ?? model.highlightedHistoryId ?? (highlightedWorkLogId ? `calendar:${highlightedWorkLogId}` : null));

  useEffect(() => {
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 30_000);
    return () => window.clearInterval(interval);
  }, [router]);

  const selectedWorkLog = model.items.find((item) => item.historyId === selectedHistoryId) ?? null;
  const resultSummary = useMemo(() => `${model.total} registro${model.total === 1 ? "" : "s"}`, [model.total]);

  function applyFilters(next: WorkLogFilterState, page = 1) {
    setFilters(next);
    const query = buildSearchParams(next, page);
    startTransition(() => router.replace(query.size ? `${pathname}?${query}` : pathname, { scroll: false }));
  }

  async function exportExcel() {
    setExporting(true);
    try {
      const response = await fetch(`/api/work-logs/export?${buildSearchParams(filters).toString()}`);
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

  return <div aria-busy={isPending} className="min-w-0 space-y-4">
    <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <WorkLogFilters onChange={applyFilters} value={filters} />
      <div className="flex gap-2 sm:shrink-0">
        <Button aria-label="Actualizar historial ahora" onClick={() => router.refresh()} type="button" variant="outline"><RefreshCwIcon /><span className="sm:hidden">Actualizar</span><span className="hidden sm:inline">Actualizar ahora</span></Button>
        <Button disabled={exporting} onClick={exportExcel} type="button" variant="outline"><DownloadIcon /> {exporting ? "Generando…" : "Exportar Excel"}</Button>
      </div>
    </div>
    <p className="text-xs text-muted-foreground">{resultSummary} · se actualiza cada 30 segundos mientras esta pestaña está activa.</p>
    {isPending ? <div className="space-y-3"><Skeleton className="h-28 w-full" /><Skeleton className="h-28 w-full" /></div> : !model.items.length ? <div className="card-enterprise p-6 text-center text-sm text-muted-foreground">No hay registros que coincidan con estos filtros.</div> : <>
      <div className="grid min-w-0 gap-3 md:hidden">{model.items.map((item) => <WorkLogDetail key={item.historyId} workLog={item} />)}</div>
      <div className="hidden min-w-0 overflow-hidden rounded-xl border border-border md:block"><Table className="min-w-[820px]"><TableHeader className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground"><TableRow><TableHead className="px-3 py-3">Fecha</TableHead><TableHead className="px-3 py-3">Técnico</TableHead><TableHead className="px-3 py-3">Cliente</TableHead><TableHead className="px-3 py-3">Referencia</TableHead><TableHead className="px-3 py-3">Duración</TableHead><TableHead className="px-3 py-3">Estado</TableHead><TableHead className="px-3 py-3 text-right"><span className="sr-only">Acciones</span></TableHead></TableRow></TableHeader><TableBody>{model.items.map((item) => <TableRow className={item.historyId === selectedHistoryId ? "bg-primary/5" : undefined} key={item.historyId}><TableCell className="px-3 py-3">{formatDate(item.workDate, item.timezone)}</TableCell><TableCell className="px-3 py-3">{item.technician.name ?? item.technician.email}</TableCell><TableCell className="px-3 py-3">{normalizeCustomerDisplayName(item.customer?.name) ?? "—"}</TableCell><TableCell className="px-3 py-3">{item.machineReference ?? "—"}</TableCell><TableCell className="px-3 py-3">{formatDuration(item.durationMinutes) ?? "—"}</TableCell><TableCell className="px-3 py-3"><Badge className={statusClass(item.status)} variant="outline">{formatWorkLogStatus(item.status)}</Badge></TableCell><TableCell className="px-3 py-3 text-right"><Button aria-label={`Ver detalles de ${item.id}`} onClick={() => setSelectedHistoryId(item.historyId)} size="sm" type="button" variant="ghost"><ExternalLinkIcon /> Detalles</Button></TableCell></TableRow>)}</TableBody></Table></div>
      {model.total > model.pageSize ? <div className="flex items-center justify-between gap-3"><Button disabled={model.page <= 1} onClick={() => applyFilters(filters, model.page - 1)} type="button" variant="outline">Anterior</Button><span className="text-sm text-muted-foreground">Página {model.page}</span><Button disabled={!model.hasNextPage} onClick={() => applyFilters(filters, model.page + 1)} type="button" variant="outline">Siguiente</Button></div> : null}
    </>}
    <ResponsiveSheet description={selectedWorkLog ? `${formatDate(selectedWorkLog.workDate, selectedWorkLog.timezone)} · ${formatWorkLogStatus(selectedWorkLog.status)}` : undefined} heading={normalizeCustomerDisplayName(selectedWorkLog?.customer?.name) ?? "Registro de tarea"} onOpenChange={(open) => !open && setSelectedHistoryId(null)} open={Boolean(selectedWorkLog)} title="Detalle del registro">{selectedWorkLog ? <div className="min-h-0 overflow-y-auto p-4"><WorkLogDetail workLog={selectedWorkLog} /></div> : null}</ResponsiveSheet>
  </div>;
}
