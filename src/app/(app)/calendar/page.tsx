import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { CalendarWorkspace } from "@/features/calendar/calendar-workspace";
import { getActivityWorkspaceModel } from "@/lib/activities/read-model";
import { getCurrentUser } from "@/lib/auth";

const calendarModes = ["agenda", "month", "week", "technician"] as const;

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ activityId?: string; view?: string }>;
}) {
  const currentUser = await getCurrentUser();
  if (!currentUser)
    return (
      <section className="page-shell">
        <Alert variant="destructive">
          <AlertTitle>Acceso no disponible</AlertTitle>
          <AlertDescription>
            Tu sesión no tiene permisos para consultar el calendario operativo.
          </AlertDescription>
        </Alert>
      </section>
    );
  const model = await getActivityWorkspaceModel(currentUser.id);
  const { activityId, view } = await searchParams;
  const initialMode = calendarModes.find((mode) => mode === view) ?? "agenda";
  return (
    <CalendarWorkspace
      initialActivityId={activityId}
      initialMode={initialMode}
      model={model}
    />
  );
}
