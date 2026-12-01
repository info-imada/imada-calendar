import type { ReactNode } from "react";
import { ImadaLogo } from "@/components/layout/imada-logo";

export function AuthFrame({ children, description, title }: { children: ReactNode; description?: string; title: string }) {
  return (
    <main className="flex min-h-dvh min-w-0 flex-col items-center bg-background px-5 pt-[max(1.75rem,env(safe-area-inset-top))] pb-[max(1.75rem,env(safe-area-inset-bottom))] sm:pt-[clamp(3rem,12vh,7rem)]">
      <section aria-labelledby="auth-title" className="w-full min-w-0 max-w-[28rem]">
        <header className="mb-7 text-center sm:mb-9">
          <ImadaLogo className="mx-auto" size="auth" />
          <h1 id="auth-title" className="mt-6 font-display text-[1.875rem] leading-tight font-bold tracking-tight text-balance sm:text-4xl">{title}</h1>
          {description && <p className="mt-2 max-w-prose text-sm leading-6 text-muted-foreground sm:text-base">{description}</p>}
        </header>
        <div className="space-y-5 [&_input:not([type=hidden])]:min-h-11 [&_input:not([type=hidden])]:text-base">
          {children}
        </div>
      </section>
    </main>
  );
}
