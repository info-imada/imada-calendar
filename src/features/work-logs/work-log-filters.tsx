"use client";

import { useClientReady } from "@/hooks/use-client-ready";

import { format } from "date-fns";
import { FilterBar } from "@/components/product/page";
import { Calendar } from "@/components/ui/calendar";
import { Button } from "@/components/ui/button";
import { SearchInput } from "@/components/product/search-input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { WorkLogStatus } from "@/features/work-logs/work-log-types";
import { formatWorkLogStatus } from "@/lib/presentation/formatters";
import { useIsMobile } from "@/hooks/use-mobile";
import { CalendarDaysIcon, SearchIcon, XIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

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
  return <div className="min-w-0 space-y-1.5"><Label htmlFor={id}>{label}</Label><Popover><PopoverTrigger render={<Button aria-label={label} className="w-full justify-between font-normal" id={id} variant="outline" />}><span className={value ? "truncate" : "truncate text-muted-foreground"}>{formatDate(value)}</span><CalendarDaysIcon aria-hidden="true" /></PopoverTrigger><PopoverContent align="start" className="w-auto p-0"><Calendar mode="single" selected={parseDate(value)} onSelect={(date) => onChange(date ? format(date, "yyyy-MM-dd") : "")} /></PopoverContent></Popover></div>;
}

const workLogStatuses: WorkLogStatus[] = ["IN_PROGRESS", "COMPLETION_PENDING", "COMPLETED", "CANCELLED"];

export function WorkLogFilters({ value, onChange, showClear = true, actions }: { value: WorkLogFilterState; onChange: (value: WorkLogFilterState) => void; showClear?: boolean; actions?: ReactNode }) {
  const isMobile = useIsMobile();
  const ready = useClientReady();
  const [reference, setReference] = useState(value.reference);
  const [previousReference, setPreviousReference] = useState(value.reference);
  if (previousReference !== value.reference) {
    setPreviousReference(value.reference);
    setReference(value.reference);
  }
  const activeCount = [value.dateFrom, value.dateTo, value.status].filter(Boolean).length;
  const hasQuery = Boolean(activeCount || value.reference);
  const secondaryFilters = <>
    <div className="min-w-0 space-y-1.5">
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

  return <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-2 sm:gap-2">
    <form className="min-w-32 flex-1 md:max-w-md" onSubmit={(event) => {
      event.preventDefault();
      if (reference.trim() !== value.reference) onChange({ ...value, reference: reference.trim() });
    }}>
      <Label htmlFor="history-reference" className="sr-only">Modelo o serie</Label>
      <SearchInput disabled={!ready} id="history-reference" onChange={(event) => setReference(event.target.value)} placeholder="Modelo o serie" value={reference}
        action={<Button aria-label="Buscar en el historial" className="size-11 xl:size-9" disabled={!ready} size="icon" type="submit" variant="ghost"><SearchIcon aria-hidden="true" /></Button>}
      />
    </form>
    <FilterBar activeCount={activeCount} progressive onReset={() => onChange({ ...emptyFilters, reference: value.reference })} triggerClassName="size-11 justify-center px-1.5 sm:w-auto sm:px-3 xl:h-9" shortLabel="Filtros" iconOnlyOnMobile label={isMobile ? "Abrir filtros" : "Mostrar filtros"} title="Filtrar historial">{secondaryFilters}</FilterBar>
    {actions}
    {hasQuery && showClear ? <Button className="min-h-11 self-start sm:self-auto" onClick={() => { setReference(""); onChange(emptyFilters); }} type="button" variant="ghost"><XIcon aria-hidden="true" /> Limpiar filtros</Button> : null}
  </div>;
}
