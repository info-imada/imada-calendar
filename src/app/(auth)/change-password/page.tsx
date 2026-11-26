import { redirect } from "next/navigation";

import Link from "next/link";

import { AuthFrame } from "@/features/authentication/auth-frame";
import { ChangePasswordForm } from "@/features/authentication/change-password-form";
import { historicalPasswordWritesEnabled } from "@/lib/legacy-control-horario/password-management";
import { getAuthenticationState } from "@/lib/auth";
import { authenticationMessages } from "@/messages/common";

export default async function ChangePasswordPage() {
  const state = await getAuthenticationState();
  if (!state || state.accessDecision === "DENIED") redirect("/login");
  if (state.accessDecision === "PENDING") redirect("/access-pending");
  if (!state.mustChangePassword && !state.passwordManagedExternally) redirect("/calendar");

  if (state.passwordManagedExternally && !historicalPasswordWritesEnabled()) {
    return (
      <AuthFrame title="Actualiza tu contraseña" description="Cambia tu contraseña en el sistema que administra tu cuenta. Después vuelve a iniciar sesión.">
        <Link className="text-sm underline underline-offset-4" href="/login">Volver a iniciar sesión</Link>
      </AuthFrame>
    );
  }

  return <AuthFrame description={authenticationMessages.changePassword.description} title={authenticationMessages.changePassword.title}><ChangePasswordForm historical={state.passwordManagedExternally} /></AuthFrame>;
}
