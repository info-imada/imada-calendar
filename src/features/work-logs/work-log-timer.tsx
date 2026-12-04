"use client";

import { Clock3Icon, RotateCcwIcon } from "lucide-react";
import { useEffect, useState } from "react";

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
    <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
      <div className="flex items-center gap-2 text-sm">
        <Clock3Icon aria-hidden="true" className="size-4 text-muted-foreground" />
        <output aria-label="Tiempo transcurrido" aria-live="off" className="font-mono text-lg font-semibold tabular-nums tracking-tight">{formatDuration(elapsed)}</output>
      </div>
      {allowReset && canReset && <Button aria-label={`Reiniciar inicio, disponible durante ${formatDuration(resetRemaining)}`} disabled={disabled} onClick={onReset} size="sm" type="button" variant="ghost"><RotateCcwIcon /> Reiniciar inicio <span aria-hidden="true" className="font-mono text-xs text-muted-foreground">{formatDuration(resetRemaining)}</span></Button>}
    </div>
  );
}

export { formatDuration };
