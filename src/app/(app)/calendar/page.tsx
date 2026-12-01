import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { CalendarWorkspace } from "@/features/calendar/calendar-workspace";
import { getActivityWorkspaceModel } from "@/lib/activities/read-model";
import { getEffectivePermissions } from "@/lib/permissions";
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
  const { activityId, view } = await searchParams;
  const requestedId = typeof activityId === "string" && /^c[a-z0-9]{1,64}$/i.test(activityId) ? activityId : undefined;
  const model = await getActivityWorkspaceModel(currentUser.id, requestedId);
  const requestedActivity = model.activities.find(({ id }) => id === requestedId);
  const initialActivityId = requestedActivity &&
    (await getEffectivePermissions(currentUser.id, { countryId: requestedActivity.country.id, teamId: requestedActivity.team?.id })).can("activity:read")
    ? requestedActivity.id : undefined;
  const initialMode = calendarModes.find((mode) => mode === view) ?? "agenda";
  return (
    <CalendarWorkspace
      initialActivityId={initialActivityId}
      initialDate={new Date().toISOString()}
      initialMode={initialMode}
      model={model}
    />
  );
}
