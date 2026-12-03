"use client";

import { CalendarDaysIcon, ChevronsUpDownIcon, XIcon } from "lucide-react";
import { useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer";
import { useIsMobile } from "@/hooks/use-mobile";
import type { WorkLogActivityOption } from "@/features/work-logs/work-log-types";
import { civilDateAt, effectiveTimezone, formatCivilDate, zonedTime } from "@/lib/dates/timezone";
import {
  normalizeActivityTitle,
  normalizeCustomerDisplayName,
} from "@/lib/presentation/formatters";

function activityMeta(activity: WorkLogActivityOption) {
  return [
    normalizeCustomerDisplayName(activity.customer?.name),
    activity.country.name,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function activityOptionSchedule(activity: WorkLogActivityOption, viewerTimezone?: string) {
  const zone = effectiveTimezone(activity.schedulingTimezone ?? viewerTimezone);
  const endInstant = new Date(activity.endsAt).getTime() - Number(Boolean(activity.allDay && activity.schedulingTimezone));
  const start = civilDateAt(activity.startsAt, zone);
  const end = civilDateAt(endInstant, zone);
  if (activity.allDay) return { start, label: start === end ? "Todo el día" : `Hasta el ${formatCivilDate(end)} · Todo el día` };
  return {
    start,
    label: `${zonedTime(activity.startsAt, zone)}–${zonedTime(activity.endsAt, zone)}${start === end ? "" : ` del ${formatCivilDate(end)}`}`,
  };
}

export function ActivityCombobox({
  activities,
  disabled = false,
  id,
  onValueChange,
  value,
  viewerTimezone,
}: {
  activities: WorkLogActivityOption[];
  disabled?: boolean;
  id?: string;
  onValueChange: (value: string) => void;
  value: string;
  viewerTimezone?: string;
}) {
  const [open, setOpen] = useState(false);
  const mobile = useIsMobile();
  const groups = useMemo(() => {
    const grouped = new Map<string, { activity: WorkLogActivityOption; time: string }[]>();
    for (const activity of [...activities].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))) {
      const { start, label } = activityOptionSchedule(activity, viewerTimezone);
      const list = grouped.get(start) ?? [];
      list.push({ activity, time: label });
      grouped.set(start, list);
    }
    return [...grouped].sort(([a], [b]) => a.localeCompare(b));
  }, [activities, viewerTimezone]);

  const selection = activities.find(activity => activity.id === value);
  const label = selection
    ? [normalizeActivityTitle(selection.title), normalizeCustomerDisplayName(selection.customer?.name)].filter(Boolean).join(" · ")
    : "Selecciona una actividad";

  function select(id: string) {
    onValueChange(id);
    setOpen(false);
  }

  const trigger = <Button aria-expanded={open} aria-label="Actividad para registrar"
    className="min-h-11 w-full min-w-0 justify-between font-normal" disabled={disabled} id={id}
    role="combobox" type="button" variant="outline">
    <CalendarDaysIcon aria-hidden="true" className="shrink-0 text-muted-foreground" />
    <span className="min-w-0 flex-1 truncate text-left" title={label}>{label}</span>
    <ChevronsUpDownIcon aria-hidden="true" className="shrink-0 text-muted-foreground" />
  </Button>;

  const options = <Command className="min-h-0">
    <CommandInput aria-label="Buscar actividades programadas" className="text-base sm:text-sm" placeholder="Buscar por actividad, cliente o país" />
    <CommandList className="min-h-0 max-h-[min(24rem,55dvh)] overscroll-contain">
      <CommandEmpty>No se encontraron actividades asignadas.</CommandEmpty>
      {groups.map(([day, items]) => <CommandGroup heading={formatCivilDate(day)} key={day}>
        {items.map(({ activity, time }) => <CommandItem
          className="min-h-14 cursor-pointer items-start gap-3 rounded-lg px-2.5 py-2.5 data-[checked=true]:bg-primary/10 data-[selected=true]:ring-1 data-[selected=true]:ring-inset data-[selected=true]:ring-ring"
          data-checked={activity.id === value}
          key={activity.id}
          keywords={[activity.title, activityMeta(activity), activity.customer?.name ?? "", activity.team?.name ?? "", activity.partNumber ?? "", activity.assignedTo?.name ?? "", day, time]}
          onSelect={() => select(activity.id)}
          value={activity.id}
        >
          <div className="min-w-0 flex-1">
            <p className="wrap-anywhere font-semibold">{normalizeActivityTitle(activity.title)}</p>
            <p className="mt-0.5 wrap-anywhere text-xs text-muted-foreground">{activityMeta(activity)}{activity.team ? ` · ${activity.team.name}` : ""}</p>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              <span className="tabular-nums">{time}</span>
              <Badge variant="secondary">{activity.status.name}</Badge>
              {["HIGH", "CRITICAL"].includes(activity.priority.code) && <span>Prioridad {activity.priority.name.toLocaleLowerCase("es")}</span>}
              {activity.id === value && <span className="sr-only">Actividad vinculada</span>}
            </div>
          </div>
        </CommandItem>)}
      </CommandGroup>)}
    </CommandList>
  </Command>;

  if (mobile) return <Drawer onOpenChange={setOpen} open={open} showSwipeHandle>
    <DrawerTrigger render={trigger} />
    <DrawerContent>
      <DrawerHeader className="relative px-4 pb-2 pr-14">
        <DrawerTitle>Actividades programadas</DrawerTitle>
        <DrawerDescription>Elige la actividad que quieres vincular a esta jornada.</DrawerDescription>
        <DrawerClose render={<Button aria-label="Cerrar selector de actividades" className="absolute right-2 top-2" size="icon" variant="ghost" />}><XIcon /></DrawerClose>
      </DrawerHeader>
      <div className="min-h-0 px-3 pb-[max(.75rem,env(safe-area-inset-bottom))]">{options}</div>
    </DrawerContent>
  </Drawer>;

  return <Popover onOpenChange={setOpen} open={open}>
    <PopoverTrigger render={trigger} />
    <PopoverContent align="start" className="w-[min(30rem,calc(100vw-2rem))] p-0">
      <PopoverHeader className="sr-only"><PopoverTitle>Actividades programadas</PopoverTitle></PopoverHeader>
      {options}
    </PopoverContent>
  </Popover>;
}
