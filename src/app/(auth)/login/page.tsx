import Link from "next/link";

import { AuthFrame } from "@/features/authentication/auth-frame";
import { LoginForm } from "@/features/authentication/login-form";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[]; callbackUrl?: string | string[] }>;
}) {
  const { error, callbackUrl } = await searchParams;

  return <AuthFrame description="Ingresa con tus credenciales de trabajo." title="Iniciar sesión"><LoginForm authenticationError={typeof error === "string"} callbackUrl={typeof callbackUrl === "string" ? callbackUrl : "/"} /><Link className="text-sm underline underline-offset-4" href="/recover-password">¿Olvidaste tu contraseña?</Link></AuthFrame>;
}
