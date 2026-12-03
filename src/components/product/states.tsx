import type { ReactNode } from "react";
import { AlertTriangleIcon, InboxIcon } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

type StateProps = {
  action?: ReactNode;
  className?: string;
  description: string;
  icon?: ReactNode;
  title: string;
};

export function EmptyState({ action, className, description, icon, title }: StateProps) {
  return (
    <div className={cn("flex min-w-0 flex-col items-start rounded-lg bg-muted/55 px-4 py-5 text-left sm:flex-row sm:gap-3", className)}>
      <span className="mb-2 grid size-8 shrink-0 place-items-center rounded-md bg-card text-muted-foreground sm:mb-0 [&_svg]:size-4">
        {icon ?? <InboxIcon aria-hidden="true" />}
      </span>
      <div className="min-w-0">
        <h2 className="font-display text-sm font-semibold">{title}</h2>
        <p className="mt-0.5 max-w-prose text-sm leading-5 text-muted-foreground">{description}</p>
        {action ? <div className="mt-2">{action}</div> : null}
      </div>
    </div>
  );
}

export function ErrorState({ action, className, description, icon, title }: StateProps) {
  return (
    <Alert className={className} variant="destructive">
      {icon ?? <AlertTriangleIcon aria-hidden="true" />}
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        <p>{description}</p>
        {action ? <div className="mt-3">{action}</div> : null}
      </AlertDescription>
    </Alert>
  );
}

export function LoadingState({ className, label = "Cargando" }: { className?: string; label?: string }) {
  return (
    <div aria-label={label} className={cn("space-y-3", className)} role="status">
      <span className="sr-only">{label}</span>
      <Skeleton className="h-10 w-full rounded-xl" />
      <Skeleton className="h-16 w-full rounded-xl" />
      <Skeleton className="h-16 w-full rounded-xl" />
    </div>
  );
}
