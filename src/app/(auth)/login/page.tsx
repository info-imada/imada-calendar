import { AuthFrame } from "@/features/authentication/auth-frame";
import { LoginForm } from "@/features/authentication/login-form";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[]; callbackUrl?: string | string[] }>;
}) {
  const { error, callbackUrl } = await searchParams;

  return <AuthFrame title="Bienvenido de nuevo"><LoginForm authenticationError={typeof error === "string"} callbackUrl={typeof callbackUrl === "string" ? callbackUrl : "/"} /></AuthFrame>;
}
