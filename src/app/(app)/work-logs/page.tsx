import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { WorkLogPage } from "@/features/work-logs/work-log-page";
import type { WorkLogFilterState } from "@/features/work-logs/work-log-filters";
import { getCurrentUser } from "@/lib/auth";
import { hasImadaCredentialAuthority } from "@/lib/credential-authority/policy";
import { getWorkLogHistoryModel, getWorkLogWorkspaceModel } from "@/lib/work-logs/read-model";
import type { WorkLogSource } from "@/features/work-logs/work-log-types";

type WorkLogPageParams = { activity?: string; workLog?: string; record?: string; dateFrom?: string; dateTo?: string; reference?: string; status?: WorkLogFilterState["status"]; page?: string; after?: string; before?: string; tab?: string };

function recordReference(value?: string): { source: WorkLogSource; id: string; historyId: string } | undefined {
  const match = value?.match(/^(calendar|control_horario):(.+)$/);
  if (!match) return undefined;
  const source = match[1] === "calendar" ? "CALENDAR" : "CONTROL_HORARIO";
  const id = match[2];
  if ((source === "CALENDAR" && !/^c[a-z0-9]+$/i.test(id)) || (source === "CONTROL_HORARIO" && !/^\d+$/.test(id))) return undefined;
  return { source, id, historyId: `${match[1]}:${id}` };
}

function dateFilter(value?: string) {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00.000Z`) : undefined;
}

function statusFilter(value?: string): WorkLogFilterState["status"] {
  return value && ["IN_PROGRESS", "COMPLETION_PENDING", "COMPLETED", "CANCELLED"].includes(value)
    ? value as WorkLogFilterState["status"]
    : "";
}

export default async function WorkLogsPage({ searchParams }: { searchParams?: Promise<WorkLogPageParams> }) {
  const user = await getCurrentUser();
  if (!user) return <AccessDenied />;
  const params = searchParams ? await searchParams : {};
  const highlightedRecord = recordReference(params.record);
  const filters: WorkLogFilterState = { dateFrom: params.dateFrom ?? "", dateTo: params.dateTo ?? "", reference: params.reference ?? "", status: statusFilter(params.status) };
  // Let the route error boundary distinguish an unavailable data source from
  // an actual permission denial; neither condition should be disguised.
  const workspace = await getWorkLogWorkspaceModel(user.id, { initialActivityId: params.activity });
  const canReadLegacyHistory = Boolean(user.legacyIdentity);
  if (!workspace.capabilities.canRead && !workspace.capabilities.canCreate && !workspace.capabilities.canUpdate && !canReadLegacyHistory) return <AccessDenied />;
  const history = workspace.capabilities.canRead || canReadLegacyHistory
    ? await getWorkLogHistoryModel(user.id, { dateFrom: dateFilter(filters.dateFrom), dateTo: dateFilter(filters.dateTo), reference: filters.reference || undefined, status: filters.status || undefined }, { allowUnavailableLegacyHistory: hasImadaCredentialAuthority(user), highlightedWorkLogId: highlightedRecord ? undefined : params.workLog, highlightedRecord, pageSize: 20, page: Number(params.page) || 1, after: params.after, before: params.before })
    : { items: [], page: 1, pageSize: 20, total: 0, hasNextPage: false, highlightedWorkLogId: null, highlightedHistoryId: null };
  return <WorkLogPage openHistory={params.tab === "history" || Boolean(params.after || params.before)} history={history} initialActivityId={params.activity} initialFilters={filters} initialHistoryId={highlightedRecord?.historyId} initialWorkLogId={params.workLog} workspace={workspace} />;
}

function AccessDenied() {
  return <main className="page-shell"><Alert><AlertTitle>Acceso restringido</AlertTitle><AlertDescription>No tienes permisos efectivos para consultar el Registro de tarea.</AlertDescription></Alert></main>;
}
