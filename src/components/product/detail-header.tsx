import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export function DetailHeader({
  actions,
  className,
  description,
  eyebrow,
  meta,
  title,
}: {
  actions?: ReactNode;
  className?: string;
  description?: ReactNode;
  eyebrow?: ReactNode;
  meta?: ReactNode;
  title: string;
}) {
  return (
    <header className={cn("flex min-w-0 flex-col gap-3 border-b border-border-subtle pb-4 sm:flex-row sm:items-start sm:justify-between", className)} data-slot="detail-header">
      <div className="min-w-0">
        {eyebrow ? <p className="label-overline mb-1">{eyebrow}</p> : null}
        <h2 className="font-display text-xl font-semibold tracking-tight text-balance">{title}</h2>
        {description ? <p className="mt-1 text-sm leading-5 text-muted-foreground">{description}</p> : null}
        {meta ? <div className="mt-2 flex flex-wrap items-center gap-2">{meta}</div> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function MetadataRow({
  className,
  items,
}: {
  className?: string;
  items: Array<{ label: string; value: ReactNode }>;
}) {
  return (
    <dl className={cn("grid min-w-0 grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2", className)} data-slot="metadata-row">
      {items.map((item) => (
        <div className="min-w-0" key={item.label}>
          <dt className="text-xs text-muted-foreground">{item.label}</dt>
          <dd className="mt-1 min-w-0 wrap-anywhere text-sm font-medium">{item.value ?? "Sin información"}</dd>
        </div>
      ))}
    </dl>
  );
}
