"use client";

import { useEffect, useState, type ReactNode } from "react";
import { listActivityEntries } from "@/app/actions/activities";
import { CollectionPagination } from "@/components/product/collection-pagination";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

type Result = Extract<Awaited<ReturnType<typeof listActivityEntries>>, { success: true }>;

export function ActivityEntries<K extends "comments" | "audit">({ activityId, kind, label, empty, children }: {
  activityId: string;
  kind: K;
  label: string;
  empty: ReactNode;
  children: (entries: Result[K]) => ReactNode;
}) {
  const [request, setRequest] = useState({ page: 1, attempt: 0 });
  const [state, setState] = useState<{ request: typeof request; result: Result | null } | null>(null);
  const result = state?.result;
  const pending = state?.request !== request;

  useEffect(() => {
    let current = true;
    const finish = (result: Result | null) => { if (current) setState({ request, result }); };
    void listActivityEntries(activityId, kind, request.page).then(
      (value) => finish(value.success ? value : null), () => finish(null),
    );
    return () => { current = false; };
  }, [activityId, kind, request]);

  function navigate(page: number) {
    setRequest((previous) => ({ page, attempt: previous.attempt + 1 }));
  }

  const pageCount = result ? Math.ceil(result.total / result.pageSize) : 0;
  const pagination = result && pageCount > 1 ? <CollectionPagination
    label={label} page={result.page} pageSize={result.pageSize} total={result.total} pageCount={pageCount}
    canNext={result.page < pageCount} pending={pending} onPrevious={() => navigate(result.page - 1)}
    onNext={() => navigate(result.page + 1)} onPage={navigate} /> : null;

  return <div aria-busy={pending}>
    {pagination}
    {result ? result.total ? children(result[kind]) : empty : pending ? (
      <div role="status" aria-label="Cargando resultados" className="space-y-2"><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div>
    ) : <p role="alert" className="text-sm text-destructive">
      No se pudieron cargar los resultados. <Button type="button" size="sm" variant="ghost" onClick={() => navigate(request.page)}>Reintentar</Button>
    </p>}
    {pagination}
  </div>;
}
