import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { WorkLogPage } from "@/features/work-logs/work-log-page";
import type { WorkLogFilterState } from "@/features/work-logs/work-log-filters";
import { getCurrentUser } from "@/lib/auth";
import { getWorkLogHistoryModel, getWorkLogWorkspaceModel } from "@/lib/work-logs/read-model";

type WorkLogPageParams = { activity?: string; workLog?: string; dateFrom?: string; dateTo?: string; reference?: string; status?: WorkLogFilterState["status"]; page?: string };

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
  const filters: WorkLogFilterState = { dateFrom: params.dateFrom ?? "", dateTo: params.dateTo ?? "", reference: params.reference ?? "", status: statusFilter(params.status) };
  let workspace;
  try {
    workspace = await getWorkLogWorkspaceModel(user.id, { initialActivityId: params.activity });
  } catch {
    return <AccessDenied />;
  }
  const canReadLegacyHistory = Boolean(user.legacyIdentity);
  if (!workspace.capabilities.canRead && !workspace.capabilities.canCreate && !workspace.capabilities.canUpdate && !canReadLegacyHistory) return <AccessDenied />;
  const history = workspace.capabilities.canRead || canReadLegacyHistory
    ? await getWorkLogHistoryModel(user.id, { dateFrom: dateFilter(filters.dateFrom), dateTo: dateFilter(filters.dateTo), reference: filters.reference || undefined, status: filters.status || undefined }, { highlightedWorkLogId: params.workLog, page: Number(params.page) || 1 })
    : { items: [], page: 1, pageSize: 50, total: 0, hasNextPage: false, highlightedWorkLogId: null };
  return <WorkLogPage history={history} initialActivityId={params.activity} initialFilters={filters} initialWorkLogId={params.workLog} workspace={workspace} />;
}

function AccessDenied() {
  return <main className="page-shell"><Alert><AlertTitle>Acceso restringido</AlertTitle><AlertDescription>No tienes permisos efectivos para consultar el Registro de tarea.</AlertDescription></Alert></main>;
}
