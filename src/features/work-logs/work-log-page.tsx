"use client";

import { ClipboardCheckIcon, HistoryIcon } from "lucide-react";

import { PageContainer, PageHeader } from "@/components/product/page";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { WorkLogHistoryModel, WorkLogWorkspaceModel } from "@/features/work-logs/work-log-types";
import { WorkLogForm } from "@/features/work-logs/work-log-form";
import { WorkLogHistory } from "@/features/work-logs/work-log-history";
import type { WorkLogFilterState } from "@/features/work-logs/work-log-filters";

export function WorkLogPage({ workspace, history, initialActivityId, initialWorkLogId, initialHistoryId, initialFilters }: { workspace: WorkLogWorkspaceModel; history: WorkLogHistoryModel; initialActivityId?: string; initialWorkLogId?: string; initialHistoryId?: string; initialFilters: WorkLogFilterState }) {
  const historyKey = `${initialFilters.dateFrom}:${initialFilters.dateTo}:${initialFilters.reference}:${initialFilters.status}:${history.page}`;
  return <PageContainer className="workspace-page mx-auto w-full max-w-[80rem]"><PageHeader description="Inicia o continúa tu jornada y consulta los registros anteriores." title="Registro de tarea" density="compact" /><Tabs className="min-w-0" defaultValue={initialHistoryId || initialWorkLogId || Object.values(initialFilters).some(Boolean) ? "history" : "register"}><TabsList variant="line" className="grid h-auto w-full grid-cols-2 border-b sm:w-fit"><TabsTrigger value="register"><ClipboardCheckIcon /> Registrar</TabsTrigger><TabsTrigger value="history"><HistoryIcon /> Historial</TabsTrigger></TabsList><TabsContent className="mt-4 min-w-0" keepMounted value="register"><WorkLogForm initialActivityId={initialActivityId} initialWorkLogId={initialWorkLogId} workspace={workspace} /></TabsContent><TabsContent className="mt-4 min-w-0" value="history"><WorkLogHistory initialFilters={initialFilters} initialHistoryId={initialHistoryId} initialWorkLogId={initialWorkLogId} key={historyKey} model={history} /></TabsContent></Tabs></PageContainer>;
}
