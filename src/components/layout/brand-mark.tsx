import Image from "next/image";

import { cn } from "@/lib/utils";

/** Displays the original corporate artwork without its surrounding JPEG margins. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span className={cn("imada-brandplate shrink-0 rounded-md", className)}>
      <Image alt="IMADA" src="/imada-logo.jpg" width={256} height={256} loading="eager" />
    </span>
  );
}
