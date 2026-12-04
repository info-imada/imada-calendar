import { redirect } from "next/navigation";
import { getAuthenticationState, getCurrentUser } from "@/lib/auth";
import {
  canAccessPermissionAnywhere,
  canAccessUserAdministration,
  requireAdministrationAccess,
} from "@/lib/permissions";

export default async function HomePage() {
  const user = await getCurrentUser();
  if (!user) {
    const state = await getAuthenticationState();
    if (state?.accessDecision === "PENDING") redirect("/access-pending");
    if (state?.mustChangePassword) redirect("/change-password");
    redirect("/login");
  }
  if (await canAccessPermissionAnywhere(user.id, "activity:read"))
    redirect("/calendar");
  if (
    user.legacyIdentity ||
    (await canAccessPermissionAnywhere(user.id, "worklog:create")) ||
    (await canAccessPermissionAnywhere(user.id, "worklog:read"))
  )
    redirect("/work-logs");
  if (
    (await canAccessUserAdministration(user.id)) ||
    (await requireAdministrationAccess(user.id).then(
      () => true,
      () => false,
    ))
  )
    redirect("/settings");
  redirect("/calendar");
}
