import Image from "next/image";
import type { ReactNode } from "react";

import { ThemeToggle } from "@/components/providers/theme-toggle";
import { TooltipProvider } from "@/components/ui/tooltip";

export function AuthFrame({ children, description, title }: { children: ReactNode; description: string; title: string }) {
  return (
    <main className="flex min-h-dvh min-w-0 flex-col bg-background px-3.5 py-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-6">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 pb-6">
        <div className="flex items-center gap-2.5">
          <Image src="/imada-logo.jpg" alt="IMADA" width={48} height={48} className="rounded-md" />
          <span className="text-sm font-medium">Registro de tarea</span>
        </div>
        <TooltipProvider><ThemeToggle /></TooltipProvider>
      </header>
      <div className="my-auto flex w-full min-w-0 flex-col items-center py-3 sm:py-8">
        <section aria-labelledby="auth-title" className="w-full max-w-[27rem] sm:rounded-xl sm:border sm:border-border-subtle sm:bg-card sm:p-8">
          <header className="mb-6 space-y-2">
            <h1 id="auth-title" className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
            <p className="text-sm leading-6 text-muted-foreground">{description}</p>
          </header>
          {children}
        </section>
      </div>
    </main>
  );
}
