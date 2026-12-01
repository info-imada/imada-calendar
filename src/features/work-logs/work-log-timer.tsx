"use client";

import { Clock3Icon, RotateCcwIcon } from "lucide-react";
import { useEffect, useState } from "react";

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
  allowReset = true,
  onReset,
}: {
  startedAt: string;
  serverNow: string;
  startResetUsedAt: string | null;
  disabled: boolean;
  allowReset?: boolean;
  onReset: () => void;
}) {
  const [clientReference] = useState(() => Date.now());
  const [tick, setTick] = useState(() => Date.now());
  const [serverReference] = useState(() => new Date(serverNow).getTime());
  const startedAtTime = new Date(startedAt).getTime();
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

  return (
    <div className="space-y-3 py-2">
      <div>
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><Clock3Icon aria-hidden="true" className="size-4" /> Tiempo transcurrido</p>
        <output aria-label="Tiempo transcurrido" aria-live="off" className="mt-1 block font-mono text-3xl font-semibold tabular-nums tracking-tight sm:text-4xl">{formatDuration(elapsed)}</output>
      </div>
      {allowReset && <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline">{startResetUsedAt ? "Reinicio ya utilizado" : canReset ? `Reinicio disponible · ${formatDuration(resetRemaining)}` : "El plazo para reiniciar venció"}</Badge>
        {canReset && <Button disabled={disabled} onClick={onReset} size="sm" type="button" variant="ghost"><RotateCcwIcon /> Reiniciar inicio</Button>}
      </div>}
    </div>
  );
}

export { formatDuration };
