"use client";

import { useState, type FormEvent } from "react";
import { EyeIcon, EyeOffIcon, LoaderCircleIcon } from "lucide-react";
import { signOut } from "next-auth/react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

import { changePassword } from "@/app/actions/authentication";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authenticationMessages } from "@/messages/common";

export function ChangePasswordForm({ mustChange = true }: { mustChange?: boolean } = {}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [visible, setVisible] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;
    setError(null);
    setIsSubmitting(true);
    try {
      const formData = new FormData(event.currentTarget);
      const result = await changePassword({ password: String(formData.get("password")), confirmPassword: String(formData.get("confirmPassword")),
        ...(!mustChange ? { currentPassword: String(formData.get("currentPassword")) } : {}),
      });
      if (!result.success) {
        setError(result.errorCode === "IMADA_PASSWORD_SETUP_REQUIRED"
          ? "Establece primero tu contraseña de IMADA desde el enlace de recuperación."
          : result.errorCode === "CURRENT_PASSWORD_REQUIRED" || result.errorCode === "CURRENT_PASSWORD_INVALID"
            ? "La contraseña actual no es válida. Revísala e inténtalo de nuevo."
            : result.errorCode === "TOO_MANY_ATTEMPTS"
              ? "Demasiados intentos. Espera unos minutos antes de volver a intentarlo."
              : authenticationMessages.errors.passwordInvalid);
        if (result.errorCode === "CURRENT_PASSWORD_REQUIRED" || result.errorCode === "CURRENT_PASSWORD_INVALID") document.getElementById("current-password")?.focus();
        return;
      }
      toast.success("Contraseña actualizada. Vuelve a iniciar sesión.");
      await signOut({ redirect: false });
      router.replace("/login");
      router.refresh();
    } catch {
      setError(authenticationMessages.errors.unexpected);
    } finally {
      setIsSubmitting(false);
    }
  }

  const matches = Boolean(confirmation) && password === confirmation;
  const mismatched = Boolean(confirmation) && !matches;

  return (
    <form aria-busy={isSubmitting} className="space-y-4" onSubmit={handleSubmit}>
      {!mustChange && <div className="space-y-2">
        <Label htmlFor="current-password">Contraseña actual</Label>
        <Input className="h-12" aria-describedby={error ? "password-error" : undefined} id="current-password" name="currentPassword" autoComplete="current-password" maxLength={128} placeholder="Contraseña actual" required type={visible ? "text" : "password"} />
      </div>}
      <div className="space-y-2">
        <Label htmlFor="password">{authenticationMessages.changePassword.password}</Label>
        <div className="relative">
          <Input aria-describedby="password-help" autoComplete="new-password" className="h-11 pr-12" id="password" maxLength={128} minLength={12} name="password" onChange={(event) => { setPassword(event.target.value); setError(null); }} placeholder="Mínimo 12 caracteres" required type={visible ? "text" : "password"} value={password} />
          <Button aria-label={visible ? "Ocultar contraseñas" : "Mostrar contraseñas"} aria-pressed={visible} className="absolute right-0 top-1/2 size-11 -translate-y-1/2" onClick={() => setVisible((value) => !value)} size="icon-lg" type="button" variant="ghost">{visible ? <EyeOffIcon /> : <EyeIcon />}</Button>
        </div>
        <p className="text-xs text-muted-foreground" id="password-help">Usa entre 12 y 128 caracteres.</p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="confirmPassword">{authenticationMessages.changePassword.confirmPassword}</Label>
        <Input aria-describedby="password-match" aria-invalid={mismatched} autoComplete="new-password" className="h-11" id="confirmPassword" maxLength={128} minLength={12} name="confirmPassword" onChange={(event) => { setConfirmation(event.target.value); setError(null); }} placeholder="Repite la nueva contraseña" required type={visible ? "text" : "password"} value={confirmation} />
        <p className={mismatched ? "text-xs text-destructive" : "text-xs text-muted-foreground"} id="password-match">{confirmation ? (matches ? "Las contraseñas coinciden." : "Las contraseñas todavía no coinciden.") : "Repite la nueva contraseña."}</p>
      </div>
      {error ? <p id="password-error" className="text-sm text-destructive" role="alert">{error}</p> : null}
      <Button className="h-11 w-full" disabled={isSubmitting || password.length < 12 || !matches} type="submit">{isSubmitting ? <LoaderCircleIcon aria-hidden="true" className="animate-spin" /> : null}{isSubmitting ? "Actualizando contraseña…" : authenticationMessages.changePassword.submit}</Button>
    </form>
  );
}
