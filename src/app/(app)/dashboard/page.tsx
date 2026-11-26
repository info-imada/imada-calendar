import { redirect } from "next/navigation";

/**
 * Backward-compatible entry point for saved dashboard links.
 * The agenda now lives in the calendar workspace, so there is one activity
 * planning surface instead of two competing modules.
 */
export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ activityId?: string }>;
}) {
  const { activityId } = await searchParams;
  const params = new URLSearchParams({ view: "agenda" });
  if (activityId) params.set("activityId", activityId);
  redirect(`/calendar?${params.toString()}`);
}
