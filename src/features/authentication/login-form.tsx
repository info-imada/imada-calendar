"use client";

import { toast } from "sonner";
import { Eye, EyeOff, LoaderCircle, LockKeyholeIcon, MailIcon, TriangleAlertIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getCsrfToken, signIn } from "next-auth/react";
import { useCallback, useEffect, useState, useTransition, type FormEvent } from "react";

import { activateLegacyAccount } from "@/app/actions/legacy-activation";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { authenticationMessages } from "@/messages/common";
import { safeCallbackUrl } from "@/features/authentication/safe-callback-url";

function readCredentials(form: HTMLFormElement) {
  const data = new FormData(form);
  return { email: String(data.get("email") ?? ""), password: String(data.get("password") ?? "") };
}

export function LoginForm({ authenticationError = false, callbackUrl = "/" }: { authenticationError?: boolean; callbackUrl?: string }) {
  const router = useRouter();
  const returnPath = safeCallbackUrl(callbackUrl);
  const [submittingProvider, setSubmittingProvider] = useState<"credentials" | null>(null);
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const [error, setError] = useState<string | null>(
    authenticationError ? authenticationMessages.errors.invalidCredentials : null,
  );
  const [csrfToken, setCsrfToken] = useState<string | null>(null);
  const [connectionFailed, setConnectionFailed] = useState(false);
  const [connectionAttempt, setConnectionAttempt] = useState(0);
  const [hasCredentials, setHasCredentials] = useState(false);
  const [activating, startActivation] = useTransition();
  const syncActivationAvailability = useCallback((form: HTMLFormElement | null) => {
    if (!form) return;
    const { email, password } = readCredentials(form);
    setHasCredentials(Boolean(email && password));
  }, []);

  useEffect(() => {
    if (authenticationError) {
      window.history.replaceState(window.history.state, "", "/login");
    }
  }, [authenticationError]);

  useEffect(() => {
    let current = true;
    void getCsrfToken()
      .then((token) => {
        if (!token) throw new Error("Missing CSRF token");
        if (current) setCsrfToken(token);
      })
      .catch(() => {
        if (current) setConnectionFailed(true);
      });
    return () => { current = false; };
  }, [connectionAttempt]);

  function retryConnection() {
    setConnectionFailed(false);
    setConnectionAttempt((attempt) => attempt + 1);
  }

  function activate(form: HTMLFormElement | null) {
    if (!form || !form.reportValidity()) return;
    const { email, password } = readCredentials(form);
    startActivation(async () => {
      try {
        setError(null);
        const result = await activateLegacyAccount({ email, password });
        if (!result.success) {
          setError(result.errorCode === "ALREADY_ACTIVATED"
            ? "Esta cuenta ya fue activada. Inicia sesión o restablece tu contraseña."
            : "No pudimos verificar estas credenciales. Revisa los datos e inténtalo nuevamente.");
          return;
        }
        const signedIn = await signIn("credentials", { email, password, callbackUrl: "/work-logs?source=CONTROL_HORARIO", redirect: false });
        if (!signedIn?.ok || signedIn.error) {
          setError("La cuenta se activó, pero no pudimos iniciar la sesión. Inténtalo de nuevo.");
          return;
        }
        toast.success("Cuenta activada. Sesión iniciada.");
        router.replace("/work-logs?source=CONTROL_HORARIO");
        router.refresh();
      } catch {
        setError(authenticationMessages.errors.unexpected);
      }
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingProvider || activating || !csrfToken) return;
    const { email, password } = readCredentials(event.currentTarget);
    setSubmittingProvider("credentials");
    setError(null);
    try {
      const result = await signIn("credentials", { email, password, callbackUrl: returnPath, redirect: false });
      if (!result?.ok || result.error) {
        setError(authenticationMessages.errors.invalidCredentials);
        return;
      }
      toast.success("Sesión iniciada.");
      router.replace(returnPath);
      router.refresh();
    } catch {
      setError(authenticationMessages.errors.unexpected);
    } finally {
      setSubmittingProvider(null);
    }
  }

  return (
    <form
      action="/api/auth/callback/credentials"
      className="space-y-4"
      method="post"
      aria-busy={Boolean(submittingProvider) || activating}
      ref={syncActivationAvailability}
      onChange={(event) => syncActivationAvailability(event.currentTarget)}
      onSubmit={submit}
    >
      <Input name="csrfToken" type="hidden" value={csrfToken ?? ""} />
      <Input name="callbackUrl" type="hidden" value={returnPath} />
      <div className="space-y-2">
        <Label htmlFor="email">{authenticationMessages.login.email}</Label>
        <div className="relative">
          <MailIcon aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-invalid={Boolean(error)} aria-describedby={error ? "login-error" : undefined} autoComplete="username" className="h-12 pl-9" id="email" name="email" placeholder="nombre@empresa.com" required type="email" />
        </div>
      </div>
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3"><Label htmlFor="password">{authenticationMessages.login.password}</Label><Link className="text-right text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground" href="/recover-password">¿Olvidaste tu contraseña?</Link></div>
        <div className="relative">
          <LockKeyholeIcon aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-invalid={Boolean(error)} aria-describedby={error ? "login-error" : undefined} autoComplete="current-password" className="h-12 pr-12 pl-9" id="password" name="password" placeholder="Ingresa tu contraseña" required type={isPasswordVisible ? "text" : "password"} />
          <Tooltip>
            <TooltipTrigger render={<Button aria-label={isPasswordVisible ? authenticationMessages.actions.hidePassword : authenticationMessages.actions.showPassword} aria-pressed={isPasswordVisible} className="absolute right-0 top-1/2 size-11 -translate-y-1/2" onClick={() => setIsPasswordVisible((visible) => !visible)} size="icon-lg" type="button" variant="ghost" />}>
              {isPasswordVisible ? <EyeOff /> : <Eye />}
            </TooltipTrigger>
            <TooltipContent>{isPasswordVisible ? authenticationMessages.actions.hidePassword : authenticationMessages.actions.showPassword}</TooltipContent>
          </Tooltip>
        </div>
      </div>
      {error ? <Alert id="login-error" variant="destructive"><TriangleAlertIcon /><AlertTitle>No pudimos iniciar sesión</AlertTitle><AlertDescription>{error}</AlertDescription></Alert> : null}
      {connectionFailed && (
        <div className="space-y-2">
          <Alert id="login-connection-error" variant="destructive">
            <TriangleAlertIcon />
            <AlertTitle>No pudimos conectar con el servicio de inicio de sesión</AlertTitle>
            <AlertDescription>Reintenta para continuar con los datos que ya ingresaste.</AlertDescription>
          </Alert>
          <Button className="min-h-11" onClick={retryConnection} type="button" variant="outline">
            Reintentar conexión
          </Button>
        </div>
      )}
      <Button className="h-12 w-full" disabled={Boolean(submittingProvider) || activating || !csrfToken} type="submit">
        {submittingProvider === "credentials" ? <LoaderCircle className="animate-spin" /> : null}
        {submittingProvider === "credentials" ? authenticationMessages.login.loading : authenticationMessages.login.submit}
      </Button>
      <div className="flex flex-wrap items-center justify-center gap-x-2 pt-1">
        <p className="text-sm text-muted-foreground">¿Tienes una cuenta anterior?</p>
        <Button className="min-h-11 underline underline-offset-4" disabled={Boolean(submittingProvider) || activating || !hasCredentials} onClick={(event) => activate(event.currentTarget.form)} type="button" variant="ghost">
          {activating ? <LoaderCircle className="animate-spin" /> : null}
          {activating ? "Activando cuenta…" : "Activar mi cuenta"}
        </Button>
      </div>
    </form>
  );
}
