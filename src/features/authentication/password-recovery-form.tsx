"use client";

import { useEffect, useState, useTransition, type FormEvent } from "react";
import { requestHistoricalPasswordRecovery, resetHistoricalPassword } from "@/app/actions/password-recovery";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function PasswordRecoveryForm() {
  const [token, setToken] = useState("");
  useEffect(() => {
    function captureToken() {
      const next = window.location.hash.slice(1);
      if (!next) return;
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
      setToken(next);
    }
    captureToken();
    window.addEventListener("hashchange", captureToken);
    return () => window.removeEventListener("hashchange", captureToken);
  }, []);
  const hasToken = Boolean(token);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [pending, startTransition] = useTransition();
  const [done, setDone] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    startTransition(async () => {
      try {
        if (!hasToken) {
          await requestHistoricalPasswordRecovery(fields.get("email"));
          setMessage({ text: "Si la cuenta admite recuperación, recibirás un enlace por correo.", error: false });
          return;
        }
        const result = await resetHistoricalPassword({
          token,
          password: fields.get("password"),
          confirmPassword: fields.get("confirmation"),
        });
        if (result.success) {
          setToken("");
          setDone(true);
        }
        setMessage(result.success
          ? { text: "Contraseña actualizada. Ya puedes iniciar sesión.", error: false }
          : { text: "No se pudo cambiar la contraseña. Verifica los datos o solicita otro enlace.", error: true });
      } catch {
        setMessage({ text: "No se pudo completar la solicitud. Intenta de nuevo.", error: true });
      }
    });
  }

  return (
    <>
      {!done && <form className="space-y-4" aria-busy={pending} onSubmit={submit}>
        {hasToken ? <>
          <Label htmlFor="recovery-password">Nueva contraseña</Label>
          <Input className="h-11" placeholder="Mínimo 12 caracteres" aria-describedby="recovery-password-help" id="recovery-password" name="password" autoComplete="new-password" type="password" minLength={12} maxLength={72} required />
          <Label htmlFor="recovery-confirmation">Confirma la contraseña</Label>
          <Input className="h-11" placeholder="Repite la nueva contraseña" aria-describedby="recovery-password-help" id="recovery-confirmation" name="confirmation" autoComplete="new-password" type="password" minLength={12} maxLength={72} required />
        </> : <>
          <Label htmlFor="recovery-email">Correo electrónico</Label>
          <Input className="h-11" placeholder="nombre@empresa.com" id="recovery-email" name="email" autoComplete="email" type="email" maxLength={320} required />
        </>}
        {hasToken ? <p id="recovery-password-help" className="text-xs leading-5 text-muted-foreground">Usa entre 12 y 72 caracteres. Evita contraseñas que ya uses en otros servicios.</p> : null}
        <Button type="submit" className="h-11 w-full" disabled={pending}>
          {pending ? "Procesando…" : hasToken ? "Cambiar contraseña" : "Solicitar enlace"}
        </Button>
      </form>}
      {message && <p className="mt-4 rounded-lg border border-border bg-muted p-3 text-sm leading-6" role={message.error ? "alert" : "status"}>{message.text}</p>}
    </>
  );
}
