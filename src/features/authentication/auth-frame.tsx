import type { ReactNode } from "react";
import { ImadaLogo } from "@/components/layout/imada-logo";

export function AuthFrame({ children, description, title }: { children: ReactNode; description?: string; title: string }) {
  return (
    <main className="flex min-h-svh min-w-0 flex-col items-center bg-background px-5 pt-[max(1.75rem,env(safe-area-inset-top))] pb-[max(1.75rem,env(safe-area-inset-bottom))] sm:pt-[clamp(2.5rem,10svh,6rem)]">
      <section aria-labelledby="auth-title" className="w-full min-w-0 max-w-[25rem]">
        <header className="mb-4 text-center sm:mb-6">
          <ImadaLogo className="mx-auto" size="auth" />
          <h1 id="auth-title" className="mt-4 font-display text-[1.75rem] leading-tight font-bold tracking-tight text-balance sm:mt-6 sm:text-4xl">{title}</h1>
          {description && <p className="mt-2 max-w-prose text-sm leading-6 text-muted-foreground sm:text-base">{description}</p>}
        </header>
        <div className="space-y-4 [&_input:not([type=hidden])]:min-h-11 [&_input:not([type=hidden])]:text-base">
          {children}
        </div>
      </section>
    </main>
  );
}
