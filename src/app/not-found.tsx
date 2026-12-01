import Link from "next/link";
import { ArrowLeftIcon, CalendarDaysIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ImadaLogo } from "@/components/layout/imada-logo";

export default function NotFound() {
  return (
    <main className="grid min-h-svh place-items-center bg-background px-4 py-8">
      <section className="w-full max-w-md space-y-4">
        <ImadaLogo size="drawer" />
        <p className="label-overline">404</p>
        <h1 className="page-heading-compact">No encontramos esta página</h1>
        <p className="text-sm leading-6 text-muted-foreground">El enlace puede haber cambiado. Vuelve al calendario para continuar con tus actividades.</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button render={<Link href="/calendar" />}><CalendarDaysIcon aria-hidden="true" /> Ir al calendario</Button>
          <Button render={<Link href="/work-logs" />} variant="outline"><ArrowLeftIcon aria-hidden="true" /> Registro de tarea</Button>
        </div>
      </section>
    </main>
  );
}
