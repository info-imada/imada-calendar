"use client";

import { Eye, EyeOff, LoaderCircle, LockKeyholeIcon, MailIcon, TriangleAlertIcon } from "lucide-react";
import { getCsrfToken, signIn } from "next-auth/react";
import { useEffect, useState, useTransition } from "react";

import { activateLegacyAccount } from "@/app/actions/legacy-activation";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { authenticationMessages } from "@/messages/common";
import { safeCallbackUrl } from "@/features/authentication/safe-callback-url";

export function LoginForm({ authenticationError = false, callbackUrl = "/" }: { authenticationError?: boolean; callbackUrl?: string }) {
  const returnPath = safeCallbackUrl(callbackUrl);
  const [submittingProvider, setSubmittingProvider] = useState<"credentials" | null>(null);
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const [error, setError] = useState<string | null>(
    authenticationError ? authenticationMessages.errors.invalidCredentials : null,
  );
  const [csrfToken, setCsrfToken] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [activating, startActivation] = useTransition();

  useEffect(() => {
    if (authenticationError) {
      window.history.replaceState(window.history.state, "", "/login");
    }

    void getCsrfToken()
      .then((token) => {
        if (!token) throw new Error("Missing CSRF token");
        setCsrfToken(token);
      })
      .catch(() => setError(authenticationMessages.errors.unexpected));
  }, [authenticationError]);

  function activate() {
    startActivation(async () => {
      setError(null);
      const result = await activateLegacyAccount({ email, password });
      if (!result.success) {
        setError(result.errorCode === "ALREADY_ACTIVATED"
          ? "Esta cuenta ya fue activada. Inicia sesión o restablece tu contraseña."
          : "No pudimos verificar estas credenciales. Revisa los datos e inténtalo nuevamente.");
        return;
      }
      const signedIn = await signIn("credentials", { email, password, callbackUrl: "/work-logs?source=CONTROL_HORARIO", redirect: false });
      if (signedIn?.error) {
        setError("La cuenta se activó, pero no pudimos iniciar la sesión. Inténtalo de nuevo.");
        return;
      }
      window.location.assign("/work-logs?source=CONTROL_HORARIO");
    });
  }

  return (
    <form
      action="/api/auth/callback/credentials"
      className="space-y-4"
      method="post"
      aria-busy={Boolean(submittingProvider) || activating}
      onSubmit={() => {
        setSubmittingProvider("credentials");
        setError(null);
      }}
    >
      <Input name="csrfToken" type="hidden" value={csrfToken ?? ""} />
      <Input name="callbackUrl" type="hidden" value={returnPath} />
      <div className="space-y-2">
        <Label htmlFor="email">{authenticationMessages.login.email}</Label>
        <div className="relative">
          <MailIcon aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-describedby={error ? "login-error" : undefined} autoComplete="username" className="h-11 pl-9" id="email" name="email" onChange={(event) => setEmail(event.target.value)} placeholder="nombre@empresa.com" required type="email" value={email} />
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="password">{authenticationMessages.login.password}</Label>
        <div className="relative">
          <LockKeyholeIcon aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-describedby={error ? "login-error" : undefined} autoComplete="current-password" className="h-11 pr-12 pl-9" id="password" name="password" onChange={(event) => setPassword(event.target.value)} placeholder="Ingresa tu contraseña" required type={isPasswordVisible ? "text" : "password"} value={password} />
          <Tooltip>
            <TooltipTrigger render={<Button aria-label={isPasswordVisible ? authenticationMessages.actions.hidePassword : authenticationMessages.actions.showPassword} aria-pressed={isPasswordVisible} className="absolute right-0 top-1/2 size-11 -translate-y-1/2" onClick={() => setIsPasswordVisible((visible) => !visible)} size="icon-lg" type="button" variant="ghost" />}>
              {isPasswordVisible ? <EyeOff /> : <Eye />}
            </TooltipTrigger>
            <TooltipContent>{isPasswordVisible ? authenticationMessages.actions.hidePassword : authenticationMessages.actions.showPassword}</TooltipContent>
          </Tooltip>
        </div>
      </div>
      {error ? <Alert id="login-error" variant="destructive"><TriangleAlertIcon /><AlertTitle>No pudimos iniciar sesión</AlertTitle><AlertDescription>{error}</AlertDescription></Alert> : null}
      <Button className="h-11 w-full" disabled={Boolean(submittingProvider) || activating || !csrfToken} type="submit">
        {submittingProvider === "credentials" ? <LoaderCircle className="animate-spin" /> : null}
        {submittingProvider === "credentials" ? authenticationMessages.login.loading : authenticationMessages.login.submit}
      </Button>
      <div className="border-t border-border pt-4">
        <p className="mb-2 text-center text-xs text-muted-foreground">¿Tienes una cuenta anterior?</p>
        <Button className="h-11 w-full" disabled={Boolean(submittingProvider) || activating || !email || !password} onClick={activate} type="button" variant="outline">
          {activating ? <LoaderCircle className="animate-spin" /> : null}
          {activating ? "Activando cuenta…" : "Activar mi cuenta"}
        </Button>
      </div>
    </form>
  );
}
