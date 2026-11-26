import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export function MobileActionBar({
  className,
  label = "Acciones",
  primary,
  secondary,
}: {
  className?: string;
  label?: string;
  primary: ReactNode;
  secondary?: ReactNode;
}) {
  return (
    <div
      aria-label={label}
      className={cn("sticky bottom-0 z-20 -mx-4 flex items-center gap-2 border-t border-border bg-background/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur min-[768px]:hidden", className)}
      role="group"
      data-slot="mobile-action-bar"
    >
      {secondary ? <div className="shrink-0">{secondary}</div> : null}
      <div className="min-w-0 flex-1 [&>*]:w-full">{primary}</div>
    </div>
  );
}
