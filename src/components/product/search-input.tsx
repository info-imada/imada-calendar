import type { ComponentProps, ReactNode } from "react";
import { SearchIcon } from "lucide-react";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export function SearchInput({ className, action, ...props }: ComponentProps<typeof Input> & { action?: ReactNode }) {
  return (
    <div className={cn("relative min-w-0", className)} data-slot="search-input">
      {!action && <SearchIcon aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />}
      <Input {...props} className={cn("h-11 xl:h-9", action ? "pe-12 xl:pe-10" : "ps-9")} />
      {action && <div className="absolute inset-y-0 end-0.5 flex items-center">{action}</div>}
    </div>
  );
}
