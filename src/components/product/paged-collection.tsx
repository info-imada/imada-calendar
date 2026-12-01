"use client";

import { useState, type ReactNode } from "react";
import { CollectionPagination } from "./collection-pagination";

export function PagedCollection<T>({ items, label, pageSize = 12, children }: {
  items: readonly T[];
  label: string;
  pageSize?: number;
  children: (visible: readonly T[]) => ReactNode;
}) {
  const [requestedPage, setPage] = useState(1);
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const page = Math.min(requestedPage, pageCount);
  const pagination = pageCount > 1 ? (
    <CollectionPagination label={label} page={page} pageCount={pageCount} total={items.length} pageSize={pageSize}
      canNext={page < pageCount} onPrevious={() => setPage(page - 1)}
      onNext={() => setPage(page + 1)} onPage={setPage} />
  ) : null;
  return <>{pagination}{children(items.slice((page - 1) * pageSize, page * pageSize))}{pagination}</>;
}
