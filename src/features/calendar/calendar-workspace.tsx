"use client";

import { cn } from "@/lib/utils";

import { useClientReady } from "@/hooks/use-client-ready";

import {
  addDays,
  addMonths,
  addWeeks,
  endOfWeek,
  endOfMonth,
  format,
  startOfWeek,
  startOfMonth,
  startOfDay,
  isSameDay,
} from "date-fns";
import { es } from "date-fns/locale";
import { TZDate } from "@date-fns/tz";
import { DateTime } from "luxon";
import { calendarCivilDay, pickerCivilDay } from "@/lib/dates/activity-time";
import { effectiveTimezone, timezoneLabel, zonedTime } from "@/lib/dates/timezone";
import {
  CalendarDaysIcon,
  ClipboardCheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  Clock3Icon,
  FilterIcon,
  PlusIcon,
  UsersIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  Calendar as BigCalendar,
  luxonLocalizer,
  type DateHeaderProps,
  type EventProps,
  type SlotInfo,
  type ShowMoreProps,
  type View,
} from "react-big-calendar";

import { FilterBar, OperationalToolbar, PageContainer } from "@/components/product/page";
import { ResponsiveSheet } from "@/components/product/forms";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { SearchInput } from "@/components/product/search-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ActivityFormPanel } from "@/features/activities/activity-form-panel";
import { ActivityDetailPanel } from "@/features/activities/activity-detail-panel";
import { AgendaView } from "@/features/agenda/agenda-view";
import type {
  ActivityPresentation,
  ActivityWorkspaceModel,
} from "@/features/activities/activity-types";
import {
  ALL_CALENDAR_FILTER,
  UNASSIGNED_RESOURCE_ID,
  buildCalendarEvents,
  buildTechnicianResources,
  clearCalendarFilters,
  countCalendarFilters,
  matchesCalendarSearch,
  parseCalendarNavigation,
  storeCalendarNavigation,
  type CalendarMode,
  type CalendarNavigationState,
  calendarEventsOnDay,
  isOutsideOperatingHours,
  type CalendarEvent,
  type CalendarFilterState,
} from "@/features/calendar/calendar-model";
import { WeeklySchedule } from "@/features/calendar/weekly-schedule";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  formatWorkLogIndicator,
  normalizeActivityTitle,
  normalizeCustomerDisplayName,
} from "@/lib/presentation/formatters";

export type { CalendarMode } from "@/features/calendar/calendar-model";

const CALENDAR_NAVIGATION_EVENT = "calendar:navigation-change";
function subscribeCalendarNavigation(callback: () => void) {
  window.addEventListener("popstate", callback);
  window.addEventListener(CALENDAR_NAVIGATION_EVENT, callback);
  return () => {
    window.removeEventListener("popstate", callback);
    window.removeEventListener(CALENDAR_NAVIGATION_EVENT, callback);
  };
}
function calendarNavigationSnapshot() { return window.location.search; }

function calendarLocalizer(zone: string | undefined) {
  const localizer = luxonLocalizer({
    fromJSDate: (date: Date) => DateTime.fromJSDate(date, { zone }),
    local: () => DateTime.now().setZone(zone ?? "local"),
    min: DateTime.min,
    max: DateTime.max,
  }, { firstDayOfWeek: 1 });
  // The localizer already performs day arithmetic in the selected zone.
  // Avoid subtracting a day when that zone is ahead of the browser.
  return Object.assign(localizer, { segmentOffset: 0 });
}

const messages = {
  allDay: "Todo el día",
  date: "Fecha",
  day: "Día",
  event: "Tarea",
  month: "Mes",
  next: "Siguiente",
  noEventsInRange: "No hay tareas en este rango.",
  previous: "Anterior",
  showMore: (total: number) => `+${total} más`,
  time: "Hora",
  today: "Hoy",
  tomorrow: "Mañana",
  week: "Semana",
  work_week: "Semana laboral",
  yesterday: "Ayer",
};

function getInitialDate(model: ActivityWorkspaceModel) {
  const firstActivity = [...model.activities].sort((left, right) =>
    left.startsAt.localeCompare(right.startsAt),
  )[0];
  return firstActivity ? new Date(firstActivity.startsAt) : new Date();
}

function getCalendarTitle(date: Date, mode: Exclude<CalendarMode, "agenda">) {
  if (mode === "month") return format(date, "MMMM yyyy", { locale: es });
  if (mode === "week") {
    const firstDay = startOfWeek(date, { locale: es });
    const lastDay = endOfWeek(date, { locale: es });
    return `${format(firstDay, "d MMM", { locale: es })} — ${format(lastDay, "d MMM yyyy", { locale: es })}`;
  }
  return format(date, "EEEE d 'de' MMMM", { locale: es });
}

function moveDate(date: Date, direction: -1 | 1, mode: Exclude<CalendarMode, "agenda">) {
  if (mode === "month") return addMonths(date, direction);
  if (mode === "week") return addWeeks(date, direction);
  return addDays(date, direction);
}

function CalendarEventContent({ event }: EventProps<CalendarEvent>) {
  const workLog = event.activity.workLog;
  const indicator = workLog
    ? formatWorkLogIndicator(workLog.status, workLog.sync.isOutOfSync)
    : null;
  return (
    <div className="min-w-0 leading-tight">
      <span className="sr-only">
        {format(event.start, "EEEE d 'de' MMMM", { locale: es })} · {event.allDay ? "Todo el día" : `${format(event.start, "HH:mm")} a ${format(event.end, "HH:mm")}`}
      </span>
      <div className="flex min-w-0 flex-1 items-start gap-1">
        <p className="min-w-0 flex-1 truncate font-semibold">{normalizeActivityTitle(event.title)}</p>
        {workLog && indicator ? <Tooltip><TooltipTrigger render={<span role="img" aria-label={indicator.label} className={indicator.tone === "danger" ? "text-destructive" : indicator.tone === "success" ? "text-[var(--success)]" : indicator.tone === "warning" ? "text-[var(--warning)]" : "text-muted-foreground"}><ClipboardCheckIcon aria-hidden="true" className="size-3" /></span>} /><TooltipContent>{indicator.label}</TooltipContent></Tooltip> : null}
      </div>
      <p className="mt-0.5 truncate text-[10px] opacity-80">{!event.allDay && `${format(event.start, "HH:mm")} · `}{event.activity.status.name} · {event.activity.assignedTo?.name || "Sin asignar"}</p>
      {event.activity.customer && <p className="truncate text-[10px] opacity-80">{normalizeCustomerDisplayName(event.activity.customer.name)}</p>}
    </div>
  );
}

function CalendarDateHeader({ date, drilldownView, label, onDrillDown }: DateHeaderProps) {
  const day = format(date, "EEEE d 'de' MMMM 'de' yyyy", { locale: es });
  return drilldownView
    ? <Button type="button" variant="ghost" className="rbc-button-link h-auto min-h-7 min-w-7 px-1 text-xs" aria-label={`Ver semana del ${day}`} onClick={onDrillDown}>{label}</Button>
    : <time dateTime={format(date, "yyyy-MM-dd")} aria-label={day}>{label}</time>;
}

const calendarComponents = { event: CalendarEventContent, month: { dateHeader: CalendarDateHeader } };
const calendarFormats = {
  dayFormat: (value: Date) => format(value, "EEE d", { locale: es }),
  dayHeaderFormat: (value: Date) => format(value, "EEEE d 'de' MMMM", { locale: es }),
  monthHeaderFormat: (value: Date) => format(value, "MMMM yyyy", { locale: es }),
  timeGutterFormat: (value: Date) => format(value, "HH:mm", { locale: es }),
  weekdayFormat: (value: Date) => format(value, "EEE", { locale: es }),
};
const calendarViews: View[] = ["month", "week"];

function CompactEventList({ events, onOpen, overlaps, groupedByTechnician, localZones }: {
  events: CalendarEvent[];
  onOpen: (activity: ActivityPresentation) => void;
  overlaps?: ReadonlyMap<string, number>;
  groupedByTechnician?: boolean;
  localZones?: ReadonlyMap<string, string>;
}) {
  return (
    <div className="divide-y divide-border-subtle border-t border-border-subtle">
      {events.map((event) => {
        const overlapCount = overlaps?.get(event.id) ?? 0;
        const localZone = localZones?.get(event.resourceId);
        const localTime = localZone && !event.allDay ? `${zonedTime(event.activity.startsAt, localZone)}–${zonedTime(event.activity.endsAt, localZone)} · ${timezoneLabel(localZone)}` : null;
        return (
        <Button
          aria-label={normalizeActivityTitle(event.title) ?? "Tarea"}
          aria-description={[
            event.allDay ? "Todo el día" : `${format(event.start, "HH:mm")} a ${format(event.end, "HH:mm")}`,
            event.activity.assignedTo?.name || event.activity.assignedTo?.email || "Sin asignar",
            event.activity.status.name,
            overlapCount ? `${overlapCount} en paralelo` : undefined,
          ].filter(Boolean).join(" · ")}
          className="h-auto min-h-16 w-full items-start justify-start gap-3 rounded-none px-2 py-2.5 text-left whitespace-normal"
          key={event.id}
          onClick={() => onOpen(event.activity)}
          type="button"
          variant="ghost"
        >
          <span className="w-16 shrink-0 text-xs tabular-nums text-muted-foreground">
            {event.allDay ? "Todo el día" : <><time dateTime={event.activity.startsAt}>{format(event.start, "HH:mm")}</time><span className="block">–{format(event.end, "HH:mm")}</span></>}
          </span>
          <span className="min-w-0 flex-1 space-y-1">
            <span className="block break-words font-medium">{normalizeActivityTitle(event.title)}</span>
            <span className="block text-xs text-muted-foreground">
              {!groupedByTechnician && (event.activity.assignedTo?.name || event.activity.assignedTo?.email || "Sin asignar")}
              {event.activity.customer ? `${groupedByTechnician ? "" : " · "}${normalizeCustomerDisplayName(event.activity.customer.name)}` : ""}
              {localTime && <span className="block tabular-nums">{localTime}</span>}
            </span>
            <span className="flex flex-wrap gap-x-2 gap-y-1 text-xs text-muted-foreground">
              <Badge variant="outline">{event.activity.status.name}</Badge>
              {["HIGH", "CRITICAL"].includes(event.activity.priority.code) && <span>Prioridad {event.activity.priority.name.toLocaleLowerCase("es")}</span>}
              {overlapCount > 0 ? <Badge variant="secondary">{overlapCount} en paralelo</Badge> : null}
              {isOutsideOperatingHours(event) ? <span className="text-[var(--warning)]">Fuera del horario operativo</span> : null}
              {event.activity.workLog ? <span>{formatWorkLogIndicator(event.activity.workLog.status, event.activity.workLog.sync.isOutOfSync).label}</span> : null}
            </span>
          </span>
          <ChevronRightIcon aria-hidden="true" className="mt-1 size-4 shrink-0 text-muted-foreground" />
        </Button>
      ); })}
    </div>
  );
}

function getCalendarEventProps(event: CalendarEvent) {
  return {
    className: `calendar-event-status-${event.activity.status.code.toLocaleLowerCase().replaceAll("_", "-")}`,
    style: {
      borderLeftColor: event.activity.priority.color,
      color: "var(--foreground)",
    },
  };
}

function FilterSelect({
  label,
  onValueChange,
  options,
  value,
}: {
  label: string;
  onValueChange: (value: string) => void;
  options: { label: string; value: string }[];
  value: string;
}) {
  return (
    <Select
      onValueChange={(nextValue) => onValueChange(nextValue ?? ALL_CALENDAR_FILTER)}
      value={value}
    >
      <SelectTrigger aria-label={label} className="min-h-11 w-full">
        <SelectValue>{options.find((option) => option.value === value)?.label}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function CalendarWorkspace({
  initialActivityId,
  initialDate,
  initialMode = "agenda",
  initialSearch = "",
  model,
}: {
  initialActivityId?: string;
  initialDate?: string;
  initialMode?: CalendarMode;
  initialSearch?: string;
  model: ActivityWorkspaceModel;
}) {
  const isMobile = useIsMobile();
  const zone = model.viewerTimezone;
  const localizer = useMemo(() => calendarLocalizer(zone), [zone]);
  const [initialInstant] = useState(() => initialDate ? new Date(initialDate) : getInitialDate(model));
  const fallbackDate = useMemo(() => zone ? new TZDate(initialInstant.getTime(), zone) : initialInstant, [initialInstant, zone]);
  const query = useSyncExternalStore(subscribeCalendarNavigation, calendarNavigationSnapshot, () => initialSearch);
  const personalCalendar = model.showTechnicians === false;
  const navigation = useMemo(() => {
    const state = parseCalendarNavigation(query, fallbackDate, initialMode, zone);
    if (personalCalendar && state.mode !== "technician" && !new URLSearchParams(query).has("technicianId")) {
      state.filters.technicianId = model.currentUserId;
    }
    return state;
  }, [query, fallbackDate, initialMode, zone, personalCalendar, model.currentUserId]);
  const { date, filters, mode } = navigation;
  const { countryId, technicianId, search, statusId, priorityId, customerId } = filters;
  const [showFullDay, setShowFullDay] = useState(false);
  const [showDailyList, setShowDailyList] = useState(false);
  const [compareTechnicians, setCompareTechnicians] = useState(false);
  const compactSchedule = isMobile || showDailyList;
  const [formOpen, setFormOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [editingActivity, setEditingActivity] = useState<ActivityPresentation | null>(null);
  const [selectedActivity, setSelectedActivity] = useState<ActivityPresentation | null>(null);
  const [eventList, setEventList] = useState<{ title: string; events: CalendarEvent[] } | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<{ end: Date; start: Date } | null>(null);
  const periodRange = mode === "month"
    ? { start: startOfWeek(startOfMonth(date), { locale: es }), end: addWeeks(startOfWeek(endOfMonth(date), { locale: es }), 1) }
    : mode === "week"
      ? { start: startOfWeek(date, { locale: es }), end: addWeeks(startOfWeek(date, { locale: es }), 1) }
      : { start: startOfDay(date), end: addDays(startOfDay(date), 1) };
  const periodStart = new Date(periodRange.start.getTime()).toISOString();
  const periodEnd = new Date(periodRange.end.getTime()).toISOString();
  const remotePeriod = Boolean(model.supportsServerSearch && mode !== "agenda");
  const [periodRevision, retryPeriod] = useState(0);
  const [period, setPeriod] = useState<{
    start: string; end: string; revision: number; overview: ActivityPresentation[];
    result: { success: true; activities: ActivityPresentation[] } | { success: false };
  }>();
  const currentPeriod = period?.start === periodStart && period.end === periodEnd &&
    period.revision === periodRevision && period.overview === model.activities ? period.result : undefined;
  const periodActivities = remotePeriod && currentPeriod?.success ? currentPeriod.activities : model.activities;
  useEffect(() => {
    if (!remotePeriod) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ start: periodStart, end: periodEnd });
    const settle = (result: NonNullable<typeof period>["result"]) => {
      if (!controller.signal.aborted) {
        setPeriod({ start: periodStart, end: periodEnd, revision: periodRevision, overview: model.activities, result });
      }
    };
    void fetch(`/api/calendar/period?${params}`, { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok || response.redirected) throw new Error("CALENDAR_PERIOD_UNAVAILABLE");
        const { activities } = await response.json() as { activities: ActivityPresentation[] };
        settle({ success: true, activities });
      })
      .catch(() => settle({ success: false }));
    return () => controller.abort();

  }, [model.activities, periodEnd, periodRevision, periodStart, remotePeriod]);

  function updateNavigation(next: Partial<CalendarNavigationState>) {
    const url = new URL(window.location.href);
    url.search = storeCalendarNavigation(url.search, { ...navigation, ...next }).toString();
    window.history.replaceState(window.history.state, "", url);
    window.dispatchEvent(new Event(CALENDAR_NAVIGATION_EVENT));
  }

  function setFilters(next: CalendarFilterState | ((current: CalendarFilterState) => CalendarFilterState)) {
    updateNavigation({ filters: typeof next === "function" ? next(filters) : next });
  }

  function setDate(next: Date | ((current: Date) => Date)) {
    const value = typeof next === "function" ? next(date) : next;
    updateNavigation({ date: zone ? new TZDate(value.getTime(), zone) : value });
  }

  function changeMode(nextMode: string) {
    if (nextMode === "agenda" || nextMode === "month" || nextMode === "week" || nextMode === "technician") updateNavigation({ mode: nextMode });
  }

  const events = useMemo(
    () => buildCalendarEvents({ ...model, activities: periodActivities }, { countryId, technicianId }),
    [countryId, model, periodActivities, technicianId],
  );
  const searchedEvents = useMemo(() => {
    return events.filter(({ activity }) =>
      (!statusId || statusId === ALL_CALENDAR_FILTER || activity.status.id === statusId)
      && (!priorityId || priorityId === ALL_CALENDAR_FILTER || activity.priority.id === priorityId)
      && (!customerId || customerId === ALL_CALENDAR_FILTER || activity.customer?.id === customerId)
      && matchesCalendarSearch(activity, search));
  }, [events, priorityId, search, statusId, customerId]);
  const customerOptions = useMemo(() => {
    const customers = new Map<string, string>();
    for (const { customer } of periodActivities) {
      if (customer) customers.set(customer.id, customer.name);
    }
    return [...customers].map(([value, label]) => ({ label, value })).sort((a, b) => a.label.localeCompare(b.label, "es"));
  }, [periodActivities]);
  const visibleEvents = useMemo(() => {
    if (mode === "agenda") return searchedEvents;
    if (compactSchedule || mode === "technician") return calendarEventsOnDay(searchedEvents, date);
    const range = mode === "month"
      ? { start: startOfWeek(startOfMonth(date), { locale: es }), end: addWeeks(startOfWeek(endOfMonth(date), { locale: es }), 1) }
      : { start: startOfWeek(date, { locale: es }), end: addWeeks(startOfWeek(date, { locale: es }), 1) };
    return searchedEvents
      .filter((event) => event.end > range.start && event.start < range.end)
      .sort((left, right) => left.start.getTime() - right.start.getTime());
  }, [date, searchedEvents, compactSchedule, mode]);
  const calendarOverlays = useMemo(() => ({
    ...calendarComponents,
    showMore: function ShowMore({ slotDate, count, events }: ShowMoreProps<CalendarEvent>) {
      const title = format(slotDate, "EEEE d 'de' MMMM", { locale: es });
      return <Button className="rbc-button-link rbc-show-more h-auto min-h-7 justify-start px-1" size="xs" title={title} type="button" variant="ghost" onClick={event => {
        event.stopPropagation();
        event.currentTarget.focus({ preventScroll: true });
        setEventList({ title, events: calendarEventsOnDay(events, slotDate) });
      }}>+{count} más</Button>;
    },
  }), []);
  const allResources = useMemo(() => buildTechnicianResources(model), [model]);
  const resources = useMemo(() => {
    if (technicianId === ALL_CALENDAR_FILTER) return allResources;
    return allResources.filter((resource) => resource.id === technicianId);
  }, [allResources, technicianId]);
  const localZones = useMemo(() => new Map(allResources.flatMap(resource => resource.timezone ? [[resource.id, resource.timezone] as const] : [])), [allResources]);
  const currentView: View = mode === "week" ? "week" : "month";
  const dayEventsByTechnician = useMemo(() => {
    const groups = new Map<string, CalendarEvent[]>();
    if (mode === "technician") {
      for (const event of visibleEvents) {
        const group = groups.get(event.resourceId) ?? [];
        group.push(event);
        groups.set(event.resourceId, group);
      }
    }
    return groups;
  }, [mode, visibleEvents]);
  const clientReady = useClientReady();
  const activeFilterCount = countCalendarFilters(filters);
  const secondaryFilterCount = countCalendarFilters({
    ...filters, search: "", technicianId: personalCalendar ? ALL_CALENDAR_FILTER : technicianId,
  });
  const outsideHoursCount = visibleEvents.filter(isOutsideOperatingHours).length;
  const technicianCount = resources.filter((resource) => resource.id !== UNASSIGNED_RESOURCE_ID && dayEventsByTechnician.has(resource.id)).length;
  const comparedEvents = useMemo(() => {
    if (mode !== "technician" || !compareTechnicians) return null;
    const events = [...visibleEvents].sort((left, right) => Number(right.allDay) - Number(left.allDay) || left.start.getTime() - right.start.getTime());
    const overlaps = new Map(events.filter(event => !event.allDay).map(event => [event.id, events.filter(other =>
      !other.allDay && other.id !== event.id && other.start < event.end && other.end > event.start,
    ).length]));
    return { events, overlaps };
  }, [compareTechnicians, mode, visibleEvents]);
  const noCatalog = !model.countries.length
    || !model.types.length
    || !model.statuses.length
    || !model.priorities.length;

  function openCreate(start?: Date, end?: Date) {
    const nextStart = start ?? (() => {
      const value = startOfDay(date);
      value.setHours(9, 0, 0, 0);
      return value;
    })();
    const nextEnd = end ?? new Date(nextStart.getTime() + 2 * 60 * 60 * 1000);
    setEditingActivity(null);
    setSelectedSlot({ start: nextStart, end: nextEnd });
    setFormOpen(true);
  }

  function openActivity(activity: ActivityPresentation) {
    setSelectedActivity(activity);
    setDetailOpen(true);
  }

  function clearFilters() {
    setFilters(clearCalendarFilters());
  }

  return (
    <PageContainer className="workspace-page w-full gap-3 md:gap-4">
      <header className="flex min-w-0 items-center justify-between gap-2">
        <div><h1 className="page-heading-compact">Calendario</h1>{zone && <p className="text-xs text-muted-foreground">Hora de {timezoneLabel(effectiveTimezone(zone))}</p>}</div>
        {model.canCreate ? (
          <Button className="min-h-11 px-3" aria-label="Agendar tarea" disabled={noCatalog} onClick={() => openCreate()}>
            <PlusIcon aria-hidden="true" />
            Agendar tarea
          </Button>
        ) : null}
      </header>

      {noCatalog && mode !== "agenda" ? (
        <Alert variant="destructive">
          <CalendarDaysIcon className="size-4" />
          <AlertTitle>Catálogos incompletos</AlertTitle>
          <AlertDescription>Solicita a administración que complete los catálogos para programar tareas.</AlertDescription>
        </Alert>
      ) : null}

      <OperationalToolbar
        context={
          <Tabs
            className="w-full"
            onValueChange={changeMode}
            value={mode}
          >
            <TabsList aria-label="Vista del calendario" variant="line" className={cn("grid w-full gap-0 border-b border-border-subtle p-0 max-[429px]:[&_svg]:hidden md:inline-flex md:w-fit", personalCalendar && mode !== "technician" ? "grid-cols-3" : "grid-cols-4")}>
              <TabsTrigger className="min-h-11 rounded-none px-2 text-xs xl:min-h-9 data-active:border-transparent data-active:font-semibold after:bg-brand md:px-4 md:text-sm" value="agenda"><ClipboardCheckIcon aria-hidden="true" />Agenda</TabsTrigger>
              <TabsTrigger className="min-h-11 rounded-none px-2 text-xs xl:min-h-9 data-active:border-transparent data-active:font-semibold after:bg-brand md:px-4 md:text-sm" value="month"><CalendarDaysIcon aria-hidden="true" />Mes</TabsTrigger>
              <TabsTrigger className="min-h-11 rounded-none px-2 text-xs xl:min-h-9 data-active:border-transparent data-active:font-semibold after:bg-brand md:px-4 md:text-sm" value="week"><Clock3Icon aria-hidden="true" />Semana</TabsTrigger>
              {(!personalCalendar || mode === "technician") && <TabsTrigger className="min-h-11 rounded-none px-2 text-xs xl:min-h-9 data-active:border-transparent data-active:font-semibold after:bg-brand md:px-4 md:text-sm" value="technician"><UsersIcon aria-hidden="true" />Técnicos</TabsTrigger>}
            </TabsList>
          </Tabs>
        }
        label="Herramientas del calendario"
        className="gap-2 xl:flex-row xl:items-center xl:justify-between"
        controlsClassName="grid grid-cols-[minmax(0,1fr)_auto] border-0 pt-0 md:flex md:flex-nowrap xl:w-[min(100%,28rem)]"
      >
        {mode !== "agenda" ? <>
          <SearchInput disabled={!clientReady} aria-label="Buscar tareas" className="w-full md:w-auto md:flex-1 xl:max-w-sm" onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))} placeholder="Buscar tarea" type="search" value={search} />
          <FilterBar
          activeCount={secondaryFilterCount}
          triggerClassName="md:w-auto md:shrink-0"
          shortLabel="Filtros"
          label="Filtrar calendario"
          onReset={() => setFilters((current) => ({ ...clearCalendarFilters(), search: current.search, ...(personalCalendar && { technicianId: current.technicianId }) }))}
          progressive
        >
          {!personalCalendar && <FilterSelect
            label="Filtrar calendario por técnico"
            onValueChange={(value) => setFilters((current) => ({ ...current, technicianId: value }))}
            options={[
              { label: "Todos los técnicos", value: ALL_CALENDAR_FILTER },
              ...allResources.map((resource) => ({ label: resource.title, value: resource.id })),
            ]}
            value={technicianId}
          />}
          <FilterSelect
            label="Filtrar calendario por cliente"
            onValueChange={value => setFilters(current => ({ ...current, customerId: value }))}
            options={[{ label: "Todos los clientes", value: ALL_CALENDAR_FILTER }, ...customerOptions]}
            value={customerId ?? ALL_CALENDAR_FILTER}
          />
          <FilterSelect
            label="Filtrar calendario por estado"
            onValueChange={value => setFilters(current => ({ ...current, statusId: value }))}
            options={[{ label: "Todos los estados", value: ALL_CALENDAR_FILTER }, ...model.statuses.map(status => ({ label: status.name, value: status.id }))]}
            value={statusId ?? ALL_CALENDAR_FILTER}
          />
          <FilterSelect
            label="Filtrar calendario por prioridad"
            onValueChange={value => setFilters(current => ({ ...current, priorityId: value }))}
            options={[{ label: "Todas las prioridades", value: ALL_CALENDAR_FILTER }, ...model.priorities.map(priority => ({ label: priority.name, value: priority.id }))]}
            value={priorityId ?? ALL_CALENDAR_FILTER}
          />
        </FilterBar></> : null}
      </OperationalToolbar>
      {mode !== "agenda" && personalCalendar && mode !== "technician" && (
        <div className="flex flex-wrap gap-1" role="group" aria-label="Tareas visibles">
          <Button size="sm" aria-pressed={technicianId === model.currentUserId} variant={technicianId === model.currentUserId ? "secondary" : "ghost"}
            onClick={() => setFilters(current => ({ ...current, technicianId: model.currentUserId }))}>Mis tareas</Button>
          <Button size="sm" aria-pressed={technicianId === ALL_CALENDAR_FILTER} variant={technicianId === ALL_CALENDAR_FILTER ? "secondary" : "ghost"}
            onClick={() => setFilters(current => ({ ...current, technicianId: ALL_CALENDAR_FILTER }))}>Todas las tareas</Button>
        </div>
      )}
      {mode !== "agenda" && secondaryFilterCount > 0 && <div className="flex flex-wrap items-center gap-1.5" aria-label="Filtros aplicados">
        {([
          ["technicianId", personalCalendar ? undefined : allResources.find(technician => technician.id === technicianId)?.title],
          ["customerId", customerOptions.find(customer => customer.value === customerId)?.label ?? (customerId && customerId !== ALL_CALENDAR_FILTER ? "Cliente seleccionado" : undefined)],
          ["statusId", model.statuses.find(status => status.id === statusId)?.name],
          ["priorityId", model.priorities.find(priority => priority.id === priorityId)?.name],
        ] as const).map(([key, label]) => label && <Button key={key} aria-label={`Quitar filtro: ${label}`} className="h-auto min-h-8 rounded-full px-2.5" size="sm" type="button" variant="secondary" onClick={() => setFilters(current => ({ ...current, [key]: ALL_CALENDAR_FILTER }))}>{label}<XIcon aria-hidden="true" /></Button>)}
      </div>}

      <div hidden={mode !== "agenda"}>
        <AgendaView embedded initialActivityId={initialActivityId} model={model} />
      </div>
      {mode !== "agenda" ? (
      <section aria-busy={remotePeriod && !currentPeriod} aria-label="Tareas del calendario" className="min-w-0 space-y-3">
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 border-b border-border-subtle pb-2 xl:flex xl:flex-wrap">
            <h2 className="min-w-0 flex-1 capitalize font-display text-sm font-semibold sm:text-base">
              {compactSchedule && mode === "week" ? format(date, "EEEE d 'de' MMMM", { locale: es }) : getCalendarTitle(date, mode)}
            </h2>
            <div aria-label="Navegación de fechas" className="flex shrink-0 items-center rounded-lg bg-muted/70 p-0.5" role="group">
              <Button aria-label={compactSchedule && mode !== "month" ? "Día anterior" : "Periodo anterior"} onClick={() => setDate((current) => compactSchedule && mode !== "month" ? addDays(current, -1) : moveDate(current, -1, mode))} className="size-11 xl:size-9" size="icon" variant="ghost"><ChevronLeftIcon aria-hidden="true" /></Button>
              <Button onClick={() => setDate(new Date())} className="min-h-11 xl:min-h-9" variant="ghost">Hoy</Button>
              <Button aria-label={compactSchedule && mode !== "month" ? "Día siguiente" : "Periodo siguiente"} onClick={() => setDate((current) => compactSchedule && mode !== "month" ? addDays(current, 1) : moveDate(current, 1, mode))} className="size-11 xl:size-9" size="icon" variant="ghost"><ChevronRightIcon aria-hidden="true" /></Button>
            </div>
            <div className="col-span-2 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              {remotePeriod && !currentPeriod
                ? <span className="text-xs text-muted-foreground">Actualizando periodo…</span>
                : visibleEvents.length > 0 && <span className="text-xs tabular-nums text-muted-foreground">{visibleEvents.length} {visibleEvents.length === 1 ? "tarea" : "tareas"}</span>}
              {mode === "technician" ? (
                <Badge variant="outline">{technicianCount} {technicianCount === 1 ? "técnico con tarea" : "técnicos con tarea"}{dayEventsByTechnician.has(UNASSIGNED_RESOURCE_ID) ? " · Sin asignar" : ""}</Badge>
              ) : null}
              {mode === "technician" ? <Button aria-pressed={compareTechnicians} className="min-h-11 xl:min-h-9" onClick={() => setCompareTechnicians((current) => !current)} size="sm" variant="outline">Comparar horarios</Button> : null}
              {!isMobile && (mode === "month" || mode === "week") ? <Button aria-pressed={showDailyList} disabled={!clientReady} onClick={() => setShowDailyList((current) => !current)} size="sm" variant="outline">Lista diaria</Button> : null}
              {!compactSchedule && mode === "week" ? <Button aria-label={showFullDay ? "Mostrar horario operativo" : "Mostrar día completo"} onClick={() => setShowFullDay((current) => !current)} size="sm" variant="ghost">{showFullDay ? "Horario operativo" : "Ver día completo"}</Button> : null}
            </div>
          </div>

          {remotePeriod && currentPeriod?.success === false && (
            <div className="flex flex-wrap items-center gap-2 text-sm" role="status">
              <span>No se pudo actualizar el periodo. Vuelve a intentar para consultar los datos más recientes.</span>
              <Button variant="outline" onClick={() => retryPeriod(revision => revision + 1)}>Reintentar</Button>
            </div>
          )}

          {outsideHoursCount > 0 && mode !== "month" ? (
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground" role="status">
              <Clock3Icon aria-hidden="true" className="size-4" />
              {outsideHoursCount} {outsideHoursCount === 1 ? "tarea fuera" : "tareas fuera"} del horario operativo (07:00–20:00).
              {!compactSchedule && mode === "week" && !showFullDay ? <span>Usa «Ver día completo» para ver todo el horario.</span> : null}
            </p>
          ) : null}

          {isMobile && mode === "technician" ? <FilterSelect label="Seleccionar técnico" onValueChange={(value) => setFilters((current) => ({ ...current, technicianId: value }))} options={[{ label: "Todos los técnicos", value: ALL_CALENDAR_FILTER }, ...allResources.map((resource) => ({ label: resource.title, value: resource.id }))]} value={technicianId} /> : null}

          {compactSchedule && mode === "week" ? (
            <div role="group" aria-label="Seleccionar día de la semana" className="grid grid-cols-7 gap-1">
              {Array.from({ length: 7 }, (_, index) => addDays(startOfWeek(date, { locale: es }), index)).map((day) => (
                <Button
                  aria-label={`${format(day, "EEEE d 'de' MMMM", { locale: es })}, ${calendarEventsOnDay(searchedEvents, day).length} tareas`}
                  aria-pressed={isSameDay(day, date)}
                  className="h-auto min-h-14 min-w-0 flex-col gap-1 px-0 text-xs"
                  key={day.toISOString()}
                  onClick={() => setDate(day)}
                  variant={isSameDay(day, date) ? "default" : "ghost"}
                >
                  <span className="capitalize">{format(day, "EEEEE", { locale: es })}</span>
                  <span>{format(day, "d")}</span>
                  <span className="text-[10px]">{calendarEventsOnDay(searchedEvents, day).length || "–"}</span>
                </Button>
              ))}
            </div>
          ) : null}

          <div className={compactSchedule && mode === "month" ? "grid min-w-0 items-start gap-4 md:grid-cols-[minmax(18rem,22rem)_minmax(0,1fr)]" : "min-w-0"}>
          {compactSchedule && mode === "month" ? (
            <Calendar
              aria-label="Seleccionar fecha del calendario"
              className="w-full bg-transparent p-0 [--cell-size:2.5rem]"
              classNames={{ month_caption: "sr-only", month: "w-full space-y-1", day: "relative w-full p-0 text-center", week: "mt-0.5 flex w-full", day_button: "aspect-auto h-11 min-h-11 min-w-0 data-[selected-single=true]:bg-primary/15 data-[selected-single=true]:text-(--brand-ink) data-[selected-single=true]:font-semibold" }}
              hideNavigation
              labels={{ labelDayButton: (day) => `${format(day, "EEEE d 'de' MMMM 'de' yyyy", { locale: es })}, ${calendarEventsOnDay(searchedEvents, day).length} tareas` }}
              locale={es}
              mode="single"
              modifiers={{ scheduled: (day) => calendarEventsOnDay(searchedEvents, day).length > 0 }}
              modifiersClassNames={{ scheduled: "underline decoration-primary decoration-2 underline-offset-4" }}
              month={date}
              onMonthChange={setDate}
              onSelect={(nextDate) => { if (nextDate) setDate(zone ? calendarCivilDay(pickerCivilDay(nextDate), zone, 12) : nextDate); }}
              required
              selected={date}
            />
          ) : null}
          <div className="min-w-0 space-y-3">
          {compactSchedule && mode === "month" ? <h3 className="text-sm font-semibold capitalize">{format(date, "EEEE d 'de' MMMM", { locale: es })}</h3> : null}
          {visibleEvents.length === 0 && (!remotePeriod || currentPeriod?.success) ? (
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg bg-muted/55 px-3 py-2.5 text-sm" role="status">
              <span className="flex min-w-0 items-center gap-2 text-muted-foreground">
                {activeFilterCount > 0 ? <FilterIcon aria-hidden="true" className="size-4 shrink-0" /> : <CalendarDaysIcon aria-hidden="true" className="size-4 shrink-0" />}
                {activeFilterCount > 0 ? "Sin tareas para estos filtros" : compactSchedule && mode === "month" ? "Sin tareas este día" : "Sin tareas en este periodo"}
              </span>
              {activeFilterCount > 0 && <Button className="min-h-11 xl:min-h-8" onClick={clearFilters} size="sm" variant="ghost">Limpiar filtros</Button>}
            </div>
          ) : null}

          {comparedEvents ? (
            <div>
              <p className="mb-2 text-xs text-muted-foreground">Escala común: {timezoneLabel(effectiveTimezone(zone))}. Cada fila muestra también la hora local del técnico cuando está configurada.</p>
              <CompactEventList events={comparedEvents.events} overlaps={comparedEvents.overlaps} localZones={localZones} onOpen={openActivity} />
            </div>
          ) : mode === "technician" ? (
              <div role="group" aria-label="Tareas por técnico" className="grid min-w-0 items-start gap-x-6 gap-y-5 lg:grid-cols-2">
                {resources.map((resource) => {
                  const resourceEvents = dayEventsByTechnician.get(resource.id);
                  if (!resourceEvents?.length) return null;
                  return (
                    <section aria-label={resource.title} className="min-w-0" key={resource.id}>
                      <header className="mb-2 flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
                        <h3 className="wrap-anywhere text-sm font-semibold">{resource.title}</h3>
                        <Badge variant="secondary">{resourceEvents.length}</Badge>
                        {resource.timezone && <span className="text-xs text-muted-foreground">{timezoneLabel(resource.timezone)}</span>}
                      </header>
                      <CompactEventList events={resourceEvents} groupedByTechnician onOpen={openActivity} />
                    </section>
                  );
                })}
              </div>
          ) : compactSchedule ? (
            <CompactEventList events={visibleEvents} onOpen={openActivity} />
          ) : mode === "week" ? <WeeklySchedule date={date} events={visibleEvents} fullDay={showFullDay} onCreate={model.canCreate ? openCreate : undefined} onOpen={openActivity} onSelectDay={setDate} zone={zone} /> : <div className="calendar-surface rounded-lg" data-mode={mode}>
            <BigCalendar<CalendarEvent>
              components={calendarOverlays}
              culture="es"
              date={date}
              dayLayoutAlgorithm="no-overlap"
              endAccessor="end"
              eventPropGetter={getCalendarEventProps}
              events={searchedEvents}
              formats={calendarFormats}
              getDrilldownView={(_date, view) => view === "week" ? null : "week"}
              localizer={localizer}
              min={zone ? calendarCivilDay("2026-01-01", zone, showFullDay ? 0 : 7) : new Date(1970, 0, 1, showFullDay ? 0 : 7)}
              max={zone ? new TZDate(2026, 0, 1, showFullDay ? 23 : 19, 59, zone) : new Date(1970, 0, 1, showFullDay ? 23 : 19, 59)}
              scrollToTime={zone ? calendarCivilDay("2026-01-01", zone, 8) : new Date(1970, 0, 1, 8)}
              longPressThreshold={180}
              messages={messages}
              onDrillDown={(nextDate) => {
                updateNavigation({ date: nextDate, mode: "week" });
              }}
              onNavigate={setDate}
              onSelectEvent={(event) => openActivity(event.activity)}
              onSelectSlot={(slot: SlotInfo) => {
                if (model.canCreate) openCreate(slot.start, slot.end);
              }}
              doShowMoreDrillDown={false}
              showMultiDayTimes
              selectable={model.canCreate}
              startAccessor="start"
              step={30}
              timeslots={2}
              toolbar={false}
              view={currentView}
              views={calendarViews}
            />
          </div>}
          </div>
          </div>
      </section>
      ) : null}

      <ResponsiveSheet open={Boolean(eventList)} onOpenChange={open => { if (!open) setEventList(null); }} title={eventList?.title ?? "Tareas del día"}>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-4 pb-4">
          <CompactEventList events={eventList?.events ?? []} onOpen={openActivity} />
        </div>
      </ResponsiveSheet>
      <ActivityFormPanel
        activity={editingActivity}
        initialEndsAt={selectedSlot?.end}
        initialStartsAt={selectedSlot?.start}
        model={model}
        onOpenChange={setFormOpen}
        open={formOpen}
      />
      <ActivityDetailPanel
        activity={selectedActivity}
        key={selectedActivity?.id ?? "none"}
        model={model}
        onEdit={(activity) => {
          setDetailOpen(false);
          setSelectedSlot(null);
          setEditingActivity(activity);
          setFormOpen(true);
        }}
        onOpenChange={setDetailOpen}
        open={detailOpen}
      />
    </PageContainer>
  );
}
