import Link from "next/link";

import { AuthFrame } from "@/features/authentication/auth-frame";
import { PasswordRecoveryForm } from "@/features/authentication/password-recovery-form";
import { historicalPasswordWritesEnabled } from "@/lib/legacy-control-horario/password-management";

export const dynamic = "force-dynamic";

export default function RecoverPasswordPage() {
  return (
    <AuthFrame title="Recupera tu contraseña" description="Solicita un enlace para recuperar el acceso a tu cuenta histórica.">
      {historicalPasswordWritesEnabled() ? <PasswordRecoveryForm /> :
        <p className="text-sm">Por ahora, solicita la recuperación en el sistema que administra tu cuenta.</p>}
      <Link className="text-sm underline underline-offset-4" href="/login">Volver a iniciar sesión</Link>
    </AuthFrame>
  );
}
