"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

export function collectionHref(path: string, values: Record<string, string | number | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  return params.size ? `${path}?${params}` : path;
}

export function useCollectionSearch(serverQuery: string | undefined, pathForSearch: (query: string) => string) {
  const router = useRouter();
  const [lastServerQuery, setLastServerQuery] = useState(serverQuery);
  const [query, setQuery] = useState(serverQuery ?? "");
  const [pending, startNavigation] = useTransition();
  if (serverQuery !== lastServerQuery) {
    setLastServerQuery(serverQuery);
    if (query === (lastServerQuery ?? "")) setQuery(serverQuery ?? "");
  }
  const nextHref = serverQuery !== undefined && query.trim() !== serverQuery ? pathForSearch(query.trim()) : null;
  useEffect(() => {
    if (!nextHref || pending) return;
    const timer = window.setTimeout(() => startNavigation(() => router.replace(nextHref, { scroll: false })), 250);
    return () => window.clearTimeout(timer);
  }, [nextHref, pending, router]);
  return {
    query,
    setQuery,
    pending,
    navigate(href: string) {
      startNavigation(() => router.replace(href, { scroll: false }));
    },
  };
}
