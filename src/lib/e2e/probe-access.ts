import "server-only";

import { getCurrentUser } from "@/lib/auth";
import { requireAdministrationAccess } from "@/lib/permissions";

/**
 * Action probes intentionally invoke real mutations, so a test-only route is
 * not sufficient protection on its own. It additionally requires an active
 * global administrator session before it can expose its test fixture IDs.
 */
export async function canAccessE2EActionProbe(e2eModeEnabled: boolean) {
  if (!e2eModeEnabled) return false;

  const user = await getCurrentUser();
  if (!user) return false;

  try {
    await requireAdministrationAccess(user.id);
    return true;
  } catch {
    return false;
  }
}
