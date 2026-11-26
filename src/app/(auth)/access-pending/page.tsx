import { redirect } from "next/navigation";

import { AuthFrame } from "@/features/authentication/auth-frame";
import { getAuthenticationState } from "@/lib/auth";
import { authenticationMessages } from "@/messages/common";
import { SignOutButton } from "@/features/authentication/sign-out-button";

export default async function AccessPendingPage() {
  const state = await getAuthenticationState();
  if (!state || state.accessDecision === "DENIED") redirect("/login");
  if (state.accessDecision === "ACTIVE") {
    if (state.mustChangePassword) redirect("/change-password");
    redirect("/calendar");
  }

  return <AuthFrame description="Tu acceso aún no está habilitado. Comunícate con Administración para confirmar tu rol y alcance." title={authenticationMessages.pending.title}><SignOutButton /></AuthFrame>;
}
