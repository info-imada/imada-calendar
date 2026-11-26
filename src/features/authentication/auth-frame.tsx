import type { ReactNode } from "react";

import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";

export function AuthFrame({ children, description, title }: { children: ReactNode; description: string; title: string }) {
  return (
    <main className="relative grid min-h-dvh place-items-center overflow-x-hidden bg-background px-4 py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-6">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-48 bg-[radial-gradient(circle_at_top,rgb(var(--brand-rgb)/0.08),transparent_70%)]" />
      <Card className="relative w-full max-w-sm border-border-strong shadow-card">
        <CardHeader className="gap-0 px-5 pt-5 sm:px-6 sm:pt-6">
          <div className="flex items-center gap-3 border-b border-border-subtle pb-4">
            <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary font-display text-sm font-semibold text-primary-foreground">I</span>
            <div className="min-w-0 leading-tight">
              <p className="font-display text-sm font-semibold tracking-wide">IMADA</p>
              <p className="text-xs text-muted-foreground">Calendar</p>
            </div>
          </div>
          <div className="space-y-1 pt-4">
            <h1 className="font-display text-xl font-semibold leading-tight">{title}</h1>
            <CardDescription className="leading-5">{description}</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="px-5 pb-5 sm:px-6 sm:pb-6">{children}</CardContent>
      </Card>
    </main>
  );
}
