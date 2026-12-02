"use client";

import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PlayCircleIcon } from "lucide-react";

import { loadWorkLogWorkspace } from "@/app/actions/work-log-workspace";
import { ConfirmActionDialog, ResponsiveSheet } from "@/components/product/forms";
import { Button } from "@/components/ui/button";
import dynamic from "next/dynamic";
import type { WorkLogWorkspaceModel } from "./work-log-types";

const WorkLogForm = dynamic(() => import("./work-log-form").then((module) => module.WorkLogForm), {
  loading: () => <p role="status">Cargando formulario…</p>,
});

const WorkLogAction = createContext<((activityId?: string, restore?: () => void) => void) | null>(null);

export function useQuickWorkLog() {
  return useContext(WorkLogAction);
}

export function QuickWorkLogButton({ labeled = false }: { labeled?: boolean }) {
  const open = useQuickWorkLog();
  if (!open) return null;
  const button = (
    <Button variant="ghost" size={labeled ? "sm" : "icon"} className={labeled ? "min-h-11 gap-1.5 px-2" : undefined} aria-label="Registrar o continuar jornada" onClick={() => open()}>
      <PlayCircleIcon aria-hidden="true" />
      {labeled && <span>Registrar</span>}
    </Button>
  );
  return labeled ? button : <Tooltip><TooltipTrigger render={button} /><TooltipContent>Registrar o continuar jornada</TooltipContent></Tooltip>;
}

export function QuickWorkLogProvider({ children, enabled }: { children: ReactNode; enabled: boolean }) {
  const generation = useRef(0);
  const [request, setRequest] = useState<{ activityId?: string; restore?: () => void } | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [workspace, setWorkspace] = useState<WorkLogWorkspaceModel | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [confirmClose, setConfirmClose] = useState(false);

  async function refresh(activityId?: string) {
    const current = ++generation.current;
    try {
      const next = await loadWorkLogWorkspace(activityId);
      if (current !== generation.current) return;
      setWorkspace(next);
      setStatus("ready");
    } catch {
      if (current === generation.current) setStatus("error");
    }
  }

  function open(activityId?: string, restore?: () => void) {
    setRequest({ activityId, restore });
    setIsOpen(true);
    setWorkspace(null);
    setStatus("loading");
    void refresh(activityId);
  }

  return <WorkLogAction.Provider value={enabled ? open : null}>
    {children}
    {request && <ResponsiveSheet presentation="editor" open={isOpen} title="Registro de tarea" onOpenChangeComplete={(visible) => {
      if (visible) return;
      generation.current += 1;
      setRequest(null);
      request.restore?.();
    }} onOpenChange={(next) => {
      if (next) return;
      if (workspace?.activeWorkLog) setConfirmClose(true);
      else setIsOpen(false);
    }}>
      <div className="min-h-0 flex-1 overflow-y-auto p-4 pb-[calc(7rem+env(safe-area-inset-bottom))] sm:p-6 sm:pb-28">
        {status === "loading" ? <p role="status">Cargando jornada…</p>
          : status === "error" ? <p role="alert">No se pudo consultar la jornada.</p>
          : workspace ? <WorkLogForm contextual workspace={workspace} initialActivityId={request.activityId} onRefresh={() => refresh(request.activityId)} />
          : <p role="status">Tu cuenta no dispone de una jornada activa ni de un territorio habilitado para iniciar.</p>}
      </div>
    </ResponsiveSheet>}
    <ConfirmActionDialog open={confirmClose} onOpenChange={setConfirmClose}
      title="Cerrar registro" description="La jornada seguirá disponible. Guarda el borrador antes de cerrar si quieres conservar los cambios pendientes."
      confirmLabel="Cerrar registro" onConfirm={() => { setConfirmClose(false); setIsOpen(false); }} />
  </WorkLogAction.Provider>;
}
