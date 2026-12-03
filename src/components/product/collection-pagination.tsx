"use client";

import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

type CollectionPaginationProps = {
  label: string;
  page: number;
  pageCount?: number;
  pageSize?: number;
  total?: number;
  visibleCount?: number;
  noun?: string;
  canPrevious?: boolean;
  canNext: boolean;
  pending?: boolean;
  compact?: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onPage?: (page: number) => void;
};

const number = new Intl.NumberFormat("es");

export function CollectionPagination({
  label, page, pageCount, pageSize, total, visibleCount, noun = "resultados",
  canPrevious = page > 1, canNext, pending = false, compact = false, onPrevious, onNext, onPage,
}: CollectionPaginationProps) {
  const pages = pageCount && onPage
    ? [...new Set([1, page - 1, page, page + 1, pageCount].filter(value => value >= 1 && value <= pageCount))]
    : [];
  const start = pageSize ? (page - 1) * pageSize : 0;
  const shown = visibleCount ?? (pageSize && total !== undefined ? Math.min(pageSize, total - start) : 0);
  const range = shown > 0 && pageSize && total !== undefined && start + shown <= total
    ? `${number.format(start + 1)}–${number.format(start + shown)} de `
    : "";

  return (
    <nav aria-label={label} aria-busy={pending} className={`flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 ${compact ? "py-1" : "py-2"}`}>
      {total !== undefined && (
        <span className="text-xs tabular-nums text-muted-foreground sm:text-sm">{range}{number.format(total)} {noun}</span>
      )}
      <ul className="ml-auto flex min-w-0 flex-wrap items-center gap-1">
        <li>
          <Button aria-label="Página anterior" disabled={pending || !canPrevious} onClick={onPrevious} type="button" variant="ghost" className="min-h-11 min-w-11 px-2.5 lg:min-h-9 lg:min-w-9">
            <ChevronLeftIcon aria-hidden="true" /><span className="hidden lg:inline">Anterior</span>
          </Button>
        </li>
        {pages.map((value, index) => (
          <li className="hidden items-center gap-1 sm:flex" key={value}>
            {index > 0 && value > pages[index - 1] + 1 && <span aria-hidden className="px-1">…</span>}
            <Button aria-label={`Página ${value}`} aria-current={value === page ? "page" : undefined} disabled={pending} onClick={() => onPage?.(value)} variant={value === page ? "secondary" : "ghost"} size="icon" type="button">{value}</Button>
          </li>
        ))}
        <li className={pages.length ? "px-2 text-sm tabular-nums sm:hidden" : "px-2 text-sm tabular-nums"} aria-live="polite">
          Página {page}{pageCount ? ` de ${pageCount}` : ""}
        </li>
        <li>
          <Button aria-label="Página siguiente" disabled={pending || !canNext} onClick={onNext} type="button" variant="ghost" className="min-h-11 min-w-11 px-2.5 lg:min-h-9 lg:min-w-9">
            <span className="hidden lg:inline">Siguiente</span><ChevronRightIcon aria-hidden="true" />
          </Button>
        </li>
      </ul>
    </nav>
  );
}
