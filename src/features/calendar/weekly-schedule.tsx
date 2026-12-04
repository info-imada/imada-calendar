"use client";

import { addDays, format, isSameDay, startOfDay, startOfWeek } from "date-fns";
import { es } from "date-fns/locale";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";

import { Button } from "@/components/ui/button";
import type { ActivityPresentation } from "@/features/activities/activity-types";
import { calendarCivilDay } from "@/lib/dates/activity-time";
import { calendarEventsOnDay, type CalendarEvent } from "./calendar-model";
import { normalizeActivityTitle, normalizeCustomerDisplayName } from "@/lib/presentation/formatters";

const HOUR_HEIGHT = 64;
const LANE_WIDTH = 148;

function scheduleForDay(events: CalendarEvent[], day: Date, firstHour: number, lastHour: number, zone?: string) {
  const dayStart = startOfDay(day).getTime();
  const civilDay = format(day, "yyyy-MM-dd");
  const windowStart = zone ? calendarCivilDay(civilDay, zone, firstHour).getTime() : dayStart + firstHour * 3_600_000;
  const windowEnd = zone ? (lastHour === 24 ? calendarCivilDay(format(addDays(day, 1), "yyyy-MM-dd"), zone).getTime() : calendarCivilDay(civilDay, zone, lastHour).getTime()) : dayStart + lastHour * 3_600_000;
  const laneEnds: number[] = [];
  const timed = calendarEventsOnDay(events, day)
    .filter(event => !event.allDay)
    .sort((a, b) => +a.start - +b.start || +b.end - +a.end)
    .flatMap(event => {
      const start = Math.max(+event.start, windowStart);
      const end = Math.min(+event.end, windowEnd);
      if (end <= start) return [];
      let lane = laneEnds.findIndex(value => value <= start);
      if (lane < 0) { lane = laneEnds.length; laneEnds.push(end); }
      else laneEnds[lane] = end;
      return [{ event, lane, start, end }];
    });
  return { timed, laneCount: Math.max(1, laneEnds.length), windowStart };
}

export function WeeklySchedule({ date, events, fullDay, onCreate, onOpen, onSelectDay, zone }: {
  date: Date;
  events: CalendarEvent[];
  fullDay: boolean;
  onCreate?: (start: Date, end: Date) => void;
  onOpen: (activity: ActivityPresentation) => void;
  onSelectDay: (date: Date) => void;
  zone?: string;
}) {
  const firstHour = fullDay ? 0 : 7;
  const lastHour = fullDay ? 24 : 20;
  const days = useMemo(() => Array.from({ length: 7 }, (_, index) => addDays(startOfWeek(date, { locale: es }), index)), [date]);
  const dayData = useMemo(() => days.map(day => ({ day, events: calendarEventsOnDay(events, day), ...scheduleForDay(events, day, firstHour, lastHour, zone) })), [days, events, firstHour, lastHour, zone]);
  const selectedEvents = calendarEventsOnDay(events, date).sort((a, b) => +a.start - +b.start);
  const scrollRef = useRef<HTMLDivElement>(null);
  const selectedDayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current && selectedDayRef.current) scrollRef.current.scrollLeft = selectedDayRef.current.offsetLeft - 56;
  }, [date, dayData]);

  return <div className="weekly-layout">
    <div aria-label="Horario semanal" className="weekly-scroll" ref={scrollRef} role="region" tabIndex={0}>
      <div className="weekly-grid" style={{ gridTemplateColumns: `3.5rem ${dayData.map(({ laneCount }) => `${Math.max(160, laneCount * LANE_WIDTH)}px`).join(" ")}` }}>
        <div aria-hidden="true" className="weekly-corner" />
        {dayData.map(({ day, events: dayEvents }) => <div className="weekly-day-head" key={day.toISOString()} ref={isSameDay(day, date) ? selectedDayRef : undefined}>
          <Button aria-current={isSameDay(day, date) ? "date" : undefined} className="h-auto min-h-9 w-full justify-start px-2 font-semibold capitalize" onClick={() => onSelectDay(day)} size="sm" variant={isSameDay(day, date) ? "secondary" : "ghost"}>{format(day, "EEE d", { locale: es })} <span className="ml-auto font-normal text-muted-foreground">{dayEvents.length || ""}</span></Button>
          {dayEvents.filter(event => event.allDay).map(event => <Button className="h-auto min-h-6 w-full justify-start truncate rounded-sm px-2 py-0 text-xs" key={event.id} onClick={() => onOpen(event.activity)} size="xs" variant="secondary">{normalizeActivityTitle(event.title)}</Button>)}
        </div>)}
        <div aria-hidden="true" className="weekly-times" style={{ height: (lastHour - firstHour) * HOUR_HEIGHT }}>
          {Array.from({ length: lastHour - firstHour }, (_, index) => <span key={index} style={{ top: index * HOUR_HEIGHT }}>{String(index + firstHour).padStart(2, "0")}:00</span>)}
        </div>
        {dayData.map(({ day, timed, laneCount, windowStart }) => <div className="weekly-day-viewport" key={day.toISOString()}>
          <div className="weekly-day-body" style={{ height: (lastHour - firstHour) * HOUR_HEIGHT }}>
            {timed.map(({ event, lane, start, end }) => {
              const top = (start - windowStart) / 3_600_000 * HOUR_HEIGHT;
              const height = (end - start) / 3_600_000 * HOUR_HEIGHT;
              const style = { left: lane * LANE_WIDTH + 2, top, width: laneCount > 1 ? LANE_WIDTH - 4 : "calc(100% - 4px)", height };
              const title = `${normalizeActivityTitle(event.title)} · ${format(event.start, "HH:mm")}–${format(event.end, "HH:mm")}`;
              const statusClass = `calendar-event-status-${event.activity.status.code.toLowerCase().replaceAll("_", "-")}`;
              if (height < 24) return <span aria-hidden="true" className={`weekly-event weekly-event-short ${statusClass}`} key={event.id} style={style} title={title} />;
              return <Button aria-label={`${normalizeActivityTitle(event.title)}, ${format(event.start, "HH:mm")} a ${format(event.end, "HH:mm")}${event.activity.customer ? `, ${normalizeCustomerDisplayName(event.activity.customer.name)}` : ""}, ${event.activity.status.name}`} className={`weekly-event ${statusClass}`} key={event.id} onClick={() => onOpen(event.activity)} style={style} title={title} type="button" variant="ghost">
                <span className="truncate font-semibold">{normalizeActivityTitle(event.title)}</span>
                {height >= 42 && <span className="truncate text-xs opacity-75">{format(event.start, "HH:mm")}–{format(event.end, "HH:mm")}{event.activity.customer ? ` · ${normalizeCustomerDisplayName(event.activity.customer.name)}` : ""}</span>}
              </Button>;
            })}
            {onCreate && Array.from({ length: lastHour - firstHour }, (_, index) => {
              const start = zone ? calendarCivilDay(format(day, "yyyy-MM-dd"), zone, firstHour + index) : new Date(startOfDay(day).getTime() + (firstHour + index) * 3_600_000);
              return <button aria-label={`Agendar tarea el ${format(day, "d 'de' MMMM", { locale: es })} a las ${String(firstHour + index).padStart(2, "0")}:00`} className="weekly-slot" key={index} onClick={() => onCreate(start, new Date(start.getTime() + 3_600_000))} style={{ top: index * HOUR_HEIGHT }} type="button" />;
            })}
          </div>
        </div>)}
      </div>
    </div>
    <section aria-label="Tareas del día seleccionado" className="weekly-selected-day">
      <div className="flex items-center gap-1 border-b border-border-subtle pb-2">
        <h3 className="min-w-0 flex-1 truncate text-sm font-semibold">{format(date, "EEEE d 'de' MMMM", { locale: es })}</h3>
        <span className="shrink-0 text-xs text-muted-foreground">{selectedEvents.length} {selectedEvents.length === 1 ? "tarea" : "tareas"}</span>
        <Button aria-label="Día anterior" className="size-8 shrink-0" onClick={() => onSelectDay(addDays(date, -1))} size="icon" type="button" variant="ghost"><ChevronLeft className="size-4" /></Button>
        <Button aria-label="Día siguiente" className="size-8 shrink-0" onClick={() => onSelectDay(addDays(date, 1))} size="icon" type="button" variant="ghost"><ChevronRight className="size-4" /></Button>
      </div>
      {selectedEvents.length ? <div className="weekly-selected-list divide-y divide-border-subtle overflow-y-auto overscroll-contain">{selectedEvents.map(event => <Button className="h-auto min-h-12 w-full justify-start gap-3 rounded-none px-1 py-2 text-left" key={event.id} onClick={() => onOpen(event.activity)} variant="ghost"><time className="w-20 shrink-0 text-xs tabular-nums text-muted-foreground">{event.allDay ? "Todo el día" : `${format(event.start, "HH:mm")}–${format(event.end, "HH:mm")}`}</time><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{normalizeActivityTitle(event.title)}</span><span className="block truncate text-xs text-muted-foreground">{[normalizeCustomerDisplayName(event.activity.customer?.name), event.activity.assignedTo?.name, event.activity.status.name].filter(Boolean).join(" · ")}</span></span></Button>)}</div> : <p className="py-3 text-sm text-muted-foreground">Sin tareas este día.</p>}
    </section>
  </div>;
}
