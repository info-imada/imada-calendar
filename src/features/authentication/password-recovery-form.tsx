"use client";

import { EyeIcon, EyeOffIcon, LoaderCircleIcon } from "lucide-react";
import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { requestHistoricalPasswordRecovery, resetHistoricalPassword } from "@/app/actions/password-recovery";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function PasswordRecoveryForm() {
  const [visible, setVisible] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [token, setToken] = useState("");
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [pending, startTransition] = useTransition();
  const [done, setDone] = useState(false);
  const [offerNewLink, setOfferNewLink] = useState(false);
  const focusRequest = useRef(false);
  useEffect(() => {
    function captureToken() {
      const next = window.location.hash.slice(1);
      if (!next) return;
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
      setDone(false);
      setPassword("");
      setConfirmation("");
      setOfferNewLink(false);
      const valid = /^[A-Za-z0-9_-]{43}$/.test(next);
      setToken(valid ? next : "");
      setMessage(valid ? null : { text: "El enlace no es válido. Solicita uno nuevo con tu correo.", error: true });
    }
    captureToken();
    window.addEventListener("hashchange", captureToken);
    return () => window.removeEventListener("hashchange", captureToken);
  }, []);
  const hasToken = Boolean(token);

  function requestAnotherLink() {
    focusRequest.current = true;
    setToken("");
    setPassword("");
    setConfirmation("");
    setVisible(false);
    setMessage(null);
    setOfferNewLink(false);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    setMessage(null);
    setOfferNewLink(false);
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
        setOfferNewLink(!result.success);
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
          <div className="space-y-2">
            <Label htmlFor="recovery-password">Nueva contraseña</Label>
            <div className="relative"><Input className="h-12 pr-12" placeholder="Mínimo 12 caracteres" onChange={event => setPassword(event.target.value)} value={password} aria-describedby="recovery-password-help" id="recovery-password" name="password" autoComplete="new-password" type={visible ? "text" : "password"} minLength={12} maxLength={128} required /><Button type="button" aria-label={visible ? "Ocultar contraseñas" : "Mostrar contraseñas"} aria-pressed={visible} variant="ghost" size="icon" className="absolute right-1 top-1/2 -translate-y-1/2" onClick={() => setVisible(!visible)}>{visible ? <EyeOffIcon /> : <EyeIcon />}</Button></div>
            <p id="recovery-password-help" className="text-xs leading-5 text-muted-foreground">Usa al menos 12 caracteres. Evita contraseñas que ya uses en otros servicios.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="recovery-confirmation">Confirma la contraseña</Label>
            <Input aria-invalid={Boolean(confirmation && confirmation !== password)} onChange={event => setConfirmation(event.target.value)} value={confirmation} className="h-12" placeholder="Repite la nueva contraseña" aria-describedby={confirmation && confirmation !== password ? "recovery-password-match" : undefined} id="recovery-confirmation" name="confirmation" autoComplete="new-password" type={visible ? "text" : "password"} minLength={12} maxLength={128} required />
            {confirmation && confirmation !== password ? <p id="recovery-password-match" role="alert" className="text-sm text-destructive">Las contraseñas no coinciden.</p> : null}
          </div>
        </> : <>
          <p className="text-center text-sm text-muted-foreground">Introduce tu correo para recibir un enlace.</p>
          <Label htmlFor="recovery-email">Correo electrónico</Label>
          <Input ref={(input) => {
            if (input && focusRequest.current) {
              focusRequest.current = false;
              input.focus();
            }
          }} className="h-11" placeholder="nombre@empresa.com" id="recovery-email" name="email" autoComplete="email" type="email" maxLength={320} required />
        </>}
        <Button type="submit" className="h-12 w-full" disabled={pending || (hasToken && (password.length < 12 || password !== confirmation))}>
          {pending ? <LoaderCircleIcon aria-hidden="true" className="animate-spin" /> : null}
          {pending ? hasToken ? "Actualizando contraseña…" : "Enviando solicitud…" : hasToken ? "Cambiar contraseña" : "Enviar enlace"}
        </Button>
      </form>}
      {message && <p className="mt-4 rounded-lg border border-border bg-muted p-3 text-sm leading-6" role={message.error ? "alert" : "status"}>{message.text}</p>}
      {hasToken && offerNewLink && <Button className="mt-2 min-h-11" onClick={requestAnotherLink} type="button" variant="outline">Solicitar otro enlace</Button>}
    </>
  );
}
