import Link from "next/link";
import { redirect } from "next/navigation";

import { AuthFrame } from "@/features/authentication/auth-frame";
import { ChangePasswordForm } from "@/features/authentication/change-password-form";
import { buttonVariants } from "@/components/ui/button";
import { getAuthenticationState } from "@/lib/auth";
import { authenticationMessages } from "@/messages/common";

export default async function ChangePasswordPage() {
  const state = await getAuthenticationState();
  if (!state || state.accessDecision === "DENIED") redirect("/login");
  if (state.accessDecision === "PENDING") redirect("/access-pending");

  if (state.passwordManagedExternally) {
    return (
      <AuthFrame title="Establece tu contraseña de IMADA" description="Solicita un enlace en tu correo para crear una contraseña propia. Tu contraseña de Control Horario seguirá funcionando allí.">
        <Link href="/recover-password" className={buttonVariants({ size: "lg", className: "w-full min-h-11" })}>Solicitar enlace</Link>
      </AuthFrame>
    );
  }

  return <AuthFrame description={authenticationMessages.changePassword.description} title={authenticationMessages.changePassword.title}><ChangePasswordForm mustChange={state.mustChangePassword} /></AuthFrame>;
}
