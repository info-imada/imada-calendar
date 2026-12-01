"use client";

import { useState } from "react";
import { ClipboardCheckIcon, HistoryIcon } from "lucide-react";

import { PageContainer, PageHeader } from "@/components/product/page";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { WorkLogHistoryModel, WorkLogWorkspaceModel } from "@/features/work-logs/work-log-types";
import { WorkLogForm } from "@/features/work-logs/work-log-form";
import { WorkLogHistory } from "@/features/work-logs/work-log-history";
import type { WorkLogFilterState } from "@/features/work-logs/work-log-filters";

export function WorkLogPage({ workspace, history, initialActivityId, initialWorkLogId, initialHistoryId, initialFilters, openHistory }: { workspace: WorkLogWorkspaceModel; history: WorkLogHistoryModel; initialActivityId?: string; initialWorkLogId?: string; initialHistoryId?: string; initialFilters: WorkLogFilterState; openHistory?: boolean }) {
  const requestedHistory = initialHistoryId ?? initialWorkLogId ??
    (openHistory || Object.values(initialFilters).some(Boolean) ? "history" : null);
  const [previousRequest, setPreviousRequest] = useState(requestedHistory);
  const [tab, setTab] = useState(requestedHistory ? "history" : "register");
  if (requestedHistory !== previousRequest) {
    setPreviousRequest(requestedHistory);
    if (requestedHistory) setTab("history");
  }
  return <PageContainer className="workspace-page w-full"><PageHeader title="Registro de tarea" density="compact" /><Tabs className="min-w-0" value={tab} onValueChange={setTab}><TabsList variant="line" className="grid h-auto w-full grid-cols-2 border-b sm:w-fit"><TabsTrigger value="register"><ClipboardCheckIcon /> Registrar</TabsTrigger><TabsTrigger value="history"><HistoryIcon /> Historial</TabsTrigger></TabsList><TabsContent className="mt-4 min-w-0" keepMounted value="register"><WorkLogForm initialActivityId={initialActivityId} initialWorkLogId={initialWorkLogId} workspace={workspace} /></TabsContent><TabsContent className="mt-4 min-w-0" value="history"><WorkLogHistory initialFilters={initialFilters} initialHistoryId={initialHistoryId} initialWorkLogId={initialWorkLogId} model={history} /></TabsContent></Tabs></PageContainer>;
}
