"use client";

import { XIcon } from "lucide-react";
import { useCallback, useEffect, useRef, type ReactNode } from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";

export function FormSection({
  action,
  children,
  className,
  description,
  density = "default",
  surface = "card",
  title,
}: {
  children: ReactNode;
  className?: string;
  description?: string;
  density?: "default" | "compact";
  surface?: "card" | "plain";
  title: string;
  action?: ReactNode;
}) {
  return (
    <section
      className={cn(
        "min-w-0 space-y-4 overflow-hidden",
        surface === "card" && "rounded-xl border border-border bg-card p-4",
        surface === "plain" && "py-2",
        density === "compact" && "space-y-3",
        density === "compact" && surface === "card" && "form-section-compact",
        density === "compact" && surface === "card" && "p-3",
        className,
      )}
    >
      <div>
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-semibold">{title}</h2>
          {action}
        </div>
        {description ? (
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      {children}
    </section>
  );
}

export function FormActions({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "sticky bottom-0 z-10 -mx-4 mt-auto flex min-w-0 flex-col-reverse gap-2 border-t border-border bg-background/96 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur *:min-h-11 *:w-full sm:flex-row sm:justify-end sm:*:w-auto",
        className,
      )}
      data-slot="sticky-form-actions"
    >
      {children}
    </div>
  );
}

export const StickyFormActions = FormActions;

type ResponsiveSheetProps = {
  ariaLabel?: string;
  children: ReactNode;
  description?: string;
  eyebrow?: string;
  heading?: string;
  metadata?: ReactNode;
  onOpenChange: (open: boolean) => void;
  onOpenChangeComplete?: (open: boolean) => void;
  open: boolean;
  title: string;
  mobileMode?: "drawer" | "fullscreen";
  presentation?: "editor" | "compact";
};

export function ResponsiveSheet({
  ariaLabel,
  children,
  description,
  eyebrow,
  heading,
  metadata,
  onOpenChange,
  onOpenChangeComplete,
  open,
  title,
  mobileMode = "drawer",
  presentation,
}: ResponsiveSheetProps) {
  const isMobile = useIsMobile();

  const editorRef = useRef<HTMLDivElement>(null);
  const attachEditor = useCallback((element: HTMLDivElement | null) => {
    editorRef.current = element;
    // Base UI exposes its focus guards as buttons to VoiceOver in WebKit.
    // Label the two existing controls and preserve the library's focus trap.
    const before = element?.previousElementSibling;
    const after = element?.nextElementSibling;
    if (before?.matches("[data-base-ui-focus-guard]")) before.setAttribute("aria-label", "Ir al último control del formulario");
    if (after?.matches("[data-base-ui-focus-guard]")) after.setAttribute("aria-label", "Ir al primer control del formulario");
  }, []);
  const isEditor = presentation === "editor";
  useEffect(() => {
    if (!open || !isEditor || !window.visualViewport) return;
    const viewport = window.visualViewport;
    const editor = editorRef.current;
    const resize = () => {
      editor?.style.setProperty("--editor-viewport", `${viewport.height}px`);
      editor?.style.setProperty("--editor-offset", `${viewport.offsetTop}px`);
    };
    resize();
    viewport.addEventListener("resize", resize);
    viewport.addEventListener("scroll", resize);
    return () => {
      viewport.removeEventListener("resize", resize);
      viewport.removeEventListener("scroll", resize);
    };
  }, [isEditor, open]);

  if (presentation === "compact") {
    return (
      <Dialog onOpenChange={onOpenChange} open={open}>
        <DialogContent aria-label={ariaLabel ?? title} className="flex max-h-[min(90dvh,38rem)] w-[calc(100%-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-md">
          <DialogHeader className="shrink-0 border-b border-border-subtle px-4 py-4 pr-12 md:px-6">
            <DialogTitle>{title}</DialogTitle>
            {description && <DialogDescription>{description}</DialogDescription>}
          </DialogHeader>
          {children}
        </DialogContent>
      </Dialog>
    );
  }

  if (isMobile && !isEditor) {
    return (
      <Drawer onOpenChange={onOpenChange} onOpenChangeComplete={onOpenChangeComplete} open={open} showSwipeHandle>
        <DrawerContent
          aria-label={ariaLabel ?? title}
          className={cn(
            "max-h-[96dvh] min-w-0 overflow-hidden",
            mobileMode === "fullscreen" &&
              "h-dvh! max-h-dvh! rounded-none! border-0!",
          )}
          data-scroll-surface="responsive"
        >
          <DrawerHeader className="relative shrink-0 min-w-0 shrink-0 gap-1 border-b border-border pr-12 text-left *:min-w-0">
            {eyebrow ? <p className="label-overline">{eyebrow}</p> : null}
            <DrawerTitle className={cn(heading && "label-overline")}>
              {title}
            </DrawerTitle>
            {heading ? (
              <h2 className="font-display text-lg font-semibold text-foreground">
                {heading}
              </h2>
            ) : null}
            {description ? (
              <DrawerDescription>{description}</DrawerDescription>
            ) : null}
            {metadata}
            <DrawerClose
              aria-label="Cerrar"
              className="absolute top-2 right-2"
              render={<Button size="icon-sm" variant="ghost" />}
            >
              <XIcon aria-hidden="true" />
            </DrawerClose>
          </DrawerHeader>
          {children}
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Sheet onOpenChange={onOpenChange} onOpenChangeComplete={onOpenChangeComplete} open={open}>
      <SheetContent
        aria-label={ariaLabel ?? title}
        ref={isEditor ? attachEditor : undefined}
        className={cn(
          "w-full! min-w-0 overflow-hidden sm:max-w-2xl!",
          isEditor && "gap-0 max-md:top-[var(--editor-offset,0px)]! max-md:bottom-auto! max-md:h-[var(--editor-viewport,100dvh)]! md:max-w-xl!",
        )}
        data-scroll-surface="responsive"
      >
        <SheetHeader className={cn("shrink-0 gap-1 border-b border-border pr-12", isEditor && "px-4 py-4 pr-16 md:px-6")}>
          {eyebrow ? <p className="label-overline">{eyebrow}</p> : null}
          <SheetTitle className={cn(heading && "label-overline", isEditor && "text-lg font-semibold tracking-tight")}>
            {title}
          </SheetTitle>
          {heading ? (
            <h2 className="font-display text-lg font-semibold text-foreground">
              {heading}
            </h2>
          ) : null}
          {description ? (
            <SheetDescription>{description}</SheetDescription>
          ) : null}
          {metadata}
        </SheetHeader>
        {children}
      </SheetContent>
    </Sheet>
  );
}

export const ResponsiveDialogSheet = ResponsiveSheet;

type ConfirmActionDialogProps = {
  cancelLabel?: string;
  confirmLabel?: string;
  description: string;
  destructive?: boolean;
  onConfirm: () => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  title: string;
};

export function ConfirmActionDialog({
  cancelLabel = "Volver",
  confirmLabel = "Confirmar",
  description,
  destructive = false,
  onConfirm,
  onOpenChange,
  open,
  title,
}: ConfirmActionDialogProps) {
  return (
    <AlertDialog onOpenChange={onOpenChange} open={open}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{cancelLabel}</AlertDialogCancel>
          <AlertDialogAction
            onClick={onConfirm}
            variant={destructive ? "destructive" : "default"}
          >
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
