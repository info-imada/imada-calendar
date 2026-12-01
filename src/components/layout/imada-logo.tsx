import Image from "next/image";

import { IMADA_BRAND, IMADA_LOGOS, IMADA_LOGO_SIZE } from "@/lib/brand/imada";
import { cn } from "@/lib/utils";

const sizes = {
  compact: { className: "w-12", imageSizes: "48px" },
  mobile: { className: "w-16", imageSizes: "64px" },
  sidebar: { className: "w-full max-w-28", imageSizes: "112px" },
  drawer: { className: "w-22", imageSizes: "88px" },
  auth: { className: "w-28 sm:w-36", imageSizes: "(min-width: 640px) 144px, 112px" },
} as const;

export function ImadaLogo({ size, decorative = false, className }: {
  size: keyof typeof sizes;
  decorative?: boolean;
  className?: string;
}) {
  const { className: width, imageSizes } = sizes[size];
  return (
    <span
      aria-label={decorative ? undefined : IMADA_BRAND.logoAlt}
      className={cn("block max-w-full shrink-0", width, className)}
      data-imada-logo
      role={decorative ? undefined : "img"}
    >
      {Object.entries(IMADA_LOGOS).map(([theme, logo]) => (
        <Image
          alt=""
          className="h-auto w-full"
          data-logo-theme={theme}
          key={theme}
          loading="eager"
          sizes={imageSizes}
          src={logo.path}
          {...IMADA_LOGO_SIZE}
        />
      ))}
    </span>
  );
}
