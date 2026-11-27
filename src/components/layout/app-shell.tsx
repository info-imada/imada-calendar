"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import {
  CalendarDaysIcon,
  ClipboardCheckIcon,
  LogOutIcon,
  MenuIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  SettingsIcon,
  UsersIcon,
  XIcon,
} from "lucide-react";

import { QuickWorkLogButton, QuickWorkLogProvider } from "@/features/work-logs/quick-work-log-action";
import { ThemeToggle } from "@/components/providers/theme-toggle";
import { NotificationInbox, type NotificationInboxData } from "@/features/notifications/notification-inbox";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
  DrawerClose,
} from "@/components/ui/drawer";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useViewportMode } from "@/hooks/use-mobile";

type AppShellUser = {
  email: string | null;
  name: string | null;
  timezone?: string;
};

type AppShellProps = {
  canAccessAdministration: boolean;
  canAccessTeam: boolean;
  canAccessWorkLogs?: boolean;
  canQuickWorkLog?: boolean;
  children: ReactNode;
  user: AppShellUser;
  notificationInbox?: NotificationInboxData;
};

const primaryItems = [
  { href: "/work-logs", icon: ClipboardCheckIcon, label: "Registro de tarea", mobileLabel: "Registro" },
  { href: "/calendar", icon: CalendarDaysIcon, label: "Calendario" },
  { href: "/team", icon: UsersIcon, label: "Equipo" },
  { href: "/settings", icon: SettingsIcon, label: "Administración", mobileLabel: "Admin." },
] as const;

function initials(user: AppShellUser) {
  const source = user.name?.trim() || user.email?.split("@")[0] || "Usuario";
  return source.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}

function isCurrentRoute(pathname: string, href: string) {
  return pathname === href || (href === "/calendar" && (pathname === "/" || pathname === "/dashboard"));
}

function NavigationLink({ compact = false, iconOnly = false, onNavigate, href, icon: Icon, label, mobileLabel, pathname }: {
  compact?: boolean;
  iconOnly?: boolean;
  onNavigate?: () => void;
  href: string;
  icon: typeof CalendarDaysIcon;
  label: string;
  mobileLabel?: string;
  pathname: string;
}) {
  const active = isCurrentRoute(pathname, href);
  const link = (
    <Link
      aria-label={label}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
        active && "bg-primary/10 text-foreground font-semibold",
        iconOnly && "justify-center px-2",
        compact && "mx-1 my-1 min-h-12 flex-col justify-center gap-0.5 rounded-xl px-1 py-1 text-[0.6875rem] leading-tight",
      )}
      href={href}
      title={label}
    >
      <Icon aria-hidden="true" className="size-5 shrink-0" />
      <span className={compact ? "max-w-full truncate" : iconOnly ? "sr-only" : "min-w-0"}>{compact ? mobileLabel ?? label : label}</span>
    </Link>
  );
  return iconOnly ? <Tooltip><TooltipTrigger render={link} /><TooltipContent side="right">{label}</TooltipContent></Tooltip> : link;
}

function BrandMark({ className }: { className?: string }) {
  return (
    <span className={cn("imada-brandplate shrink-0 rounded-md", className)}>
      <Image alt="IMADA" src="/imada-logo.jpg" width={160} height={160} />
    </span>
  );
}

function UserIdentity({ user }: { user: AppShellUser }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar className="size-9 shrink-0">
        <AvatarFallback className="bg-primary/12 text-xs font-semibold text-primary">{initials(user)}</AvatarFallback>
      </Avatar>
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{user.name || "Usuario"}</p>
        <p className="truncate text-xs text-muted-foreground">{user.email}</p>
      </div>
    </div>
  );
}

const preferenceKey = "imada:sidebar-collapsed";
function subscribePreference(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener("imada-sidebar", callback);
  return () => { window.removeEventListener("storage", callback); window.removeEventListener("imada-sidebar", callback); };
}
function readPreference() { try { return localStorage.getItem(preferenceKey) === "true"; } catch { return false; } }
function serverPreference() { return false; }

export function AppShell({ canAccessAdministration, canAccessTeam, canAccessWorkLogs = false, canQuickWorkLog = false, children, notificationInbox = { unreadCount: 0, items: [] }, user }: AppShellProps) {
  const pathname = usePathname();
  const viewportMode = useViewportMode();
  const [moreOpen, setMoreOpen] = useState(false);
  const [expandedPath, setExpandedPath] = useState<string | null>(null);
  const collapsed = useSyncExternalStore(subscribePreference, readPreference, serverPreference);
  const tabletOpen = viewportMode === "tablet" && expandedPath === pathname;
  const iconOnly = viewportMode !== "desktop" || collapsed;
  const sidebarTools = viewportMode !== "mobile";
  function toggleDesktop() {
    try { localStorage.setItem(preferenceKey, String(!collapsed)); } catch { /* Storage may be disabled by browser policy. */ }
    window.dispatchEvent(new Event("imada-sidebar"));
  }
  const navigationItems = primaryItems.filter(({ href }) =>
    href === "/team" ? canAccessTeam
      : href === "/work-logs" ? canAccessWorkLogs
      : href === "/settings" ? canAccessAdministration
      : true,
  );

  const toggleLabel = collapsed ? "Expandir navegación" : "Contraer navegación";
  const ToggleIcon = collapsed ? PanelLeftOpenIcon : PanelLeftCloseIcon;
  const navigationToggle = viewportMode === "tablet" ? (
    <SheetTrigger render={<Button aria-label="Expandir navegación" size="icon" variant="ghost" />}>
      <PanelLeftOpenIcon aria-hidden="true" />
    </SheetTrigger>
  ) : (
    <Tooltip>
      <TooltipTrigger render={<Button aria-label={toggleLabel} onClick={toggleDesktop} size="icon" variant="ghost" />}>
        <ToggleIcon aria-hidden="true" />
      </TooltipTrigger>
      <TooltipContent>{toggleLabel}</TooltipContent>
    </Tooltip>
  );
  const inbox = <NotificationInbox initialData={notificationInbox} timezone={user.timezone} />;

  return (
    <QuickWorkLogProvider enabled={canQuickWorkLog}>
    <TooltipProvider>
      <Sheet open={tabletOpen} onOpenChange={(open) => setExpandedPath(open ? pathname : null)}>
      <div className="flex min-h-svh min-w-0 bg-background" data-testid="app-shell" data-viewport-mode={viewportMode}>
        <a className="sr-only fixed top-2 left-2 z-[100] rounded-lg bg-popover p-3 text-sm focus:not-sr-only" href="#main-content">Saltar al contenido</a>
        <aside aria-label="Barra lateral" data-collapsed={iconOnly} className={cn("sticky top-0 hidden h-svh w-16 shrink-0 flex-col border-r border-border bg-card px-2 py-3 min-[768px]:flex", !iconOnly && "min-[1280px]:w-60 min-[1280px]:px-3")}>
          <div className={cn("mb-5 flex items-center justify-between", iconOnly && "flex-col gap-1")}>
          <Link aria-label="Ir al Calendario" className="flex h-11 items-center justify-center gap-3 rounded-lg min-[1280px]:justify-start min-[1280px]:px-2" href="/calendar">
            <BrandMark className={iconOnly ? "w-11" : "w-[4.5rem]"} />
            <span className={cn("border-l pl-3 text-xs font-semibold leading-tight text-muted-foreground", iconOnly && "sr-only")}>Registro de tarea</span>
          </Link>
          {sidebarTools ? navigationToggle : null}
          </div>
          <nav aria-label="Navegación principal" className="space-y-1">
            {navigationItems.map((item) => <NavigationLink iconOnly={iconOnly} key={item.href} {...item} pathname={pathname} />)}
          </nav>
          <div className="mt-auto space-y-3 border-t border-border pt-3">
            {!iconOnly ? <UserIdentity user={user} /> : null}
            <div className={cn("flex items-center justify-center gap-1", iconOnly ? "flex-col" : "justify-start")}>
              {sidebarTools ? inbox : null}
              {sidebarTools ? <QuickWorkLogButton /> : null}
              <ThemeToggle />
              <Button aria-label="Cerrar sesión" onClick={() => void signOut({ callbackUrl: "/login" })} size="icon" type="button" variant="ghost">
                <LogOutIcon aria-hidden="true" />
              </Button>
            </div>
          </div>
        </aside>

        <main id="main-content" tabIndex={-1} className="min-w-0 flex-1 pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0 has-[.workspace-page]:bg-card">
          {!sidebarTools && <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-card px-4 md:px-6">
            <div className="flex items-center gap-2.5" data-testid="mobile-brand">
              <BrandMark className="w-14" />
              <span className="border-l pl-2.5 text-xs font-semibold text-muted-foreground">Registro de tarea</span>
            </div>
            <div className="flex items-center gap-1"><QuickWorkLogButton labeled />{inbox}</div>
          </header>}
          <div className="content-container w-full min-w-0 px-3.5 py-4 md:px-4 xl:px-6 xl:py-5 has-[.workspace-page]:px-4 md:has-[.workspace-page]:px-7 md:has-[.workspace-page]:py-7 xl:has-[.workspace-page]:px-10 xl:has-[.workspace-page]:py-9">{children}</div>
        </main>

        <Drawer onOpenChange={setMoreOpen} open={moreOpen && viewportMode === "mobile"}>
        <nav aria-label="Navegación móvil" className="fixed inset-x-0 bottom-0 z-40 grid border-t border-border bg-card pb-[env(safe-area-inset-bottom)] min-[768px]:hidden" style={{ gridTemplateColumns: `repeat(${navigationItems.length + 1}, minmax(0, 1fr))` }}>
          {navigationItems.map((item) => <NavigationLink compact key={item.href} {...item} pathname={pathname} />)}
          <DrawerTrigger render={<Button aria-label="Más" className={cn("mx-1 my-1 flex h-auto min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[0.6875rem] font-medium text-muted-foreground")} type="button" variant="ghost" />}>
            <MenuIcon aria-hidden="true" className="size-5" />
            Más
          </DrawerTrigger>
        </nav>

          <DrawerContent>
            <DrawerHeader className="text-left">
              <DrawerTitle>Cuenta y opciones</DrawerTitle>
              <DrawerDescription className="sr-only">Destinos adicionales y preferencias de cuenta.</DrawerDescription>
              <DrawerClose render={<Button className="absolute top-2 right-3" aria-label="Cerrar opciones" size="icon-sm" variant="ghost" />}><XIcon aria-hidden="true" /></DrawerClose>
            </DrawerHeader>
            <div className="space-y-4 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <UserIdentity user={user} />
              <div className="flex items-center gap-2 border-t border-border pt-3">
                <ThemeToggle />
                <Button className="flex-1" onClick={() => void signOut({ callbackUrl: "/login" })} type="button" variant="outline">
                  <LogOutIcon aria-hidden="true" /> Cerrar sesión
                </Button>
              </div>
            </div>
          </DrawerContent>
      </Drawer>
        {viewportMode === "tablet" ? <SheetContent aria-label="Navegación" className="w-60! max-w-60! gap-4 p-3" side="left">
          <SheetHeader className="px-2 pt-2"><BrandMark className="mb-2 w-20" /><SheetTitle>Navegación</SheetTitle><SheetDescription>Planifica, registra y coordina.</SheetDescription></SheetHeader>
          <nav aria-label="Navegación ampliada" className="space-y-1">{navigationItems.map((item) => <NavigationLink key={item.href} {...item} onNavigate={() => setExpandedPath(null)} pathname={pathname} />)}</nav>
          <div className="mt-auto border-t border-border pt-4"><UserIdentity user={user} /></div>
        </SheetContent> : null}
      </div>
      </Sheet>
    </TooltipProvider>
    </QuickWorkLogProvider>
  );
}
