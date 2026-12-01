import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <section aria-label="Cargando datos" role="status" className="workspace-page space-y-5">
      <Skeleton className="h-8 w-48 max-w-full" />
      <div className="flex flex-wrap gap-3"><Skeleton className="h-10 w-56 max-w-full" /><Skeleton className="h-10 w-24" /></div>
      <div className="divide-y border-y">{Array.from({ length: 5 }, (_, index) => <div key={index} className="flex items-center gap-4 py-4"><Skeleton className="size-9 shrink-0 rounded-full" /><Skeleton className="h-5 w-48 max-w-full" /><Skeleton className="ml-auto hidden h-5 w-28 sm:block" /></div>)}</div>
    </section>
  );
}
