import { redirect } from "next/navigation";

import { AuthFrame } from "@/features/authentication/auth-frame";
import { ChangePasswordForm } from "@/features/authentication/change-password-form";
import { SignOutButton } from "@/features/authentication/sign-out-button";
import { historicalPasswordWritesEnabled } from "@/lib/legacy-control-horario/password-management";
import { getAuthenticationState } from "@/lib/auth";
import { authenticationMessages } from "@/messages/common";

export default async function ChangePasswordPage() {
  const state = await getAuthenticationState();
  if (!state || state.accessDecision === "DENIED") redirect("/login");
  if (state.accessDecision === "PENDING") redirect("/access-pending");

  if (state.passwordManagedExternally && !historicalPasswordWritesEnabled()) {
    return (
      <AuthFrame title="Contraseña pendiente de migración" description="Solicita a Administración que habilite las credenciales de IMADA para tu cuenta.">
        <SignOutButton />
      </AuthFrame>
    );
  }

  return <AuthFrame description={authenticationMessages.changePassword.description} title={authenticationMessages.changePassword.title}><ChangePasswordForm historical={state.passwordManagedExternally} mustChange={state.mustChangePassword} /></AuthFrame>;
}
