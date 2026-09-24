"use client";

import { Clock3Icon, RotateCcwIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const RESET_WINDOW_MS = 2 * 60 * 1000;

function formatDuration(milliseconds: number) {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1_000));
  const hours = Math.floor(totalSeconds / 3_600).toString().padStart(2, "0");
  const minutes = Math.floor((totalSeconds % 3_600) / 60).toString().padStart(2, "0");
  const seconds = (totalSeconds % 60).toString().padStart(2, "0");
  return `${hours}:${minutes}:${seconds}`;
}

export function WorkLogTimer({
  startedAt,
  serverNow,
  startResetUsedAt,
  disabled,
  onReset,
}: {
  startedAt: string;
  serverNow: string;
  startResetUsedAt: string | null;
  disabled: boolean;
  onReset: () => void;
}) {
  const [clientReference] = useState(() => Date.now());
  const [tick, setTick] = useState(() => Date.now());
  const serverReference = useMemo(() => new Date(serverNow).getTime(), [serverNow]);
  const startedAtTime = useMemo(() => new Date(startedAt).getTime(), [startedAt]);
  const correctedNow = serverReference + (tick - clientReference);
  const elapsed = Math.max(0, correctedNow - startedAtTime);
  const resetRemaining = Math.max(0, RESET_WINDOW_MS - elapsed);
  const canReset = !startResetUsedAt && resetRemaining > 0;

  useEffect(() => {
    const refresh = () => setTick(Date.now());
    const interval = window.setInterval(refresh, 1_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  return <div className="flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-muted/30 p-3 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><Clock3Icon className="size-3.5" /> Jornada en curso</p><output aria-label="Tiempo transcurrido" className="mt-1 block font-mono text-2xl font-semibold tabular-nums tracking-tight sm:text-3xl">{formatDuration(elapsed)}</output></div><div className="flex flex-wrap items-center gap-2"><Badge variant="outline">{startResetUsedAt ? "Reinicio ya utilizado" : canReset ? `Reinicio disponible · ${formatDuration(resetRemaining)}` : "El plazo para reiniciar venció"}</Badge>{canReset ? <Button disabled={disabled} onClick={onReset} size="sm" type="button" variant="outline"><RotateCcwIcon /> Reiniciar inicio</Button> : null}</div></div>;
}

export { formatDuration };
