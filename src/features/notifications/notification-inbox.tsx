"use client";

import Link from "next/link";
import { BellIcon, CheckCheckIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { markAllNotificationsRead, markNotificationRead } from "@/app/actions/notifications";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTime } from "@/lib/presentation/formatters";
import { cn } from "@/lib/utils";

export type NotificationInboxData = {
  unreadCount: number;
  items: Array<{
    id: string;
    title: string;
    body: string;
    href: string | null;
    readAt: string | null;
    createdAt: string;
  }>;
};

async function fetchInbox(mode: "all" | "count" = "all"): Promise<NotificationInboxData | Pick<NotificationInboxData, "unreadCount">> {
  const response = await fetch(`/api/notifications?mode=${mode}&limit=10`, { cache: "no-store" });
  if (!response.ok) throw new Error("NOTIFICATION_INBOX_UNAVAILABLE");
  return response.json() as Promise<NotificationInboxData | Pick<NotificationInboxData, "unreadCount">>;
}

function NotificationItems({
  data,
  onOpen,
  timezone,
}: {
  data: NotificationInboxData;
  onOpen: (id: string) => void;
  timezone: string;
}) {
  if (!data.items.length) {
    return <p className="px-4 py-10 text-center text-sm text-muted-foreground">No tienes notificaciones recientes.</p>;
  }
  return (
    <div className="divide-y divide-border">
      {data.items.map((notification) => {
        const content = (
          <>
            <div className="flex min-w-0 items-start gap-2">
              {!notification.readAt ? <span aria-label="No leída" className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" /> : <span className="mt-1.5 size-2 shrink-0" />}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{notification.title}</p>
                <p className="line-clamp-2 text-xs text-muted-foreground">{notification.body}</p>
                <p className="mt-1 text-xs text-muted-foreground">{formatDateTime(notification.createdAt, timezone)}</p>
              </div>
            </div>
          </>
        );
        const className = cn("block w-full px-3 py-3 text-left transition-colors hover:bg-muted/70 focus-visible:bg-muted focus-visible:outline-none", !notification.readAt && "bg-primary/[0.035]");
        return notification.href ? (
          <Link className={className} href={notification.href} key={notification.id} onClick={() => onOpen(notification.id)}>{content}</Link>
        ) : (
          <Button className={className} key={notification.id} onClick={() => onOpen(notification.id)} type="button" variant="ghost">{content}</Button>
        );
      })}
    </div>
  );
}

function InboxBody({
  data,
  error,
  loading,
  onMarkAllRead,
  onOpen,
  timezone,
}: {
  data: NotificationInboxData;
  error: boolean;
  loading: boolean;
  onMarkAllRead: () => void;
  onOpen: (id: string) => void;
  timezone: string;
}) {
  return (
    <>
      <div className="flex items-center justify-between gap-3 border-b border-border px-3 py-2">
        <p className="text-xs text-muted-foreground">{data.unreadCount ? `${data.unreadCount} sin leer` : "Todo al día"}</p>
        <Button disabled={!data.unreadCount || loading} onClick={onMarkAllRead} size="sm" type="button" variant="ghost">
          <CheckCheckIcon aria-hidden="true" /> Marcar todas como leídas
        </Button>
      </div>
      {error ? <p className="px-4 py-6 text-sm text-destructive">No se pudieron actualizar las notificaciones. Inténtalo de nuevo.</p> : null}
      {loading ? <div className="space-y-3 p-4"><Skeleton className="h-16 w-full" /><Skeleton className="h-16 w-full" /><Skeleton className="h-16 w-full" /></div> : <NotificationItems data={data} onOpen={onOpen} timezone={timezone} />}
    </>
  );
}

export function NotificationInbox({ initialData, timezone = "America/Panama" }: { initialData: NotificationInboxData; timezone?: string }) {
  const [data, setData] = useState(initialData);
  const [desktopOpen, setDesktopOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  const refresh = useCallback(async (mode: "all" | "count" = "all") => {
    try {
      setError(false);
      if (mode === "all") setLoading(true);
      const next = await fetchInbox(mode);
      setData((current) => mode === "count"
        ? { ...current, unreadCount: next.unreadCount }
        : next as NotificationInboxData);
    } catch {
      setError(true);
    } finally {
      if (mode === "all") setLoading(false);
    }
  }, []);

  useEffect(() => {
    const refreshOnFocus = () => { if (document.visibilityState === "visible") void refresh("count"); };
    const interval = window.setInterval(refreshOnFocus, 60_000);
    window.addEventListener("focus", refreshOnFocus);
    document.addEventListener("visibilitychange", refreshOnFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshOnFocus);
      document.removeEventListener("visibilitychange", refreshOnFocus);
    };
  }, [refresh]);

  const openItem = useCallback((id: string) => {
    setData((current) => ({
      ...current,
      unreadCount: current.items.some((item) => item.id === id && !item.readAt) ? Math.max(0, current.unreadCount - 1) : current.unreadCount,
      items: current.items.map((item) => item.id === id ? { ...item, readAt: item.readAt ?? new Date().toISOString() } : item),
    }));
    void markNotificationRead({ notificationId: id });
  }, []);

  const markAllRead = useCallback(() => {
    setData((current) => ({ ...current, unreadCount: 0, items: current.items.map((item) => ({ ...item, readAt: item.readAt ?? new Date().toISOString() })) }));
    void markAllNotificationsRead();
  }, []);

  const trigger = (
    <Button aria-label={data.unreadCount ? `Notificaciones, ${data.unreadCount} sin leer` : "Notificaciones"} className="relative" size="icon" type="button" variant="ghost">
      <BellIcon aria-hidden="true" />
      {data.unreadCount ? <span className="absolute -right-0.5 -top-0.5 grid min-w-4 place-items-center rounded-full bg-primary px-1 text-[0.625rem] font-semibold leading-4 text-primary-foreground">{data.unreadCount > 99 ? "99+" : data.unreadCount}</span> : null}
    </Button>
  );

  return (
    <>
      <div className="hidden md:block">
        <DropdownMenu onOpenChange={(open) => { setDesktopOpen(open); if (open) void refresh(); }} open={desktopOpen}>
          <DropdownMenuTrigger render={trigger} />
          <DropdownMenuContent align="end" className="w-[min(26rem,calc(100vw-2rem))] p-0">
            <DropdownMenuGroup>
              <DropdownMenuLabel className="px-3 py-3 text-sm text-foreground">Notificaciones</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <ScrollArea className="max-h-[min(32rem,calc(100dvh-7rem))]"><InboxBody data={data} error={error} loading={loading} onMarkAllRead={markAllRead} onOpen={openItem} timezone={timezone} /></ScrollArea>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="md:hidden">
        <Button aria-label={data.unreadCount ? `Notificaciones, ${data.unreadCount} sin leer` : "Notificaciones"} className="relative" onClick={() => { setMobileOpen(true); void refresh(); }} size="icon" type="button" variant="ghost">
          <BellIcon aria-hidden="true" />
          {data.unreadCount ? <span className="absolute -right-0.5 -top-0.5 grid min-w-4 place-items-center rounded-full bg-primary px-1 text-[0.625rem] font-semibold leading-4 text-primary-foreground">{data.unreadCount > 99 ? "99+" : data.unreadCount}</span> : null}
        </Button>
        <Drawer onOpenChange={setMobileOpen} open={mobileOpen}>
          <DrawerContent className="max-h-[85dvh]">
            <DrawerHeader className="text-left"><DrawerTitle>Notificaciones</DrawerTitle><DrawerDescription>Actualizaciones relevantes para tu trabajo.</DrawerDescription></DrawerHeader>
            <ScrollArea className="min-h-0 flex-1"><InboxBody data={data} error={error} loading={loading} onMarkAllRead={markAllRead} onOpen={(id) => { openItem(id); setMobileOpen(false); }} timezone={timezone} /></ScrollArea>
            <DrawerClose className="sr-only">Cerrar notificaciones</DrawerClose>
          </DrawerContent>
        </Drawer>
      </div>
    </>
  );
}
