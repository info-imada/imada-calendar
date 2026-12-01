"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import { LogOutIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { toast } from "sonner";

export function SignOutButton({ iconOnly = false }: { iconOnly?: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  async function logout() {
    if (pending) return;
    setPending(true);
    try {
      await signOut({ redirect: false });
      router.replace("/login");
      router.refresh();
    } catch {
      toast.error("No pudimos cerrar la sesión. Inténtalo de nuevo.");
      setPending(false);
    }
  }
  const button = <Button aria-label="Cerrar sesión" aria-busy={pending} className={iconOnly ? undefined : "h-11 w-full"} disabled={pending} onClick={logout} size={iconOnly ? "icon" : "default"} type="button" variant={iconOnly ? "ghost" : "outline"}><LogOutIcon aria-hidden />{!iconOnly && (pending ? "Cerrando sesión…" : "Cerrar sesión")}</Button>;
  return iconOnly ? <Tooltip><TooltipTrigger render={button} /><TooltipContent>Cerrar sesión</TooltipContent></Tooltip> : button;
}
