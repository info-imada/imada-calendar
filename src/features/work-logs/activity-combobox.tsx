"use client";

import { CheckIcon, ChevronsUpDownIcon } from "lucide-react";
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
import type { WorkLogActivityOption } from "@/features/work-logs/work-log-types";
import { formatActivityDateTime } from "@/lib/dates/format-activity-date";
import {
  normalizeActivityTitle,
  normalizeCustomerDisplayName,
} from "@/lib/presentation/formatters";
import { cn } from "@/lib/utils";

function activityMeta(activity: WorkLogActivityOption) {
  return [
    normalizeCustomerDisplayName(activity.customer?.name),
    activity.country.name,
  ]
    .filter(Boolean)
    .join(" · ");
}

function statusClass(code: string) {
  if (code === "IN_PROGRESS") return "status-warning";
  if (code === "COMPLETED") return "status-success";
  return "status-info";
}

export function ActivityCombobox({
  activities,
  disabled = false,
  id,
  onValueChange,
  value,
}: {
  activities: WorkLogActivityOption[];
  disabled?: boolean;
  id?: string;
  onValueChange: (value: string) => void;
  value: string;
}) {
  const [open, setOpen] = useState(false);
  const selectedActivity = useMemo(
    () => activities.find((activity) => activity.id === value),
    [activities, value],
  );
  const label = selectedActivity
    ? [
        normalizeActivityTitle(selectedActivity.title),
        normalizeCustomerDisplayName(selectedActivity.customer?.name),
      ]
        .filter(Boolean)
        .join(" · ")
    : "Selecciona una actividad";

  function select(nextValue: string) {
    onValueChange(nextValue);
    setOpen(false);
  }

  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger
        render={
          <Button
            aria-expanded={open}
            aria-label="Actividad para registrar"
            className="w-full justify-between font-normal"
            disabled={disabled}
            id={id}
            role="combobox"
            variant="outline"
          >
            <span className="min-w-0 truncate text-left" title={label}>
              {label}
            </span>
            <ChevronsUpDownIcon
              aria-hidden="true"
              className="ml-2 size-4 shrink-0 text-muted-foreground"
            />
          </Button>
        }
      />
      <PopoverContent
        align="start"
        className="w-[min(24rem,calc(100vw-2rem))] p-0"
      >
        <PopoverHeader className="sr-only">
          <PopoverTitle>Seleccionar actividad</PopoverTitle>
        </PopoverHeader>
        <Command>
          <CommandInput placeholder="Buscar por actividad, cliente o país" />
          <CommandList>
            <CommandEmpty>
              No hay actividades asignadas que coincidan.
            </CommandEmpty>
            <CommandGroup>
              {activities.map((activity) => (
                <CommandItem
                  key={activity.id}
                  keywords={[
                    activity.title,
                    activity.customer?.name ?? "",
                    activity.country.name,
                  ]}
                  onSelect={() => select(activity.id)}
                  value={`${activity.title} ${activity.customer?.name ?? ""} ${activity.country.name} ${activity.id}`}
                >
                  <div className="min-w-0 flex-1 py-0.5">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="min-w-0 flex-1 truncate font-medium">
                        {normalizeActivityTitle(activity.title)}
                      </span>
                      <Badge
                        className={cn(
                          "shrink-0",
                          statusClass(activity.status.code),
                        )}
                        variant="outline"
                      >
                        {activity.priority.name}
                      </Badge>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {activityMeta(activity) || "Sin cliente"} ·{" "}
                      {formatActivityDateTime(activity.startsAt)}
                    </p>
                  </div>
                  <CheckIcon
                    aria-hidden="true"
                    className={cn(
                      "size-4 shrink-0",
                      value === activity.id ? "opacity-100" : "opacity-0",
                    )}
                  />
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
