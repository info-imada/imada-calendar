"use client";

import {
  activityCivilDay,
  calendarCivilDay,
  pickerCivilDay,
} from "@/lib/dates/activity-time";
import {
  addCivilDays,
  civilDateAt,
  effectiveTimezone,
  zonedTime,
} from "@/lib/dates/timezone";

import { useClientReady } from "@/hooks/use-client-ready";

import { PagedCollection } from "@/components/product/paged-collection";
import {
  closestCorners,
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import {
  CalendarDaysIcon,
  ClipboardCheckIcon,
  ClipboardListIcon,
  EllipsisIcon,
  GripVerticalIcon,
  ListIcon,
  MoveRightIcon,
  PlusIcon,
  SearchIcon,
  XIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useMemo,
  useOptimistic,
  useState,
  useSyncExternalStore,
  useTransition,
  type ReactNode,
} from "react";
import { toast } from "sonner";

import {
  changeActivityStatus,
  findAgendaActivities,
} from "@/app/actions/activities";
import { CollectionPagination } from "@/components/product/collection-pagination";
import {
  ResponsiveDateRangePicker,
  type DateRange,
} from "@/components/forms/responsive-date-range-picker";
import {
  PriorityBadge,
  StatusBadge,
  UserAvatar,
  type SemanticTone,
} from "@/components/product/badges";
import {
  FilterBar,
  OperationalToolbar,
  PageContainer,
  PageHeader,
} from "@/components/product/page";
import { EmptyState } from "@/components/product/states";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { ActivityDetailPanel } from "@/features/activities/activity-detail-panel";
import { ActivityFormPanel } from "@/features/activities/activity-form-panel";
import { useIsMobile } from "@/hooks/use-mobile";
import type {
  ActivityCatalogItem,
  ActivityPresentation,
  ActivityWorkspaceModel,
} from "@/features/activities/activity-types";
import {
  AGENDA_VIEW_STORAGE_KEY,
  AGENDA_VIEW_STORAGE_EVENT,
  applyAgendaStatus,
  isAgendaViewMode,
  matchesAgendaQuickFilter,
  type AgendaQuickFilter,
  type AgendaViewMode,
} from "@/features/agenda/agenda-state";
import { formatActivityDateTime } from "@/lib/dates/format-activity-date";
import {
  formatWorkLogIndicator,
  normalizeActivityTitle,
  normalizeCustomerDisplayName,
} from "@/lib/presentation/formatters";
import { cn } from "@/lib/utils";
import { agendaMessages } from "@/messages/common";

type AgendaViewProps = {
  embedded?: boolean;
  initialActivityId?: string;
  leadingContent?: ReactNode;
  model: ActivityWorkspaceModel;
};

function subscribeToAgendaView(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(AGENDA_VIEW_STORAGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(AGENDA_VIEW_STORAGE_EVENT, callback);
  };
}

function getAgendaViewSnapshot(): AgendaViewMode {
  const stored = window.localStorage.getItem(AGENDA_VIEW_STORAGE_KEY);
  return isAgendaViewMode(stored) ? stored : "list";
}

function getServerAgendaViewSnapshot(): AgendaViewMode {
  return "list";
}

function statusTone(code: string): SemanticTone {
  if (code === "COMPLETED") return "success";
  if (code === "IN_PROGRESS") return "warning";
  if (code === "BLOCKED") return "danger";
  if (code === "CANCELLED") return "subtle";
  return "info";
}

function priorityTone(code: string): SemanticTone {
  if (code === "CRITICAL") return "critical";
  if (code === "HIGH") return "warning";
  if (code === "LOW") return "subtle";
  return "info";
}

function technicianName(activity: ActivityPresentation) {
  return (
    activity.assignedTo?.name || activity.assignedTo?.email || "Sin asignar"
  );
}

function formatDuration(activity: ActivityPresentation) {
  const minutes = Math.max(
    0,
    Math.round(
      (new Date(activity.endsAt).getTime() -
        new Date(activity.startsAt).getTime()) /
        60_000,
    ),
  );
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder ? `${hours} h ${remainder} min` : `${hours} h`;
}

function WorkLogIndicator({ activity }: { activity: ActivityPresentation }) {
  if (!activity.workLog) return null;
  const indicator = formatWorkLogIndicator(
    activity.workLog.status,
    activity.workLog.sync.isOutOfSync,
  );
  const toneClass =
    indicator.tone === "danger"
      ? "status-danger"
      : indicator.tone === "success"
        ? "status-success"
        : indicator.tone === "warning"
          ? "status-warning"
          : "status-subtle";
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Badge
            aria-label={indicator.label}
            className={toneClass}
            variant="outline"
          >
            <ClipboardCheckIcon aria-hidden="true" className="size-3" />
            <span className="sr-only">{indicator.label}</span>
          </Badge>
        }
      />
      <TooltipContent>{indicator.label}</TooltipContent>
    </Tooltip>
  );
}

function ActivityActions({
  activity,
  onMove,
  onOpen,
  statuses,
}: {
  activity: ActivityPresentation;
  onMove: (activityId: string, status: ActivityCatalogItem) => void;
  onOpen: (activity: ActivityPresentation) => void;
  statuses: ActivityCatalogItem[];
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            aria-label={`Acciones de ${normalizeActivityTitle(activity.title)}`}
            className="size-11 shrink-0 text-muted-foreground hover:bg-muted xl:size-8"
            size="icon-sm"
            variant="ghost"
          />
        }
      >
        <EllipsisIcon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem onClick={() => onOpen(activity)}>
          <ClipboardListIcon aria-hidden="true" />
          Abrir detalle
        </DropdownMenuItem>
        {activity.capabilities.canUpdate ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>Mover tarea</DropdownMenuLabel>
              {statuses.map((status) => (
                <DropdownMenuItem
                  disabled={status.id === activity.status.id}
                  key={status.id}
                  onClick={() => onMove(activity.id, status)}
                >
                  <MoveRightIcon aria-hidden="true" />
                  Mover a {status.name}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ActivityCard({
  activity,
  onMove,
  onOpen,
  statuses,
  timezone,
}: {
  activity: ActivityPresentation;
  onMove: (activityId: string, status: ActivityCatalogItem) => void;
  onOpen: (activity: ActivityPresentation) => void;
  statuses: ActivityCatalogItem[];
  timezone: string;
}) {
  const isMobile = useIsMobile();
  const { attributes, isDragging, listeners, setNodeRef, transform } =
    useDraggable({
      id: `activity:${activity.id}`,
      data: { activityId: activity.id },
      disabled: isMobile || !activity.capabilities.canUpdate,
    });
  const style = {
    transform: CSS.Translate.toString(transform),
  };

  return (
    <Card
      className={cn(
        "border-border bg-card py-0 shadow-none transition-[opacity,box-shadow,transform]",
        isDragging && "z-20 opacity-60 shadow-xl",
      )}
      ref={setNodeRef}
      style={style}
    >
      <CardContent className="space-y-2.5 p-3">
        <div className="flex items-start justify-between gap-2">
          <PriorityBadge
            label={activity.priority.name}
            tone={priorityTone(activity.priority.code)}
          />
          <WorkLogIndicator activity={activity} />
          <div className="flex items-center">
            {activity.capabilities.canUpdate && !isMobile ? (
              <Button
                {...attributes}
                {...listeners}
                aria-label={`Arrastrar ${normalizeActivityTitle(activity.title)}`}
                className="cursor-grab touch-none text-muted-foreground active:cursor-grabbing"
                size="icon-sm"
                variant="ghost"
              >
                <GripVerticalIcon aria-hidden="true" />
              </Button>
            ) : null}
            <ActivityActions
              activity={activity}
              onMove={onMove}
              onOpen={onOpen}
              statuses={statuses}
            />
          </div>
        </div>
        <Button
          className="min-h-11 w-full min-w-0 flex-col items-start justify-start whitespace-normal px-0 py-0 text-left hover:bg-transparent"
          onClick={() => onOpen(activity)}
          type="button"
          variant="ghost"
        >
          <span className="line-clamp-2 max-w-full wrap-break-word font-medium leading-snug">
            {normalizeActivityTitle(activity.title)}
          </span>
          <span className="mt-1 block text-xs text-muted-foreground">
            {activity.allDay
              ? activityCivilDay(activity, timezone) + " · Todo el día"
              : formatActivityDateTime(activity.startsAt, timezone)}{" "}
            · {formatDuration(activity)}
          </span>
        </Button>
        <div className="flex items-center gap-2 border-t border-border/70 pt-3 text-xs text-muted-foreground">
          <UserAvatar className="size-7" name={technicianName(activity)} />
          <span className="min-w-0 flex-1 truncate">
            {technicianName(activity)}
          </span>
          <span className="font-mono text-[0.6875rem]">
            {activity.customer?.name ?? "Sin cliente"}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

function StatusColumn({
  activities,
  onMove,
  onOpen,
  status,
  statuses,
  timezone,
}: {
  activities: ActivityPresentation[];
  onMove: (activityId: string, status: ActivityCatalogItem) => void;
  onOpen: (activity: ActivityPresentation) => void;
  status: ActivityCatalogItem;
  statuses: ActivityCatalogItem[];
  timezone: string;
}) {
  const { isOver, setNodeRef } = useDroppable({
    id: `status:${status.id}`,
    data: { statusId: status.id },
  });

  return (
    <section
      className={cn(
        "kanban-column min-h-0 rounded-xl border p-3 transition-colors",
        isOver && "border-primary/50 bg-primary/5",
      )}
      data-testid={`status-column-${status.code}`}
      ref={setNodeRef}
    >
      <div className="mb-3 flex items-center justify-between gap-3 px-0.5">
        <div className="min-w-0">
          <h2 className="truncate font-display text-sm font-semibold">
            {status.name}
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {activities.length === 1
              ? "1 tarea"
              : `${activities.length} tareas`}
          </p>
        </div>
        <StatusBadge
          label={String(activities.length)}
          tone={statusTone(status.code)}
        />
      </div>
      <div className="space-y-3">
        {activities.map((activity) => (
          <ActivityCard
            timezone={timezone}
            activity={activity}
            key={activity.id}
            onMove={onMove}
            onOpen={onOpen}
            statuses={statuses}
          />
        ))}
        {!activities.length ? (
          <div className="kanban-empty-dropzone grid min-h-20 place-items-center rounded-lg border border-dashed px-4 text-center text-xs text-muted-foreground">
            Arrastra una tarea aquí
          </div>
        ) : null}
      </div>
    </section>
  );
}

function ActivityKanban({
  activities,
  onMove,
  onOpen,
  statuses,
  timezone,
}: {
  activities: ActivityPresentation[];
  onMove: (activityId: string, status: ActivityCatalogItem) => void;
  onOpen: (activity: ActivityPresentation) => void;
  statuses: ActivityCatalogItem[];
  timezone: string;
}) {
  const isMobile = useIsMobile();
  const [mobileStatusId, setMobileStatusId] = useState(
    () =>
      statuses.find((item) =>
        activities.some((activity) => activity.status.id === item.id),
      )?.id ??
      statuses[0]?.id ??
      "",
  );
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 180, tolerance: 6 },
    }),
    useSensor(KeyboardSensor),
  );

  function handleDragEnd(event: DragEndEvent) {
    const activityId = event.active.data.current?.activityId;
    const statusId = event.over?.data.current?.statusId;
    const status = statuses.find((item) => item.id === statusId);
    if (typeof activityId === "string" && status) onMove(activityId, status);
  }

  if (isMobile) {
    const selectedStatus =
      statuses.find((item) => item.id === mobileStatusId) ?? statuses[0];
    const selectedActivities = activities.filter(
      (activity) => activity.status.id === selectedStatus?.id,
    );
    return (
      <div className="min-w-0 space-y-3">
        <Select
          onValueChange={(value) => setMobileStatusId(value ?? "")}
          value={selectedStatus?.id ?? ""}
        >
          <SelectTrigger
            aria-label="Estado a mostrar"
            className="min-h-11 w-full min-w-0"
          >
            <SelectValue>{selectedStatus?.name}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {statuses.map((status) => (
              <SelectItem key={status.id} value={status.id}>
                {status.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <section
          aria-label={`Tareas ${selectedStatus?.name ?? "por estado"}`}
          className="space-y-2"
        >
          {selectedActivities.map((activity) => (
            <ActivityCard
              timezone={timezone}
              activity={activity}
              key={activity.id}
              onMove={onMove}
              onOpen={onOpen}
              statuses={statuses}
            />
          ))}
          {!selectedActivities.length ? (
            <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
              No hay tareas en este estado.
            </p>
          ) : null}
        </section>
      </div>
    );
  }

  return (
    <DndContext
      collisionDetection={closestCorners}
      id="agenda-kanban"
      onDragEnd={handleDragEnd}
      sensors={sensors}
    >
      <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {statuses.map((status) => (
          <div className="snap-start" key={status.id}>
            <StatusColumn
              timezone={timezone}
              activities={activities.filter(
                (activity) => activity.status.id === status.id,
              )}
              onMove={onMove}
              onOpen={onOpen}
              status={status}
              statuses={statuses}
            />
          </div>
        ))}
      </div>
    </DndContext>
  );
}

function ActivityList({
  activities,
  newestFirst = false,
  onMove,
  onOpen,
  statuses,
  timezone,
}: {
  activities: ActivityPresentation[];
  newestFirst?: boolean;
  onMove: (activityId: string, status: ActivityCatalogItem) => void;
  onOpen: (activity: ActivityPresentation) => void;
  statuses: ActivityCatalogItem[];
  timezone: string;
}) {
  const groups = activities
    .slice()
    .sort((left, right) => left.startsAt.localeCompare(right.startsAt))
    .reduce<Map<string, ActivityPresentation[]>>((result, activity) => {
      const key = activityCivilDay(activity, timezone);
      result.set(key, [...(result.get(key) ?? []), activity]);
      return result;
    }, new Map());

  return (
    <div className="space-y-5">
      {(newestFirst
        ? [...groups.entries()].reverse()
        : [...groups.entries()]
      ).map(([date, groupedActivities]) => (
        <section
          className="@container/agenda"
          aria-labelledby={`agenda-date-${date}`}
          key={date}
        >
          <h2
            aria-label={agendaDateFormatter.format(
              new Date(`${date}T12:00:00Z`),
            )}
            className="border-b border-border pb-2 font-display"
            id={`agenda-date-${date}`}
          >
            <time dateTime={date} className="flex items-center gap-2">
              <span className="text-3xl font-bold tracking-tight tabular-nums">
                {Number(date.slice(-2))}
              </span>
              <span className="flex flex-col text-xs leading-tight">
                <span className="font-semibold capitalize">
                  {agendaWeekdayFormatter.format(new Date(`${date}T12:00:00Z`))}
                </span>
                <span className="text-muted-foreground">
                  {agendaMonthFormatter.format(new Date(`${date}T12:00:00Z`))}
                </span>
              </span>
            </time>
          </h2>
          <div className="divide-y divide-border-subtle">
            {groupedActivities.map((activity) => (
              <article
                className="flex min-w-0 items-start gap-1 py-3 md:gap-4"
                key={activity.id}
              >
                <Button
                  className="h-auto min-h-11 min-w-0 flex-1 items-start justify-start gap-3 whitespace-normal p-0 text-left hover:bg-transparent"
                  onClick={() => onOpen(activity)}
                  type="button"
                  variant="ghost"
                >
                  <span className="w-12 shrink-0 pt-0.5 text-xs leading-5 tabular-nums md:w-16">
                    {activity.allDay ? (
                      "Todo el día"
                    ) : (
                      <>
                        <time
                          className="block font-semibold"
                          dateTime={activity.startsAt}
                        >
                          {zonedTime(activity.startsAt, timezone)}
                        </time>
                        <time
                          className="block text-muted-foreground"
                          dateTime={activity.endsAt}
                        >
                          {zonedTime(activity.endsAt, timezone)}
                        </time>
                      </>
                    )}
                  </span>
                  <span className="min-w-0 flex-1 @min-[54rem]/agenda:grid @min-[54rem]/agenda:grid-cols-[minmax(10rem,2fr)_minmax(8rem,1fr)_minmax(8rem,1fr)_minmax(9rem,1fr)] @min-[54rem]/agenda:items-start @min-[54rem]/agenda:gap-4">
                    <span
                      className="block line-clamp-2 wrap-anywhere font-semibold leading-snug"
                      title={
                        normalizeActivityTitle(activity.title) ?? undefined
                      }
                    >
                      {normalizeActivityTitle(activity.title)}
                    </span>
                    <span className="mt-1 block wrap-anywhere text-xs leading-5 text-muted-foreground @min-[54rem]/agenda:mt-0 @min-[54rem]/agenda:text-sm">
                      {activity.customer ? (
                        normalizeCustomerDisplayName(activity.customer.name)
                      ) : (
                        <span className="hidden @min-[54rem]/agenda:inline">
                          Sin cliente
                        </span>
                      )}
                    </span>
                    <span className="block wrap-anywhere text-xs leading-5 @min-[54rem]/agenda:text-sm">
                      {technicianName(activity)}
                    </span>
                    <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 @min-[54rem]/agenda:mt-0">
                      <StatusBadge
                        label={activity.status.name}
                        tone={statusTone(activity.status.code)}
                      />
                      <span className="text-xs text-muted-foreground">
                        Prioridad {activity.priority.name.toLocaleLowerCase()}
                      </span>
                      <WorkLogIndicator activity={activity} />
                    </span>
                  </span>
                </Button>
                <ActivityActions
                  activity={activity}
                  onMove={onMove}
                  onOpen={onOpen}
                  statuses={statuses}
                />
              </article>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

// Match the timezone already used by activity details and date/time formatting.
const agendaDateFormatter = new Intl.DateTimeFormat("es-ES", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});
const agendaWeekdayFormatter = new Intl.DateTimeFormat("es-ES", {
  weekday: "long",
  timeZone: "UTC",
});
const agendaMonthFormatter = new Intl.DateTimeFormat("es-ES", {
  month: "long",
  timeZone: "UTC",
});
function FilterSelect({
  allLabel,
  className,
  items,
  label,
  onChange,
  value,
}: {
  allLabel: string;
  className?: string;
  items: { id: string; label: string }[];
  label: string;
  onChange: (value: string) => void;
  value: string;
}) {
  return (
    <Select onValueChange={(next) => onChange(next ?? "ALL")} value={value}>
      <SelectTrigger
        aria-label={label}
        className={cn("min-h-11 w-full min-w-0 xl:min-h-8", className)}
      >
        <SelectValue>
          {value === "ALL"
            ? allLabel
            : items.find((item) => item.id === value)?.label}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="ALL">{allLabel}</SelectItem>
        {items.map((item) => (
          <SelectItem key={item.id} value={item.id}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

type AgendaHistoryFilters = {
  query: string;
  country: string;
  customer?: string;
  technician: string;
  status: string;
  priority: string;
  quickFilter: AgendaQuickFilter;
  from?: number;
  to?: number;
};

const defaultAgendaFilters: AgendaHistoryFilters = {
  query: "",
  country: "ALL",
  technician: "ALL",
  status: "ALL",
  priority: "ALL",
  quickFilter: "all",
};
const agendaFiltersEvent = "imada:agenda-filters";
function subscribeAgendaFilters(listener: () => void) {
  window.addEventListener("popstate", listener);
  window.addEventListener(agendaFiltersEvent, listener);
  return () => {
    window.removeEventListener("popstate", listener);
    window.removeEventListener(agendaFiltersEvent, listener);
  };
}
function readAgendaFilters() {
  try {
    return (
      sessionStorage.getItem(
        "imada:agenda:" + window.location.pathname + window.location.search,
      ) ?? undefined
    );
  } catch {
    return window.history.state?.imadaAgenda as string | undefined;
  }
}
function serverAgendaFilters() {
  return undefined;
}

export function AgendaView({
  embedded = false,
  initialActivityId,
  leadingContent,
  model,
}: AgendaViewProps) {
  const timezone = effectiveTimezone(model.viewerTimezone);
  const personalAgenda = model.showTechnicians === false;
  const router = useRouter();
  const [isPersisting, startPersisting] = useTransition();
  const searchReady = useClientReady();
  const [localFilters, setLocalFilters] = useState<AgendaHistoryFilters>(
    () => ({
      ...defaultAgendaFilters,
      quickFilter: personalAgenda ? "mine" : defaultAgendaFilters.quickFilter,
    }),
  );
  const historyFilters = useSyncExternalStore(
    subscribeAgendaFilters,
    readAgendaFilters,
    serverAgendaFilters,
  );
  const filters = useMemo(
    () =>
      embedded && historyFilters
        ? (JSON.parse(historyFilters) as AgendaHistoryFilters)
        : localFilters,
    [embedded, historyFilters, localFilters],
  );
  const {
    query,
    country,
    customer,
    technician,
    status,
    priority,
    quickFilter,
    from,
    to,
  } = filters;
  const dateRange = useMemo(
    () =>
      from === undefined
        ? undefined
        : {
            from: new Date(from),
            to: to === undefined ? undefined : new Date(to),
          },
    [from, to],
  );
  const globalSearch = Boolean(
    model.supportsServerSearch &&
    (query.trim() ||
      customer ||
      quickFilter === "mine" ||
      quickFilter === "today"),
  );
  const searchKey = JSON.stringify(filters);
  const [position, setPosition] = useState({ key: "", page: 1 });
  const searchPage = position.key === searchKey ? position.page : 1;
  const [searchRevision, retrySearch] = useState(0);
  const [search, setSearch] = useState<{
    key: string;
    page: number;
    revision: number;
    overview: ActivityPresentation[];
    result: Awaited<ReturnType<typeof findAgendaActivities>>;
  }>();
  const matchingSearch =
    search?.key === searchKey &&
    search.page === searchPage &&
    search.revision === searchRevision &&
    search.overview === model.activities
      ? search.result
      : undefined;
  const searchResults =
    globalSearch && matchingSearch?.success ? matchingSearch : undefined;
  const searchPending = globalSearch && !matchingSearch;

  useEffect(() => {
    if (!globalSearch) return;
    let cancelled = false;
    const start = dateRange?.from
      ? calendarCivilDay(pickerCivilDay(dateRange.from), timezone)
      : undefined;
    const end = dateRange?.to
      ? calendarCivilDay(
          addCivilDays(pickerCivilDay(dateRange.to), 1),
          timezone,
        )
      : undefined;
    const settle = (
      result: Awaited<ReturnType<typeof findAgendaActivities>>,
    ) => {
      if (!cancelled)
        setSearch({
          key: searchKey,
          page: searchPage,
          revision: searchRevision,
          overview: model.activities,
          result,
        });
    };
    const timer = setTimeout(() => {
      findAgendaActivities({
        query: query.trim(),
        country: country === "ALL" ? undefined : country,
        customer,
        technician: technician === "ALL" ? undefined : technician,
        status: status === "ALL" ? undefined : status,
        priority: priority === "ALL" ? undefined : priority,
        quickFilter,
        from: start?.getTime(),
        to: end ? end.getTime() - 1 : undefined,
        page: searchPage,
      }).then(settle, () => settle({ success: false }));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    country,
    customer,
    dateRange,
    globalSearch,
    model.activities,
    priority,
    query,
    quickFilter,
    searchKey,
    searchPage,
    searchRevision,
    status,
    technician,
    timezone,
  ]);

  const [activities, applyOptimisticStatus] = useOptimistic(
    globalSearch ? (searchResults?.activities ?? []) : model.activities,
    (current, update: { activityId: string; status: ActivityCatalogItem }) =>
      applyAgendaStatus(current, update.activityId, update.status),
  );

  function updateFilters(patch: Partial<AgendaHistoryFilters>) {
    const next = { ...filters, ...patch };
    if (!embedded) {
      setLocalFilters(next);
      return;
    }
    try {
      sessionStorage.setItem(
        "imada:agenda:" + window.location.pathname + window.location.search,
        JSON.stringify(next),
      );
    } catch {
      /* Session storage may be restricted. */
    }
    window.history.replaceState(
      { ...window.history.state, imadaAgenda: JSON.stringify(next) },
      "",
    );
    window.dispatchEvent(new Event(agendaFiltersEvent));
  }
  const view = useSyncExternalStore(
    subscribeToAgendaView,
    getAgendaViewSnapshot,
    getServerAgendaViewSnapshot,
  );
  const [formOpen, setFormOpen] = useState(false);
  const [editingActivity, setEditingActivity] =
    useState<ActivityPresentation | null>(null);
  const [detailOpen, setDetailOpen] = useState(Boolean(initialActivityId));
  const [selectedId, setSelectedId] = useState<string | null>(
    initialActivityId ?? null,
  );

  const operationalStatuses = useMemo(
    () => model.statuses.filter((item) => item.code !== "CANCELLED"),
    [model.statuses],
  );
  const operationalActivities = activities;
  const filteredActivities = useMemo(() => {
    if (globalSearch) return operationalActivities;
    const normalized = query.trim().toLocaleLowerCase();
    const from = dateRange?.from ? pickerCivilDay(dateRange.from) : null;
    const to = dateRange?.to ? pickerCivilDay(dateRange.to) : null;

    return operationalActivities.filter((activity) => {
      const startsAt = activityCivilDay(activity, timezone);
      const matchesQuery =
        !normalized ||
        [
          activity.title,
          activity.customer?.name ?? "",
          technicianName(activity),
        ].some((value) => value.toLocaleLowerCase().includes(normalized));
      return (
        matchesQuery &&
        (country === "ALL" || activity.country.id === country) &&
        (!customer || activity.customer?.id === customer) &&
        (technician === "ALL" || activity.assignedTo?.id === technician) &&
        (status === "ALL" || activity.status.id === status) &&
        (priority === "ALL" || activity.priority.id === priority) &&
        matchesAgendaQuickFilter(
          activity,
          quickFilter,
          model.currentUserId,
          new Date(),
          timezone,
        ) &&
        (!from || startsAt >= from) &&
        (!to || startsAt <= to)
      );
    });
  }, [
    country,
    customer,
    dateRange,
    globalSearch,
    model.currentUserId,
    operationalActivities,
    priority,
    query,
    quickFilter,
    status,
    technician,
    timezone,
  ]);

  const selectedActivity =
    activities.find((activity) => activity.id === selectedId) ??
    model.activities.find((activity) => activity.id === selectedId) ??
    null;
  const today = civilDateAt(new Date(), timezone);
  const todayCount = operationalActivities.filter(
    (activity) => activityCivilDay(activity, timezone) === today,
  ).length;
  const quickFilters: {
    count: number;
    label: string;
    value: AgendaQuickFilter;
  }[] = [
    { count: todayCount, label: "Hoy", value: "today" },
    {
      count: operationalActivities.filter(
        (activity) => activity.assignedTo?.id === model.currentUserId,
      ).length,
      label: "Mis tareas",
      value: "mine",
    },
    ...(operationalActivities.some(
      (activity) => activity.capabilities.canUpdate,
    )
      ? [
          {
            count: operationalActivities.filter(
              (activity) => !activity.assignedTo,
            ).length,
            label: "Sin asignar",
            value: "unassigned" as const,
          },
        ]
      : []),
    {
      count: operationalActivities.filter(
        (activity) =>
          activity.status.code !== "COMPLETED" &&
          activity.status.code !== "CANCELLED",
      ).length,
      label: "Pendientes",
      value: "pending",
    },
  ];
  const activeFilterCount =
    [country, technician, status, priority].filter((item) => item !== "ALL")
      .length +
    Number(Boolean(customer)) +
    (dateRange?.from ? 1 : 0);

  function setPreferredView(nextView: AgendaViewMode) {
    window.localStorage.setItem(AGENDA_VIEW_STORAGE_KEY, nextView);
    window.dispatchEvent(new Event(AGENDA_VIEW_STORAGE_EVENT));
  }

  function clearFilters() {
    updateFilters({
      ...defaultAgendaFilters,
      quickFilter: personalAgenda ? "mine" : "all",
      query,
      customer: undefined,
      from: undefined,
      to: undefined,
    });
  }

  function openDetail(activity: ActivityPresentation) {
    setSelectedId(activity.id);
    setDetailOpen(true);
  }

  function moveActivity(activityId: string, nextStatus: ActivityCatalogItem) {
    const selectedActivity = activities.find(
      (activity) => activity.id === activityId,
    );
    if (!selectedActivity?.capabilities.canUpdate) return;
    const previousStatus = selectedActivity.status;
    if (!previousStatus || previousStatus.id === nextStatus.id || isPersisting)
      return;

    startPersisting(async () => {
      applyOptimisticStatus({ activityId, status: nextStatus });
      const result = await changeActivityStatus({
        activityId,
        statusId: nextStatus.id,
      });
      if (!result.success) {
        toast.error("No se pudo cambiar el estado", {
          description: "Se restauró la tarea a su columna anterior.",
        });
        return;
      }

      toast.success("Estado actualizado", {
        description: `La tarea ahora está ${nextStatus.name.toLocaleLowerCase()}.`,
      });
      router.refresh();
    });
  }

  const hasFilters =
    globalSearch || Boolean(activeFilterCount || quickFilter !== "all");
  const emptyTitle =
    operationalActivities.length || hasFilters
      ? "No hay tareas para estos filtros"
      : "Aún no hay tareas";
  const emptyDescription =
    operationalActivities.length || hasFilters
      ? "Ajusta los filtros o limpia la búsqueda para recuperar resultados."
      : "Crea la primera tarea para comenzar a coordinar al equipo.";

  const filterControls = (
    <>
      {model.showTechnicians !== false && (
        <FilterSelect
          allLabel="Todos los técnicos"
          items={model.technicians.map((item) => ({
            id: item.id,
            label: item.name || item.email || "Sin nombre",
          }))}
          label="Todos los técnicos"
          onChange={(technician) => updateFilters({ technician })}
          value={technician}
        />
      )}
      <FilterSelect
        allLabel="Todos los clientes"
        items={(model.customers ?? []).map((item) => ({
          id: item.id,
          label: normalizeCustomerDisplayName(item.name) ?? item.name,
        }))}
        label="Todos los clientes"
        onChange={(value) =>
          updateFilters({ customer: value === "ALL" ? undefined : value })
        }
        value={customer ?? "ALL"}
      />
      <FilterSelect
        allLabel="Todos los estados"
        items={operationalStatuses.map((item) => ({
          id: item.id,
          label: item.name,
        }))}
        label="Todos los estados"
        onChange={(status) => updateFilters({ status })}
        value={status}
      />
      <FilterSelect
        allLabel="Todas las prioridades"
        items={model.priorities.map((item) => ({
          id: item.id,
          label: item.name,
        }))}
        label="Todas las prioridades"
        onChange={(priority) => updateFilters({ priority })}
        value={priority}
      />
      <ResponsiveDateRangePicker
        className="w-full min-w-0"
        label="Seleccionar rango de fechas"
        onChange={(range: DateRange | undefined) =>
          updateFilters({
            from: range?.from?.getTime(),
            to: range?.to?.getTime(),
          })
        }
        value={dateRange}
      />
    </>
  );
  const pageCount = searchResults
    ? Math.ceil(searchResults.total / searchResults.pageSize)
    : 0;
  const searchPager =
    searchResults && pageCount > 1 ? (
      <CollectionPagination
        label="Páginas de búsqueda de tareas"
        page={searchResults.page}
        pageCount={pageCount}
        total={searchResults.total}
        pageSize={searchResults.pageSize}
        noun="tareas"
        canNext={searchResults.page < pageCount}
        onPage={(page) => setPosition({ key: searchKey, page })}
        onPrevious={() =>
          setPosition({ key: searchKey, page: searchResults.page - 1 })
        }
        onNext={() =>
          setPosition({ key: searchKey, page: searchResults.page + 1 })
        }
      />
    ) : null;

  const content = (
    <>
      {!embedded ? (
        <PageHeader
          density="compact"
          actions={
            model.canCreate ? (
              <Button
                className="min-h-11 w-full sm:w-auto"
                onClick={() => {
                  setEditingActivity(null);
                  setFormOpen(true);
                }}
              >
                <PlusIcon aria-hidden="true" />
                {agendaMessages.actions.create}
              </Button>
            ) : null
          }
          description={agendaMessages.description}
          eyebrow={agendaMessages.eyebrow}
          meta={
            isPersisting ? (
              <span className="text-xs text-muted-foreground">Guardando…</span>
            ) : null
          }
          title={agendaMessages.title}
        />
      ) : null}

      {leadingContent}

      {!embedded ? (
        <div
          aria-label="Filtros rápidos"
          className="flex min-w-0 flex-nowrap gap-2 overflow-x-auto pb-1"
        >
          {quickFilters.map((filter) => (
            <Button
              aria-pressed={quickFilter === filter.value}
              className="min-h-11 shrink-0 rounded-full px-3 text-xs whitespace-nowrap xl:min-h-8 aria-pressed:bg-primary/15 aria-pressed:text-(--brand-ink)"
              key={filter.value}
              onClick={() =>
                updateFilters({
                  quickFilter:
                    quickFilter === filter.value ? "all" : filter.value,
                })
              }
              variant={quickFilter === filter.value ? "secondary" : "ghost"}
            >
              {filter.label}{" "}
              <span className="tabular-nums">{filter.count}</span>
            </Button>
          ))}
        </div>
      ) : null}

      <Tabs
        onValueChange={(next) =>
          isAgendaViewMode(next) && setPreferredView(next)
        }
        value={view}
      >
        {embedded ? (
          <div
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2"
            role="group"
            aria-label="Herramientas de agenda"
          >
            <div className="relative min-w-0">
              <SearchIcon
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                disabled={!searchReady}
                aria-label="Buscar agenda"
                className="min-h-11 pr-10 pl-9 xl:min-h-9"
                maxLength={160}
                onChange={(event) =>
                  updateFilters({ query: event.target.value })
                }
                placeholder="Buscar agenda"
                value={query}
              />
              {query ? (
                <Button
                  aria-label="Borrar búsqueda"
                  className="absolute inset-y-0 right-0 z-10 my-auto size-11"
                  onClick={() => updateFilters({ query: "" })}
                  size="icon-sm"
                  variant="ghost"
                >
                  <XIcon aria-hidden="true" />
                </Button>
              ) : null}
            </div>
            <FilterBar
              activeCount={
                activeFilterCount +
                Number(quickFilter !== (personalAgenda ? "mine" : "all"))
              }
              label="Filtros"
              title="Opciones de Agenda"
              onReset={clearFilters}
              progressive
            >
              {!personalAgenda && (
                <fieldset className="min-w-0 space-y-2">
                  <legend className="mb-1 text-sm font-semibold">
                    Filtros rápidos
                  </legend>
                  <div className="grid min-w-0 grid-cols-2 gap-1 rounded-xl bg-muted/65 p-1">
                    {quickFilters.map((filter) => (
                      <Button
                        aria-pressed={quickFilter === filter.value}
                        className="min-h-11 min-w-0 justify-between rounded-full px-3 text-xs whitespace-normal xl:min-h-8 aria-pressed:bg-primary/15 aria-pressed:text-(--brand-ink)"
                        key={filter.value}
                        onClick={() =>
                          updateFilters({
                            quickFilter:
                              quickFilter === filter.value
                                ? "all"
                                : filter.value,
                          })
                        }
                        variant={
                          quickFilter === filter.value ? "secondary" : "ghost"
                        }
                      >
                        {filter.label}{" "}
                        <span className="tabular-nums">{filter.count}</span>
                      </Button>
                    ))}
                  </div>
                </fieldset>
              )}
              {filterControls}
            </FilterBar>
            <TabsList
              aria-label="Vista de resultados"
              className="col-span-2 justify-self-start border-b px-0"
              variant="line"
            >
              <TabsTrigger
                className="min-h-9 min-w-max whitespace-nowrap"
                value="list"
              >
                Lista
              </TabsTrigger>
              <TabsTrigger
                className="min-h-9 min-w-max whitespace-nowrap"
                value="kanban"
              >
                Por estado
              </TabsTrigger>
            </TabsList>
          </div>
        ) : (
          <OperationalToolbar
            controlsClassName="grid grid-cols-[minmax(0,1fr)_auto] items-center sm:grid sm:grid-cols-[minmax(0,1fr)_auto]"
            context={
              <div className="flex min-w-0 items-center justify-between gap-2">
                <TabsList aria-label={agendaMessages.views.label}>
                  <TabsTrigger
                    className="min-h-11 px-3 xl:min-h-8"
                    value="list"
                  >
                    <ListIcon aria-hidden="true" />
                    {agendaMessages.views.list}
                  </TabsTrigger>
                  <TabsTrigger
                    aria-label="Por estado"
                    className="min-h-11 px-3 xl:min-h-8"
                    value="kanban"
                  >
                    <ClipboardListIcon aria-hidden="true" />
                    Estado
                  </TabsTrigger>
                </TabsList>
                <p
                  aria-live="polite"
                  className="shrink-0 text-xs whitespace-nowrap text-muted-foreground"
                  role="status"
                >
                  {filteredActivities.length} tareas
                </p>
              </div>
            }
            label="Herramientas de agenda"
          >
            <div className="agenda-filter-search relative w-full min-w-0">
              <SearchIcon
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                disabled={!searchReady}
                aria-label="Buscar agenda"
                className="min-h-11 pr-11 pl-9 xl:min-h-9"
                maxLength={160}
                onChange={(event) =>
                  updateFilters({ query: event.target.value })
                }
                placeholder={agendaMessages.filters.searchPlaceholder}
                value={query}
              />
              {query ? (
                <Button
                  aria-label="Borrar búsqueda"
                  className="absolute inset-y-0 right-0 z-10 my-auto size-11 xl:size-9"
                  onClick={() => updateFilters({ query: "" })}
                  size="icon-sm"
                  variant="ghost"
                >
                  <XIcon aria-hidden="true" />
                </Button>
              ) : null}
            </div>
            <FilterBar
              activeCount={activeFilterCount + Number(quickFilter !== "all")}
              label="Filtros"
              title="Filtros de Agenda"
              onReset={clearFilters}
              progressive
            >
              {filterControls}
            </FilterBar>
          </OperationalToolbar>
        )}
        {embedded && personalAgenda && (
          <div
            className="flex flex-wrap gap-1"
            role="group"
            aria-label="Tareas visibles"
          >
            <Button
              aria-pressed={quickFilter === "mine"}
              size="sm"
              variant={quickFilter === "mine" ? "secondary" : "ghost"}
              onClick={() => updateFilters({ quickFilter: "mine" })}
            >
              Mis tareas
            </Button>
            <Button
              aria-pressed={quickFilter === "all"}
              size="sm"
              variant={quickFilter === "all" ? "secondary" : "ghost"}
              onClick={() => updateFilters({ quickFilter: "all" })}
            >
              Todas las tareas
            </Button>
          </div>
        )}
        {embedded && filteredActivities.length && !searchPager ? (
          <p
            className={hasFilters ? "text-xs text-muted-foreground" : "sr-only"}
            role="status"
          >
            {searchResults?.total ?? filteredActivities.length}{" "}
            {(searchResults?.total ?? filteredActivities.length) === 1
              ? "tarea"
              : "tareas"}
          </p>
        ) : null}
        {searchPending ? (
          <p className="py-4 text-sm text-muted-foreground" role="status">
            Buscando tareas…
          </p>
        ) : globalSearch && matchingSearch?.success === false ? (
          <p
            className="flex flex-wrap items-center gap-2 py-4 text-sm"
            role="status"
          >
            No se pudo completar la búsqueda.
            <Button
              variant="outline"
              onClick={() => retrySearch((revision) => revision + 1)}
            >
              Reintentar
            </Button>
          </p>
        ) : !filteredActivities.length ? (
          <EmptyState
            action={
              model.canCreate || operationalActivities.length || hasFilters ? (
                <Button
                  onClick={() =>
                    operationalActivities.length || hasFilters
                      ? updateFilters({
                          ...defaultAgendaFilters,
                          customer: undefined,
                          from: undefined,
                          to: undefined,
                        })
                      : setFormOpen(true)
                  }
                  variant="outline"
                >
                  {operationalActivities.length || hasFilters
                    ? "Limpiar filtros"
                    : "Agendar tarea"}
                </Button>
              ) : undefined
            }
            description={emptyDescription}
            icon={<CalendarDaysIcon aria-hidden="true" />}
            title={emptyTitle}
          />
        ) : (
          <>
            {searchPager}
            <TabsContent value="list">
              {globalSearch ? (
                <ActivityList
                  timezone={timezone}
                  activities={filteredActivities}
                  newestFirst={quickFilter !== "mine"}
                  onMove={moveActivity}
                  onOpen={openDetail}
                  statuses={operationalStatuses}
                />
              ) : (
                <PagedCollection
                  key={searchKey}
                  items={filteredActivities}
                  label="Páginas de tareas"
                  pageSize={20}
                >
                  {(visible) => (
                    <ActivityList
                      timezone={timezone}
                      activities={[...visible]}
                      onMove={moveActivity}
                      onOpen={openDetail}
                      statuses={operationalStatuses}
                    />
                  )}
                </PagedCollection>
              )}
            </TabsContent>
            {searchPager}
            <TabsContent value="kanban">
              <ActivityKanban
                timezone={timezone}
                activities={filteredActivities}
                onMove={moveActivity}
                onOpen={openDetail}
                statuses={operationalStatuses}
              />
            </TabsContent>
          </>
        )}
      </Tabs>

      <ActivityFormPanel
        activity={editingActivity}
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
          setEditingActivity(activity);
          setFormOpen(true);
        }}
        onOpenChange={setDetailOpen}
        open={detailOpen}
      />
    </>
  );

  return embedded ? (
    <section aria-label="Agenda operativa" className="min-w-0 space-y-3">
      {content}
    </section>
  ) : (
    <PageContainer>{content}</PageContainer>
  );
}
