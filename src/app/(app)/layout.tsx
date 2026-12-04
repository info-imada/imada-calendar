import type { ReactNode } from "react";
import { redirect } from "next/navigation";

import { AppShell } from "@/components/layout/app-shell";
import { getAuthenticationState, getCurrentUser } from "@/lib/auth";
import { getNotificationInbox } from "@/lib/notifications/in-app-notifications";
import {
  canAccessPermissionAnywhere,
  canAccessUserAdministration,
  requireAdministrationAccess,
} from "@/lib/permissions";
import { getPrisma } from "@/lib/prisma";

export default async function AuthenticatedAppLayout({
  children,
}: {
  children: ReactNode;
}) {
  const user = await getCurrentUser();
  if (!user) {
    const authenticationState = await getAuthenticationState();
    if (authenticationState?.accessDecision === "PENDING")
      redirect("/access-pending");
    if (
      authenticationState?.accessDecision === "ACTIVE" &&
      authenticationState.mustChangePassword
    )
      redirect("/change-password");
    redirect("/login");
  }

  const [
    canAccessCatalog,
    canAccessUsers,
    canAccessCalendar,
    canAccessWorkLogs,
    canQuickWorkLog,
    notificationInbox,
  ] = await Promise.all([
    requireAdministrationAccess(user.id)
      .then(() => true)
      .catch(() => false),
    canAccessUserAdministration(user.id),
    canAccessPermissionAnywhere(user.id, "activity:read"),
    user.legacyIdentity
      ? Promise.resolve(true)
      : Promise.all([
          canAccessPermissionAnywhere(user.id, "worklog:read"),
          canAccessPermissionAnywhere(user.id, "worklog:create"),
          canAccessPermissionAnywhere(user.id, "worklog:update"),
        ]).then((permissions) => permissions.some(Boolean)),
    canAccessPermissionAnywhere(user.id, "worklog:create"),
    getNotificationInbox(getPrisma(), user.id).catch(() => ({
      unreadCount: 0,
      items: [],
      unavailable: true,
    })),
  ]);

  return (
    <AppShell
      canAccessAdministration={canAccessCatalog || canAccessUsers}
      canAccessCalendar={canAccessCalendar}
      canAccessWorkLogs={canAccessWorkLogs}
      canQuickWorkLog={canQuickWorkLog}
      notificationInbox={notificationInbox}
      user={{ email: user.email, name: user.name, timezone: user.timezone }}
    >
      {children}
    </AppShell>
  );
}
