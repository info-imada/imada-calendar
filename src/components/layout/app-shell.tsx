"use client";

import { ImadaLogo } from "@/components/layout/imada-logo";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SignOutButton } from "@/features/authentication/sign-out-button";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import {
  CalendarDaysIcon,
  ChevronRightIcon,
  ClipboardCheckIcon,
  KeyRoundIcon,
  MenuIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  SettingsIcon,
  XIcon,
} from "lucide-react";

import {
  QuickWorkLogButton,
  QuickWorkLogProvider,
} from "@/features/work-logs/quick-work-log-action";
import { ThemeToggle } from "@/components/providers/theme-toggle";
import {
  NotificationInbox,
  type NotificationInboxData,
} from "@/features/notifications/notification-inbox";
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
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
  PopoverClose,
} from "@/components/ui/popover";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  TooltipProvider,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useViewportMode } from "@/hooks/use-mobile";

type AppShellUser = {
  email: string | null;
  name: string | null;
  timezone?: string;
};

type AppShellProps = {
  canAccessAdministration: boolean;
  canAccessCalendar?: boolean;
  canAccessWorkLogs?: boolean;
  canQuickWorkLog?: boolean;
  children: ReactNode;
  user: AppShellUser;
  notificationInbox?: NotificationInboxData;
};

const primaryItems = [
  { href: "/calendar", icon: CalendarDaysIcon, label: "Calendario" },
  {
    href: "/work-logs",
    icon: ClipboardCheckIcon,
    label: "Registro de tarea",
    mobileLabel: "Registro",
  },
  {
    href: "/settings",
    icon: SettingsIcon,
    label: "Administración",
    mobileLabel: "Admin.",
  },
] as const;

function initials(user: AppShellUser) {
  const source = user.name?.trim() || user.email?.split("@")[0] || "Usuario";
  return source
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

function isCurrentRoute(pathname: string, href: string) {
  return (
    pathname === href ||
    (href === "/calendar" && (pathname === "/" || pathname === "/dashboard"))
  );
}

function NavigationLink({
  compact = false,
  iconOnly = false,
  onNavigate,
  href,
  icon: Icon,
  label,
  mobileLabel,
  pathname,
}: {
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
        active && "bg-primary/10 text-(--brand-ink) font-semibold",
        iconOnly && "justify-center px-2",
        compact &&
          "mx-0.5 my-1 min-h-12 flex-col justify-center gap-0.5 rounded-lg px-1 py-1 text-[0.6875rem] leading-tight",
      )}
      href={href}
      prefetch={false}
    >
      <Icon aria-hidden="true" className="size-5 shrink-0" />
      <span
        className={
          compact ? "max-w-full truncate" : iconOnly ? "sr-only" : "min-w-0"
        }
      >
        {compact ? (mobileLabel ?? label) : label}
      </span>
    </Link>
  );
  return iconOnly ? (
    <Tooltip>
      <TooltipTrigger render={link} />
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  ) : (
    link
  );
}

function UserIdentity({
  user,
  compact = false,
  truncate = false,
}: {
  user: AppShellUser;
  compact?: boolean;
  truncate?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex min-w-0 items-center gap-3",
        truncate && "flex-1 overflow-hidden",
      )}
    >
      <Avatar className={cn("size-9 shrink-0", compact && "size-8")}>
        <AvatarFallback className="bg-primary/12 text-xs font-semibold text-(--brand-ink)">
          {initials(user)}
        </AvatarFallback>
      </Avatar>
      {!compact && (
        <div className="min-w-0">
          <p
            className={cn(
              "text-sm font-semibold leading-snug",
              truncate ? "truncate" : "wrap-anywhere",
            )}
            title={truncate ? (user.name ?? undefined) : undefined}
          >
            {user.name || "Usuario"}
          </p>
          <p
            className={cn(
              "text-xs text-muted-foreground",
              truncate ? "truncate" : "wrap-anywhere",
            )}
            title={truncate ? (user.email ?? undefined) : undefined}
          >
            {user.email}
          </p>
        </div>
      )}
    </div>
  );
}

function AccountOptions({
  user,
  onNavigate,
}: {
  user: AppShellUser;
  onNavigate: () => void;
}) {
  return (
    <div className="min-h-0 overflow-y-auto overscroll-contain px-2 pb-[max(.5rem,env(safe-area-inset-bottom))]">
      <div className="border-b border-border-subtle px-3 py-3">
        <UserIdentity user={user} />
      </div>
      <div className="py-1">
        <Link
          className="flex min-h-11 min-w-0 items-center gap-2 rounded-lg px-3 text-sm font-medium hover:bg-muted"
          href="/change-password"
          onClick={onNavigate}
          prefetch={false}
        >
          <KeyRoundIcon
            aria-hidden="true"
            className="size-4 shrink-0 text-muted-foreground"
          />
          Cambiar contraseña
          <ChevronRightIcon
            aria-hidden="true"
            className="ml-auto size-4 shrink-0 text-muted-foreground"
          />
        </Link>
        <ThemeToggle menuRow />
      </div>
      <div className="border-t border-border-subtle pt-1">
        <SignOutButton menuRow />
      </div>
    </div>
  );
}

const preferenceKey = "imada:sidebar-collapsed";
function subscribePreference(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener("imada-sidebar", callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("imada-sidebar", callback);
  };
}
function readPreference() {
  try {
    return localStorage.getItem(preferenceKey) === "true";
  } catch {
    return false;
  }
}
function serverPreference() {
  return false;
}

export function AppShell({
  canAccessAdministration,
  canAccessCalendar = true,
  canAccessWorkLogs = false,
  canQuickWorkLog = false,
  children,
  notificationInbox = { unreadCount: 0, items: [] },
  user,
}: AppShellProps) {
  const pathname = usePathname();
  const viewportMode = useViewportMode();
  const [moreOpen, setMoreOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [expandedPath, setExpandedPath] = useState<string | null>(null);
  const collapsed = useSyncExternalStore(
    subscribePreference,
    readPreference,
    serverPreference,
  );
  const tabletOpen = viewportMode === "tablet" && expandedPath === pathname;
  const iconOnly = viewportMode !== "desktop" || collapsed;
  const sidebarTools = viewportMode !== "mobile";
  function toggleDesktop() {
    try {
      localStorage.setItem(preferenceKey, String(!collapsed));
    } catch {
      /* Storage may be disabled by browser policy. */
    }
    window.dispatchEvent(new Event("imada-sidebar"));
  }
  const navigationItems = primaryItems.filter(({ href }) =>
    href === "/calendar"
      ? canAccessCalendar
      : href === "/work-logs"
        ? canAccessWorkLogs
        : href === "/settings"
          ? canAccessAdministration
          : true,
  );

  const toggleLabel = collapsed ? "Expandir navegación" : "Contraer navegación";
  const ToggleIcon = collapsed ? PanelLeftOpenIcon : PanelLeftCloseIcon;
  const navigationToggle =
    viewportMode === "tablet" ? (
      <SheetTrigger
        render={
          <Button
            aria-label="Expandir navegación"
            size="icon"
            variant="ghost"
          />
        }
      >
        <PanelLeftOpenIcon aria-hidden="true" />
      </SheetTrigger>
    ) : (
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              aria-label={toggleLabel}
              onClick={toggleDesktop}
              size="icon"
              variant="ghost"
            />
          }
        >
          <ToggleIcon aria-hidden="true" />
        </TooltipTrigger>
        <TooltipContent>{toggleLabel}</TooltipContent>
      </Tooltip>
    );
  const inbox = (
    <NotificationInbox
      initialData={notificationInbox}
      timezone={user.timezone}
    />
  );
  const currentIsWorkLog = isCurrentRoute(pathname, "/work-logs");
  const navigationGroups = [
    {
      label: "Operación",
      items: navigationItems.filter(
        ({ href }) => href === "/work-logs" || href === "/calendar",
      ),
    },
    {
      label: "Gestión",
      items: navigationItems.filter(({ href }) => href === "/settings"),
    },
  ];

  return (
    <QuickWorkLogProvider enabled={canQuickWorkLog}>
      <TooltipProvider>
        <Sheet
          open={tabletOpen}
          onOpenChange={(open) => setExpandedPath(open ? pathname : null)}
        >
          <div
            className="flex min-h-svh min-w-0 bg-background"
            data-testid="app-shell"
            data-viewport-mode={viewportMode}
          >
            <a
              className="sr-only fixed top-2 left-2 z-100 rounded-lg bg-popover p-3 text-sm focus:not-sr-only"
              href="#main-content"
            >
              Saltar al contenido
            </a>
            <aside
              aria-label="Barra lateral"
              data-collapsed={iconOnly}
              className={cn(
                "sticky top-0 hidden h-svh w-16 shrink-0 flex-col overflow-y-auto border-r border-border-subtle bg-sidebar px-2 py-3 text-sidebar-foreground min-[768px]:flex",
                !iconOnly && "min-[1280px]:w-52 min-[1280px]:px-3",
              )}
            >
              <div
                className={cn(
                  "mb-5 flex items-center justify-between",
                  iconOnly && "flex-col gap-1",
                )}
              >
                <Link
                  aria-label={
                    canAccessCalendar
                      ? "Ir al Calendario"
                      : "Ir al Registro de tarea"
                  }
                  className={cn(
                    "flex min-h-11 items-center justify-center rounded-lg",
                    !iconOnly && "min-w-0 flex-1",
                  )}
                  href={canAccessCalendar ? "/calendar" : "/work-logs"}
                  prefetch={false}
                >
                  <ImadaLogo
                    decorative
                    size={iconOnly ? "compact" : "sidebar"}
                  />
                </Link>
                {sidebarTools ? navigationToggle : null}
              </div>
              <nav aria-label="Navegación principal" className="space-y-4">
                {navigationGroups
                  .filter(({ items }) => items.length)
                  .map(({ label, items }) => (
                    <div
                      aria-label={label}
                      className="space-y-1"
                      key={label}
                      role="group"
                    >
                      {!iconOnly && (
                        <p
                          aria-hidden="true"
                          className="px-3 pb-1 text-xs font-medium text-muted-foreground"
                        >
                          {label}
                        </p>
                      )}
                      {items.map((item) => (
                        <NavigationLink
                          iconOnly={iconOnly}
                          key={item.href}
                          {...item}
                          pathname={pathname}
                        />
                      ))}
                    </div>
                  ))}
              </nav>
              <div className="mt-auto space-y-2 pt-4">
                <div
                  className={cn(
                    "flex items-center gap-1",
                    iconOnly && "flex-col",
                  )}
                >
                  {sidebarTools ? inbox : null}
                  {sidebarTools && !currentIsWorkLog ? (
                    <QuickWorkLogButton />
                  ) : null}
                </div>
                <Popover
                  modal="trap-focus"
                  open={sidebarTools && accountOpen}
                  onOpenChange={setAccountOpen}
                >
                  <PopoverTrigger
                    render={
                      <Button
                        aria-label="Mi cuenta"
                        className={cn(
                          "h-auto min-h-11 w-full border-t border-border-subtle px-1.5 py-1.5",
                          !iconOnly && "justify-between text-left",
                        )}
                        variant="ghost"
                      />
                    }
                  >
                    <UserIdentity
                      compact={iconOnly}
                      truncate={!iconOnly}
                      user={user}
                    />
                    {!iconOnly && (
                      <ChevronRightIcon
                        aria-hidden="true"
                        className="text-muted-foreground"
                      />
                    )}
                  </PopoverTrigger>
                  <PopoverContent
                    aria-label="Mi cuenta"
                    align="end"
                    side="right"
                    className="w-[min(18rem,calc(100vw-5rem))] gap-0 p-0"
                  >
                    <div className="flex items-center justify-between gap-1 px-4 pt-1">
                      <PopoverTitle className="font-semibold">
                        Mi cuenta
                      </PopoverTitle>
                      <PopoverClose
                        render={
                          <Button
                            aria-label="Cerrar opciones"
                            size="icon-sm"
                            variant="ghost"
                          />
                        }
                      >
                        <XIcon aria-hidden="true" />
                      </PopoverClose>
                    </div>
                    <AccountOptions
                      onNavigate={() => setAccountOpen(false)}
                      user={user}
                    />
                  </PopoverContent>
                </Popover>
              </div>
            </aside>

            <main
              id="main-content"
              tabIndex={-1}
              className="min-w-0 flex-1 pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0 has-[.workspace-page]:bg-card"
            >
              {!sidebarTools && (
                <header className="sticky top-0 z-30 flex min-h-12 items-center justify-between border-b border-border-subtle bg-card px-4 pt-[env(safe-area-inset-top)] md:px-6">
                  <div
                    className="flex items-center gap-2.5"
                    data-testid="mobile-brand"
                  >
                    <ImadaLogo size="mobile" />
                  </div>
                  <div className="flex items-center gap-1">
                    {!currentIsWorkLog && <QuickWorkLogButton labeled />}
                    {inbox}
                  </div>
                </header>
              )}
              <div className="content-container w-full min-w-0 px-4 py-3 md:px-5 md:py-4 xl:px-6 xl:py-5 has-[.workspace-page]:px-4 md:has-[.workspace-page]:px-6 md:has-[.workspace-page]:py-5 xl:has-[.workspace-page]:px-8 xl:has-[.workspace-page]:py-6">
                {children}
              </div>
            </main>

            <Drawer
              onOpenChange={setMoreOpen}
              open={moreOpen && viewportMode === "mobile"}
            >
              <nav
                aria-label="Navegación móvil"
                className="fixed inset-x-0 bottom-0 z-40 grid border-t border-border-subtle bg-card pb-[env(safe-area-inset-bottom)] min-[768px]:hidden"
                style={{
                  gridTemplateColumns: `repeat(${navigationItems.length + 1}, minmax(0, 1fr))`,
                }}
              >
                {navigationItems.map((item) => (
                  <NavigationLink
                    compact
                    key={item.href}
                    {...item}
                    pathname={pathname}
                  />
                ))}
                <DrawerTrigger
                  render={
                    <Button
                      aria-label="Más"
                      className={cn(
                        "mx-1 my-1 flex h-auto min-h-12 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1 text-[0.6875rem] font-medium text-muted-foreground",
                      )}
                      type="button"
                      variant="ghost"
                    />
                  }
                >
                  <MenuIcon aria-hidden="true" className="size-5" />
                  Más
                </DrawerTrigger>
              </nav>

              <DrawerContent>
                <DrawerHeader className="flex-row items-center justify-between gap-2 px-5 pt-2 text-left">
                  <DrawerTitle>Mi cuenta</DrawerTitle>
                  <DrawerDescription className="sr-only">
                    Preferencias y seguridad de la cuenta.
                  </DrawerDescription>
                  <DrawerClose
                    render={
                      <Button
                        aria-label="Cerrar opciones"
                        className="size-11"
                        size="icon"
                        variant="ghost"
                      />
                    }
                  >
                    <XIcon aria-hidden="true" />
                  </DrawerClose>
                </DrawerHeader>
                <AccountOptions
                  onNavigate={() => setMoreOpen(false)}
                  user={user}
                />
              </DrawerContent>
            </Drawer>
            {viewportMode === "tablet" ? (
              <SheetContent
                aria-label="Navegación"
                className="w-60! max-w-60! gap-4 p-3"
                side="left"
              >
                <SheetHeader className="px-2 pt-2">
                  <ImadaLogo className="mb-2" size="drawer" />
                  <SheetTitle>Navegación</SheetTitle>
                  <SheetDescription>
                    Planifica, registra y coordina.
                  </SheetDescription>
                </SheetHeader>
                <nav aria-label="Navegación ampliada" className="space-y-1">
                  {navigationItems.map((item) => (
                    <NavigationLink
                      key={item.href}
                      {...item}
                      onNavigate={() => setExpandedPath(null)}
                      pathname={pathname}
                    />
                  ))}
                </nav>
                <div className="mt-auto border-t border-border pt-4">
                  <UserIdentity user={user} />
                </div>
              </SheetContent>
            ) : null}
          </div>
        </Sheet>
      </TooltipProvider>
    </QuickWorkLogProvider>
  );
}
