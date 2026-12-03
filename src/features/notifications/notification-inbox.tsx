"use client";

import { toast } from "sonner";
import { CollectionPagination } from "@/components/product/collection-pagination";
import Link from "next/link";
import { BellIcon, CheckCheckIcon, XIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import {
  markAllNotificationsRead,
  markNotificationRead,
} from "@/app/actions/notifications";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Popover, PopoverClose, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTime } from "@/lib/presentation/formatters";
import { cn } from "@/lib/utils";

export type NotificationInboxData = {
  unavailable?: boolean;
  page?: number;
  hasNextPage?: boolean;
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

async function fetchInbox(
  mode: "all" | "count" = "all",
  page = 1,
): Promise<NotificationInboxData | Pick<NotificationInboxData, "unreadCount">> {
  const response = await fetch(`/api/notifications?mode=${mode}&limit=10&page=${page}`, {
    cache: "no-store",
  });
  if (!response.ok) throw new Error("NOTIFICATION_INBOX_UNAVAILABLE");
  return response.json() as Promise<
    NotificationInboxData | Pick<NotificationInboxData, "unreadCount">
  >;
}

function relativeTime(value: string, now: number, timezone: string) {
  const minutes = Math.round((new Date(value).getTime() - now) / 60_000);
  const formatter = new Intl.RelativeTimeFormat("es", {
    numeric: "auto",
    style: "short",
  });
  if (Math.abs(minutes) < 60) return formatter.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return formatter.format(hours, "hour");
  const days = Math.round(hours / 24);
  return Math.abs(days) < 7
    ? formatter.format(days, "day")
    : formatDateTime(value, timezone);
}

function safeInboxHref(href: string | null) {
  return href?.startsWith("/") &&
    !href.startsWith("//") &&
    !href.startsWith("/\\")
    ? href
    : null;
}

function NotificationItems({
  data,
  now,
  onOpen,
  timezone,
}: {
  data: NotificationInboxData;
  now: number | null;
  onOpen: (id: string) => void;
  timezone: string;
}) {
  if (!data.items.length) {
    return (
      <p className="px-4 py-7 text-center text-sm leading-6 text-muted-foreground">
        No tienes notificaciones recientes.
      </p>
    );
  }
  return (
    <div className="divide-y divide-border-subtle">
      {[...data.items]
        .sort((a, b) => Number(!b.readAt) - Number(!a.readAt))
        .map((notification) => {
          const href = safeInboxHref(notification.href);
          const absoluteTime = formatDateTime(notification.createdAt, timezone);
          const content = (
            <>
              <div className="flex min-w-0 items-start gap-2.5">
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-1.5 size-2 shrink-0 rounded-full",
                    !notification.readAt && "bg-primary",
                  )}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2">
                    <p
                      className={cn(
                        "min-w-0 wrap-anywhere text-sm leading-5",
                        !notification.readAt ? "font-semibold" : "font-medium",
                      )}
                    >
                      {notification.title}
                    </p>
                    {!notification.readAt ? (
                      <span className="rounded-md bg-primary/10 px-1.5 py-0.5 text-xs font-medium text-[var(--brand-ink)]">
                        No leída
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 wrap-anywhere text-sm leading-5 text-muted-foreground">
                    {notification.body}
                  </p>
                  <time
                    className="mt-1 block text-xs text-muted-foreground"
                    dateTime={notification.createdAt}
                    title={absoluteTime}
                  >
                    {now === null
                      ? absoluteTime
                      : relativeTime(notification.createdAt, now, timezone)}
                  </time>
                </div>
              </div>
            </>
          );
          const className = cn(
            "block min-h-11 w-full px-4 py-3 text-left whitespace-normal transition-colors hover:bg-muted/70 focus-visible:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            !notification.readAt && "bg-primary/[0.04]",
          );
          return href ? (
            <Link
              className={className}
              href={href}
              key={notification.id}
              onClick={() => onOpen(notification.id)}
            >
              {content}
            </Link>
          ) : (
            <Button
              className={className}
              key={notification.id}
              onClick={() => onOpen(notification.id)}
              type="button"
              variant="ghost"
            >
              {content}
            </Button>
          );
        })}
    </div>
  );
}

function InboxBody({
  data,
  error,
  loading,
  markingAll,
  now,
  onMarkAllRead,
  onOpen,
  onRetry,
  onPage,
  timezone,
}: {
  data: NotificationInboxData;
  error: boolean;
  loading: boolean;
  markingAll: boolean;
  now: number | null;
  onMarkAllRead: () => void;
  onOpen: (id: string) => void;
  onRetry: () => void;
  onPage: (page: number) => void;
  timezone: string;
}) {
  const page = data.page ?? 1;
  const pagination = page > 1 || data.hasNextPage ? <div className="px-4"><CollectionPagination label="Páginas de notificaciones" page={page} pending={loading} canNext={Boolean(data.hasNextPage)} onPrevious={() => onPage(page - 1)} onNext={() => onPage(page + 1)} /></div> : null;
  return (
    <>
      {data.unreadCount > 0 && <div className="flex flex-wrap items-center justify-between gap-1 border-b border-border-subtle px-4 py-2">
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {data.unreadCount} sin leer
        </p>
        <Button
          className="min-h-11 whitespace-normal"
          disabled={loading || markingAll}
          onClick={onMarkAllRead}
          size="sm"
          type="button"
          variant="ghost"
        >
          <CheckCheckIcon aria-hidden="true" /> Marcar todas como leídas
        </Button>
      </div>}
      {error ? (
        <div className="space-y-2 px-4 py-4" role="alert">
          <p className="text-sm text-destructive">
            No se pudieron actualizar las notificaciones.
          </p>
          <Button
            className="min-h-11"
            onClick={onRetry}
            size="sm"
            type="button"
            variant="outline"
          >
            Reintentar
          </Button>
        </div>
      ) : null}
      {pagination}
      {loading && !data.items.length ? (
        <div
          aria-label="Cargando notificaciones"
          className="space-y-3 p-4"
          role="status"
        >
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : (
        <NotificationItems
          data={data}
          now={now}
          onOpen={onOpen}
          timezone={timezone}
        />
      )}
      {pagination}
    </>
  );
}

export function NotificationInbox({
  initialData,
  timezone = "America/Panama",
}: {
  initialData: NotificationInboxData;
  timezone?: string;
}) {
  const [data, setData] = useState(initialData);
  const [desktopOpen, setDesktopOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [error, setError] = useState(Boolean(initialData.unavailable));
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setNow(Date.now()), 0);
    return () => window.clearTimeout(timer);
  }, []);

  const refresh = useCallback(async (mode: "all" | "count" = "all", page = 1) => {
    try {
      if (mode === "all") setLoading(true);
      const next = await fetchInbox(mode, page);
      if (mode === "all") setError(false);
      setData((current) =>
        mode === "count"
          ? { ...current, unreadCount: next.unreadCount }
          : (next as NotificationInboxData),
      );
    } catch {
      setError(true);
    } finally {
      if (mode === "all") setLoading(false);
    }
  }, []);

  useEffect(() => {
    const refreshOnFocus = () => {
      if (document.visibilityState === "visible") {
        setNow(Date.now());
        void refresh("count");
      }
    };
    const interval = window.setInterval(refreshOnFocus, 60_000);
    window.addEventListener("focus", refreshOnFocus);
    document.addEventListener("visibilitychange", refreshOnFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshOnFocus);
      document.removeEventListener("visibilitychange", refreshOnFocus);
    };
  }, [refresh]);

  const openItem = useCallback(async (id: string) => {
    try {
      const result = await markNotificationRead({ notificationId: id });
      if (!result.success) {
        setError(true);
        return;
      }
    } catch {
      setError(true);
      return;
    }
    setData((current) => ({
      ...current,
      unreadCount: current.items.some((item) => item.id === id && !item.readAt)
        ? Math.max(0, current.unreadCount - 1)
        : current.unreadCount,
      items: current.items.map((item) =>
        item.id === id
          ? { ...item, readAt: item.readAt ?? new Date().toISOString() }
          : item,
      ),
    }));
  }, []);

  const markAllRead = useCallback(async () => {
    setMarkingAll(true);
    setError(false);
    try {
      const result = await markAllNotificationsRead();
      if (!result.success) {
        setError(true);
        return;
      }
      setData((current) => ({
        ...current,
        unreadCount: 0,
        items: current.items.map((item) => ({
          ...item,
          readAt: item.readAt ?? new Date().toISOString(),
        })),
      }));
      toast.success("Notificaciones marcadas como leídas.");
    } catch {
      setError(true);
    } finally {
      setMarkingAll(false);
    }
  }, []);

  const trigger = (
    <Button
      aria-label={
        data.unreadCount
          ? `Notificaciones, ${data.unreadCount} sin leer`
          : "Notificaciones"
      }
      className="relative size-11"
      size="icon"
      type="button"
      variant="ghost"
    >
      <BellIcon aria-hidden="true" />
      {data.unreadCount ? (
        <span className="absolute -right-0.5 -top-0.5 grid min-w-4 place-items-center rounded-full bg-primary px-1 text-[0.625rem] font-semibold leading-4 text-primary-foreground">
          {data.unreadCount > 99 ? "99+" : data.unreadCount}
        </span>
      ) : null}
    </Button>
  );

  return (
    <>
      <div className="hidden md:block">
        <Popover
          onOpenChange={(open) => {
            setDesktopOpen(open);
            if (open) void refresh();
          }}
          modal="trap-focus"
          open={desktopOpen}
        >
          <Tooltip>
            <TooltipTrigger render={<PopoverTrigger render={trigger} />} />
            <TooltipContent>Notificaciones</TooltipContent>
          </Tooltip>
          <PopoverContent
            align="end"
            className="w-[min(26rem,calc(100vw-2rem))] gap-0 overflow-hidden p-0"
          >
              <div className="flex items-center justify-between gap-2 border-b border-border-subtle px-4 py-2">
                <PopoverTitle className="font-display text-base font-semibold">Notificaciones</PopoverTitle>
                <PopoverClose render={<Button aria-label="Cerrar notificaciones" size="icon" variant="ghost" />}><XIcon aria-hidden /></PopoverClose>
              </div>
              <ScrollArea className="max-h-[min(32rem,calc(100dvh-7rem))]">
                <InboxBody
                  data={data}
                  error={error}
                  loading={loading}
                  markingAll={markingAll}
                  now={now}
                  onMarkAllRead={markAllRead}
                  onOpen={openItem}
                  onRetry={() => void refresh("all", data.page)}
                  onPage={(page) => void refresh("all", page)}
                  timezone={timezone}
                />
              </ScrollArea>
          </PopoverContent>
        </Popover>
      </div>
      <div className="md:hidden">
        <Button
          aria-label={
            data.unreadCount
              ? `Notificaciones, ${data.unreadCount} sin leer`
              : "Notificaciones"
          }
          className="relative size-11"
              onClick={() => {
            setMobileOpen(true);
            void refresh();
          }}
          size="icon"
          type="button"
          variant="ghost"
        >
          <BellIcon aria-hidden="true" />
          {data.unreadCount ? (
            <span className="absolute -right-0.5 -top-0.5 grid min-w-4 place-items-center rounded-full bg-primary px-1 text-[0.625rem] font-semibold leading-4 text-primary-foreground">
              {data.unreadCount > 99 ? "99+" : data.unreadCount}
            </span>
          ) : null}
        </Button>
        <Drawer onOpenChange={setMobileOpen} open={mobileOpen}>
          <DrawerContent className="max-h-[min(85dvh,calc(100dvh-env(safe-area-inset-top)-1rem))] pb-[env(safe-area-inset-bottom)]">
            <DrawerHeader className="relative pr-14 text-left">
              <DrawerTitle>Notificaciones</DrawerTitle>
              <DrawerClose
                aria-label="Cerrar notificaciones"
                className="absolute right-2 top-2 grid size-11 place-items-center rounded-lg hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <XIcon aria-hidden="true" className="size-4" />
              </DrawerClose>
            </DrawerHeader>
            <ScrollArea className="min-h-0 flex-1">
              <InboxBody
                data={data}
                error={error}
                loading={loading}
                  markingAll={markingAll}
                now={now}
                onMarkAllRead={markAllRead}
                onOpen={(id) => {
                  openItem(id);
                  setMobileOpen(false);
                }}
                onRetry={() => void refresh("all", data.page)}
                  onPage={(page) => void refresh("all", page)}
                timezone={timezone}
              />
            </ScrollArea>
          </DrawerContent>
        </Drawer>
      </div>
    </>
  );
}
