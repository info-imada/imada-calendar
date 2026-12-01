import Link from "next/link";

import { AuthFrame } from "@/features/authentication/auth-frame";
import { PasswordRecoveryForm } from "@/features/authentication/password-recovery-form";

export const dynamic = "force-dynamic";

export default function RecoverPasswordPage() {
  return (
    <AuthFrame title="Recupera tu contraseña">
      <PasswordRecoveryForm />
      <Link className="text-sm underline underline-offset-4" href="/login">Volver a iniciar sesión</Link>
    </AuthFrame>
  );
}
