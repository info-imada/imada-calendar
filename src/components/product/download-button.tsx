"use client";

import { useRef, useState } from "react";
import { FileDownIcon, LoaderCircleIcon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

/** Keeps authorized downloads in the current screen, including expired sessions. */
export function DownloadButton({ href, filename, label = "Descargar PDF" }: { href: string; filename: string; label?: string }) {
  const [pending, setPending] = useState(false);
  const downloading = useRef(false);
  async function download() {
    if (downloading.current) return;
    downloading.current = true;
    setPending(true);
    let objectUrl: string | undefined;
    try {
      const response = await fetch(href, { credentials: "same-origin" });
      if (response.redirected || response.status === 401) {
        toast.error("La sesión expiró. Inicia sesión de nuevo para descargar el documento.");
        return;
      }
      if (!response.ok || !response.headers.get("content-type")?.includes("application/pdf")) throw new Error("DOWNLOAD_FAILED");
      objectUrl = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      toast.success("Descarga iniciada.");
    } catch {
      toast.error("No pudimos preparar el PDF. Inténtalo de nuevo.");
    } finally {
      if (objectUrl) {
        const completedUrl = objectUrl;
        window.setTimeout(() => URL.revokeObjectURL(completedUrl), 1000);
      }
      downloading.current = false;
      setPending(false);
    }
  }
  return <Button aria-busy={pending} className="min-h-11" disabled={pending} onClick={download} type="button" variant="outline">{pending ? <LoaderCircleIcon aria-hidden className="animate-spin" /> : <FileDownIcon aria-hidden />}{pending ? "Preparando PDF…" : label}<span className="sr-only" role="status">{pending ? "El documento se está preparando." : ""}</span></Button>;
}
