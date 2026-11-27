"use client";

import { FilterBar } from "@/components/product/page";
import { Calendar } from "@/components/ui/calendar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { WorkLogStatus } from "@/features/work-logs/work-log-types";
import { formatWorkLogStatus } from "@/lib/presentation/formatters";
import { useIsMobile } from "@/hooks/use-mobile";
import { CalendarDaysIcon, SearchIcon, SlidersHorizontalIcon, XIcon } from "lucide-react";
import { useState } from "react";

export type WorkLogFilterState = { dateFrom: string; dateTo: string; reference: string; status: "" | WorkLogStatus };

const emptyFilters: WorkLogFilterState = { dateFrom: "", dateTo: "", reference: "", status: "" };

function parseDate(value: string) {
  return value ? new Date(`${value}T12:00:00`) : undefined;
}

function formatDate(value: string) {
  const date = parseDate(value);
  return date ? date.toLocaleDateString("es-ES", { day: "2-digit", month: "short", year: "numeric" }) : "Seleccionar fecha";
}

function DateFilter({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (value: string) => void }) {
  return <div className="min-w-0 space-y-1.5"><Label htmlFor={id}>{label}</Label><Popover><PopoverTrigger render={<Button aria-label={label} className="w-full justify-between font-normal" id={id} variant="outline" />}><span className={value ? "truncate" : "truncate text-muted-foreground"}>{formatDate(value)}</span><CalendarDaysIcon aria-hidden="true" /></PopoverTrigger><PopoverContent align="start" className="w-auto p-0"><Calendar mode="single" selected={parseDate(value)} onSelect={(date) => onChange(date ? date.toISOString().slice(0, 10) : "")} /></PopoverContent></Popover></div>;
}

const workLogStatuses: WorkLogStatus[] = ["IN_PROGRESS", "COMPLETION_PENDING", "COMPLETED", "CANCELLED"];

export function WorkLogFilters({ value, onChange, showClear = true }: { value: WorkLogFilterState; onChange: (value: WorkLogFilterState) => void; showClear?: boolean }) {
  const isMobile = useIsMobile();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [reference, setReference] = useState(value.reference);
  const activeCount = [value.dateFrom, value.dateTo, value.status].filter(Boolean).length;
  const hasQuery = Boolean(activeCount || value.reference);
  const secondaryFilters = <>
    <div className="min-w-0 space-y-1.5 sm:w-44">
      <Label htmlFor="history-status">Estado</Label>
      <Select onValueChange={(status) => onChange({ ...value, status: (status ?? "") as WorkLogFilterState["status"] })} value={value.status}>
        <SelectTrigger aria-label="Estado" className="w-full" id="history-status"><SelectValue placeholder="Todos los estados" /></SelectTrigger>
        <SelectContent><SelectItem value="">Todos los estados</SelectItem>{workLogStatuses.map((status) => <SelectItem key={status} value={status}>{formatWorkLogStatus(status)}</SelectItem>)}</SelectContent>
      </Select>
    </div>
    <div className="grid min-w-0 gap-3 sm:grid-cols-2">
      <DateFilter id="history-date-from" label="Desde" onChange={(dateFrom) => onChange({ ...value, dateFrom })} value={value.dateFrom} />
      <DateFilter id="history-date-to" label="Hasta" onChange={(dateTo) => onChange({ ...value, dateTo })} value={value.dateTo} />
    </div>
  </>;

  return <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end">
    <form className="min-w-0 flex-1 space-y-1.5 sm:max-w-md" onSubmit={(event) => {
      event.preventDefault();
      if (reference.trim() !== value.reference) onChange({ ...value, reference: reference.trim() });
    }}>
      <Label htmlFor="history-reference">Modelo o serie</Label>
      <div className="flex min-w-0 gap-2">
        <Input id="history-reference" onChange={(event) => setReference(event.target.value)} placeholder="Buscar por modelo o serie" value={reference} />
        <Button aria-label="Buscar en el historial" type="submit" variant="outline"><SearchIcon aria-hidden="true" /></Button>
      </div>
    </form>
    {isMobile ? <FilterBar activeCount={activeCount} className="sm:w-auto" title="Filtrar historial">{secondaryFilters}</FilterBar> : <>
      <Button aria-expanded={filtersOpen} aria-label={filtersOpen ? "Ocultar filtros" : "Mostrar filtros"} onClick={() => setFiltersOpen((open) => !open)} type="button" variant="outline"><SlidersHorizontalIcon aria-hidden="true" /> Filtros{activeCount ? ` (${activeCount})` : ""}</Button>
      {filtersOpen ? secondaryFilters : null}
    </>}
    {hasQuery && showClear ? <Button className="min-h-11 self-start sm:self-auto" onClick={() => { setReference(""); onChange(emptyFilters); }} type="button" variant="ghost"><XIcon aria-hidden="true" /> Limpiar filtros</Button> : null}
  </div>;
}
