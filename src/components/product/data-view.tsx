import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export function ResponsiveDataView({
  className,
  desktop,
  mobile,
  tablet,
}: {
  className?: string;
  desktop: ReactNode;
  mobile: ReactNode;
  tablet?: ReactNode;
}) {
  if (tablet) {
    return (
      <div className={cn("min-w-0", className)}>
        <div className="hidden min-[1280px]:block" data-testid="desktop-data-view">{desktop}</div>
        <div className="hidden min-[768px]:max-[1279px]:block" data-testid="tablet-data-view">{tablet}</div>
        <div className="min-[768px]:hidden" data-testid="mobile-data-view">{mobile}</div>
      </div>
    );
  }

  return (
    <div className={cn("min-w-0", className)}>
      <div className="hidden min-[1280px]:block" data-testid="desktop-data-view">{desktop}</div>
      <div className="min-[1280px]:hidden" data-testid="mobile-data-view">{mobile}</div>
    </div>
  );
}
