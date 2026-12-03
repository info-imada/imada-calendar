"use client";

import { CalendarClockIcon, ChevronDownIcon, LoaderCircleIcon, Repeat2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { toast } from "sonner";

import {
  createActivity,
  updateActivity,
  type ActivityActionResult,
} from "@/app/actions/activities";
import { ResponsiveDatePicker } from "@/components/forms/responsive-date-picker";
import { TimePicker } from "@/components/forms/time-picker";
import {
  ConfirmActionDialog,
  FormActions,
  FormSection,
  ResponsiveSheet,
} from "@/components/product/forms";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type {
  ActivityPresentation,
  ActivityWorkspaceModel,
} from "@/features/activities/activity-types";
import { calendarCivilDay } from "@/lib/dates/activity-time";
import { addCivilDays, civilDateAt, effectiveTimezone, resolveCivilTime, timezoneLabel, timezoneOptions, zonedTime } from "@/lib/dates/timezone";
import { validateActivityTimeRange } from "@/lib/dates/validate-activity-time-range";
import { normalizeCustomerDisplayName } from "@/lib/presentation/formatters";
import { activityMessages } from "@/messages/common";

type ActivityFormPanelProps = {
  activity?: ActivityPresentation | null;
  initialCountryId?: string;
  initialEndsAt?: Date;
  initialStartsAt?: Date;
  model: ActivityWorkspaceModel;
  onOpenChange: (open: boolean) => void;
  open: boolean;
};

type SelectOption = { label: string; value: string };

const NONE = "NONE";

function pickerDate(day: string) {
  return new Date(`${day}T12:00:00`);
}

function pickerDay(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function newActivityDates(zone: string) {
  const now = new Date();
  const nextHour = new Date(now.getTime() + 3_600_000);
  const start = new Date(nextHour.getTime() - Number(zonedTime(nextHour, zone).slice(3)) * 60_000);
  start.setUTCSeconds(0, 0);
  return { start, end: new Date(start.getTime() + 7_200_000) };
}

function actionErrorMessage(
  result: Extract<ActivityActionResult, { success: false }>,
) {
  if (result.errorCode === "CONFLICT")
    return activityMessages.feedback.conflict;
  if (result.errorCode === "STALE_ACTIVITY")
    return "Otra sesión modificó esta actividad. Vuelve a abrirla antes de guardar.";
  if (result.errorCode === "RECURRENCE_LIMIT")
    return activityMessages.feedback.recurrenceLimit;
  return activityMessages.feedback.unexpected;
}

function FieldError({ errors }: { errors?: string[] }) {
  return errors?.[0] ? (
    <p aria-live="polite" className="text-xs text-destructive" role="alert">
      {errors[0]}
    </p>
  ) : null;
}

function ActivitySelectField({
  error,
  id,
  label,
  onChange,
  options,
  value,
}: {
  error?: string[];
  id: string;
  label: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  value: string;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Select
        onValueChange={(nextValue) => onChange(nextValue ?? "")}
        value={value}
      >
        <SelectTrigger
          aria-describedby={error?.length ? `${id}-error` : undefined}
          aria-invalid={Boolean(error?.length)}
          aria-label={label}
          className="control-surface w-full min-w-0 whitespace-normal data-[size=default]:h-auto data-[size=default]:min-h-11 *:data-[slot=select-value]:line-clamp-none"
          id={id}
        >
          <SelectValue className="min-w-0 wrap-anywhere leading-snug" placeholder={label}>
            {options.find((option) => option.value === value)?.label}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {error?.[0] ? (
        <p
          aria-live="polite"
          className="text-xs text-destructive"
          id={`${id}-error`}
          role="alert"
        >
          {error[0]}
        </p>
      ) : null}
    </div>
  );
}

function ActivityForm({
  activity,
  initialCountryId,
  initialEndsAt,
  initialStartsAt,
  model,
  onCompleted,
  onDirtyChange,
}: Omit<ActivityFormPanelProps, "open" | "onOpenChange"> & {
  onCompleted: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const router = useRouter();
  const initialZone = effectiveTimezone(activity?.schedulingTimezone ?? activity?.series?.recurrenceRule?.timezone ?? model.viewerTimezone);
  const [schedulingTimezone, setSchedulingTimezone] = useState(initialZone);
  const [defaults] = useState(() => newActivityDates(initialZone));
  const initialStart = activity ? new Date(activity.startsAt) : (initialStartsAt ?? defaults.start);
  const initialEnd = activity ? new Date(activity.endsAt) : (initialEndsAt ?? defaults.end);
  const initialStartDay = civilDateAt(initialStart, initialZone);
  const initialEndDay = civilDateAt(activity?.allDay && activity.schedulingTimezone ? initialEnd.getTime() - 1 : initialEnd, initialZone);
  const initialStartTime = zonedTime(initialStart, initialZone);
  const initialEndTime = zonedTime(initialEnd, initialZone);
  const activeCustomers = (model.customers ?? []).filter((customer) => customer.isActive);
  const defaultStatus =
    model.statuses.find((status) => status.code === "PLANNED") ??
    model.statuses[0];
  const defaultPriority =
    model.priorities.find((priority) => priority.code === "MEDIUM") ??
    model.priorities[0];

  const [title, setTitle] = useState(activity?.title ?? "");
  const [description, setDescription] = useState(activity?.description ?? "");
  const [startsOn, setStartsOn] = useState<Date | undefined>(pickerDate(initialStartDay));
  const [startsTime, setStartsTime] = useState(initialStartTime);
  const [endsOn, setEndsOn] = useState<Date | undefined>(pickerDate(initialEndDay));
  const [endsTime, setEndsTime] = useState(initialEndTime);
  const [allDay, setAllDay] = useState(activity?.allDay ?? false);
  const [countryId, setCountryId] = useState(
    activity?.country.id ?? model.countries.find(country => country.id === initialCountryId)?.id ?? (model.countries.length === 1 ? model.countries[0].id : ""),
  );
  const [teamId, setTeamId] = useState(activity?.team?.id ?? NONE);
  const [customerId, setCustomerId] = useState(
    activity
      ? (activity.customer?.id ?? NONE)
      : (activeCustomers.length === 1 ? activeCustomers[0].id : NONE),
  );
  const [typeId, setTypeId] = useState(
    activity?.type.id ?? (model.types.length === 1 ? model.types[0].id : ""),
  );
  const [statusId, setStatusId] = useState(
    activity?.status.id ?? defaultStatus?.id ?? "",
  );
  const [priorityId, setPriorityId] = useState(
    activity?.priority.id ?? defaultPriority?.id ?? "",
  );
  const [assignedToId, setAssignedToId] = useState(
    activity?.assignedTo?.id ?? NONE,
  );
  const [partNumber, setPartNumber] = useState(activity?.partNumber ?? "");
  const [partUrl, setPartUrl] = useState(activity?.partUrl ?? "");
  const [recurring, setRecurring] = useState(false);
  const [recurrenceFrequency, setRecurrenceFrequency] = useState<
    "DAILY" | "WEEKLY" | "MONTHLY"
  >("WEEKLY");
  const [recurrenceInterval, setRecurrenceInterval] = useState("1");
  const [recurrenceEndsOn, setRecurrenceEndsOn] = useState<Date | undefined>(
    pickerDate(addCivilDays(initialStartDay, 7)),
  );
  const [fieldErrors, setFieldErrors] = useState<
    Record<string, string[] | undefined>
  >({});
  const [formError, setFormError] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(Boolean(activity?.description));
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const teams =
    model.countries.find((country) => country.id === countryId)?.teams ?? [];

  function markDirty() {
    onDirtyChange(true);
  }

  function getStepErrors(stepToValidate: number) {
    const nextErrors: Record<string, string[]> = {};
    if (stepToValidate === 1 && title.trim().length < 3) {
      nextErrors.title = ["Indica un título para la actividad."];
    }
    if (stepToValidate === 2) {
      if (!startsOn) nextErrors.startsAt = ["Selecciona la fecha de inicio."];
      if (!endsOn) nextErrors.endsAt = ["Selecciona la fecha de fin."];
    }
    if (stepToValidate === 3) {
      if (!countryId) nextErrors.countryId = ["Selecciona un país."];
      if (!typeId) nextErrors.typeId = ["Selecciona un tipo de actividad."];
      if (!statusId) nextErrors.statusId = ["Selecciona un estado."];
      if (!priorityId) nextErrors.priorityId = ["Selecciona una prioridad."];
      if (customerRequiredMissing) {
        nextErrors.customerId = ["Selecciona un cliente."];
      }
    }
    return nextErrors;
  }

  function focusFirstError(errors: Record<string, string[] | undefined>) {
    const firstField = Object.keys(errors).find((key) => errors[key]?.length);
    if (!firstField) return;
    const selectors: Record<string, string> = {
      customerId: "#activity-customer",
      countryId: "#activity-country",
      endsAt: "#activity-end-date",
      priorityId: "#activity-priority",
      startsAt: "#activity-start-date",
      statusId: "#activity-status",
      title: "#activity-title",
      typeId: "#activity-type",
    };
    window.setTimeout(() =>
      document
        .querySelector<HTMLElement>(
          selectors[firstField] ?? "[aria-invalid='true']",
        )
        ?.focus(),
    );
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    if (
      !(submitter instanceof HTMLElement) ||
      submitter.dataset.formSubmit !== "activity-save"
    ) {
      return;
    }
    const validationErrors = {
      ...getStepErrors(1),
      ...getStepErrors(2),
      ...getStepErrors(3),
    };
    if (Object.keys(validationErrors).length) {
      setFieldErrors(validationErrors);
      setFormError("Completa los campos obligatorios para guardar.");
      focusFirstError(validationErrors);
      return;
    }
    if (!startsOn || !endsOn || (recurring && !recurrenceEndsOn)) {
      setFormError(activityMessages.feedback.unexpected);
      return;
    }

    let startsAt: Date;
    let endsAt: Date;
    let recurrenceEnd: Date | undefined;
    try {
      const startDay = pickerDay(startsOn);
      const endDay = pickerDay(endsOn);
      const unchanged = activity && schedulingTimezone === initialZone && activity.allDay === allDay
        && startDay === initialStartDay && endDay === initialEndDay
        && startsTime === initialStartTime && endsTime === initialEndTime;
      if (unchanged) {
        startsAt = initialStart;
        endsAt = initialEnd;
      } else if (allDay) {
        startsAt = new Date(calendarCivilDay(startDay, schedulingTimezone).getTime());
        endsAt = new Date(calendarCivilDay(addCivilDays(endDay, 1), schedulingTimezone).getTime());
      } else {
        startsAt = resolveCivilTime(startDay, startsTime, schedulingTimezone);
        endsAt = resolveCivilTime(endDay, endsTime, schedulingTimezone);
      }
      if (recurring && recurrenceEndsOn) {
        recurrenceEnd = new Date(calendarCivilDay(addCivilDays(pickerDay(recurrenceEndsOn), 1), schedulingTimezone).getTime() - 1);
      }
    } catch (error) {
      setFormError(error instanceof Error && error.message === "AMBIGUOUS_CIVIL_TIME"
        ? "La hora seleccionada ocurre dos veces por el cambio horario. Elige otra hora."
        : "La hora seleccionada no existe en esa fecha y zona. Elige otra hora.");
      return;
    }

    const timeRange = validateActivityTimeRange({ endsAt, startsAt });
    if (!timeRange.valid) {
      setFieldErrors({ endsAt: [timeRange.message] });
      setFormError(timeRange.message);
      return;
    }

    setFormError(null);
    setFieldErrors({});
    startTransition(async () => {
      const baseInput = {
        title,
        description,
        startsAt,
        endsAt,
        allDay,
        schedulingTimezone: activity && !activity.schedulingTimezone && schedulingTimezone === initialZone && activity.allDay === allDay
          && startsAt.getTime() === initialStart.getTime() && endsAt.getTime() === initialEnd.getTime() ? undefined : schedulingTimezone,
        countryId,
        teamId: teamId === NONE ? undefined : teamId,
        typeId,
        statusId,
        priorityId,
        assignedToId: assignedToId === NONE ? undefined : assignedToId,
        customerId: customerId === NONE ? undefined : customerId,
        partNumber: partNumber.trim() || undefined,
        partUrl: partUrl.trim() || undefined,
      };
      const result = activity
        ? await updateActivity({ activityId: activity.id, expectedUpdatedAt: activity.updatedAt, ...baseInput })
        : await createActivity({
            ...baseInput,
            recurrence:
              recurring && recurrenceEnd
                ? {
                    frequency: recurrenceFrequency,
                    interval: Number(recurrenceInterval),
                    endsAt: recurrenceEnd,
                    timezone: schedulingTimezone,
                  }
                : undefined,
          });

      if (!result.success) {
        const nextErrors = result.fieldErrors ?? {};
        setFieldErrors(nextErrors);
        setFormError(actionErrorMessage(result));
        if (nextErrors.description) setDetailsOpen(true);
        const firstField = Object.keys(nextErrors)[0];
        if (firstField) {
          if (
            ["statusId", "partNumber", "partUrl", "recurrence"].includes(
              firstField,
            )
          )
            setAdvancedOpen(true);
          window.setTimeout(() => {
            const selectors: Record<string, string> = {
              assignedToId: "#activity-technician",
              customerId: "#activity-customer",
              countryId: "#activity-country",
              description: "#activity-description",
              priorityId: "#activity-priority",
              statusId: "#activity-status",
              teamId: "#activity-team",
              title: "#activity-title",
              typeId: "#activity-type",
              partNumber: "#activity-part-number",
              partUrl: "#activity-part-url",
            };
            document
              .querySelector<HTMLElement>(
                selectors[firstField] ?? "[aria-invalid='true']",
              )
              ?.focus();
          });
        }
        return;
      }

      toast.success(
        activity
          ? activityMessages.feedback.updated
          : activityMessages.feedback.created,
        {
          description:
            result.createdCount && result.createdCount > 1
              ? `${result.createdCount} ocurrencias creadas`
              : undefined,
        },
      );
      onDirtyChange(false);
      onCompleted();
      router.refresh();
    });
  }

  const customerRequiredMissing = !activity && activeCustomers.length > 0 && customerId === NONE;
  const canSave = Boolean(
    title.trim().length >= 3 &&
    startsOn &&
    endsOn &&
    countryId &&
    typeId &&
    statusId &&
    priorityId &&
    !customerRequiredMissing &&
    (!recurring || recurrenceEndsOn),
  );

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={submit}>
      <ScrollArea className="min-h-0 flex-1 bg-card">
        <div className="@container/activity min-w-0 space-y-3 px-4 py-3 md:px-6 md:py-4">
          {formError ? (
            <Alert aria-live="polite" role="alert" variant="destructive">
              <CalendarClockIcon className="size-4" />
              <AlertTitle>Revisa el formulario</AlertTitle>
              <AlertDescription>{formError}</AlertDescription>
            </Alert>
          ) : null}
          <FormSection density="compact" surface="plain" className="py-0" title="Trabajo">
            <div className="space-y-2">
              <Label htmlFor="activity-title">
                {activityMessages.form.title}<span aria-hidden="true" className="text-muted-foreground">*</span>
              </Label>
              <Input
                aria-describedby={
                  fieldErrors.title?.length ? "activity-title-error" : undefined
                }
                aria-invalid={Boolean(fieldErrors.title?.length)}
                className="control-surface"
                id="activity-title"
                onChange={(event) => {
                  markDirty();
                  setTitle(event.target.value);
                }}
                placeholder="Ej. Mantenimiento preventivo de flota"
                required
                value={title}
              />
              {fieldErrors.title?.[0] ? (
                <p
                  aria-live="polite"
                  className="text-xs text-destructive"
                  id="activity-title-error"
                  role="alert"
                >
                  {fieldErrors.title[0]}
                </p>
              ) : null}
            </div>
            <div className="grid items-start gap-2.5 @min-[24rem]/activity:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
              <ActivitySelectField
                error={fieldErrors.typeId}
                id="activity-type"
                label={activityMessages.form.type}
                onChange={(value) => {
                  markDirty();
                  setTypeId(value);
                }}
                options={model.types.map((item) => ({
                  label: item.name,
                  value: item.id,
                }))}
                value={typeId}
              />
              <ActivitySelectField
                error={fieldErrors.priorityId}
                id="activity-priority"
                label={activityMessages.form.priority}
                onChange={(value) => {
                  markDirty();
                  setPriorityId(value);
                }}
                options={model.priorities.map((item) => ({
                  label: item.name,
                  value: item.id,
                }))}
                value={priorityId}
              />
            </div>
            <details open={detailsOpen} onToggle={(event) => setDetailsOpen(event.currentTarget.open)} className="group/details">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-sm [&::-webkit-details-marker]:hidden">
                <span className="font-medium text-muted-foreground">{description ? "Descripción del trabajo" : "Añadir descripción"}</span>
                <ChevronDownIcon aria-hidden="true" className="size-4 shrink-0 group-open/details:rotate-180" />
              </summary>

            <div className="space-y-2">
              <Label htmlFor="activity-description">
                {activityMessages.form.details}
              </Label>
              <Textarea
                aria-describedby={
                  fieldErrors.description?.length
                    ? "activity-description-error"
                    : undefined
                }
                aria-invalid={Boolean(fieldErrors.description?.length)}
                className="control-surface"
                id="activity-description"
                onChange={(event) => {
                  markDirty();
                  setDescription(event.target.value);
                }}
                placeholder="Ej. Cambiar aceite y filtros de la flota."
                rows={2}
                value={description}
              />
              {fieldErrors.description?.[0] ? (
                <p
                  aria-live="polite"
                  className="text-xs text-destructive"
                  id="activity-description-error"
                  role="alert"
                >
                  {fieldErrors.description[0]}
                </p>
              ) : null}
            </div>
            </details>
          </FormSection>
          <FormSection density="compact" surface="plain" className="border-t border-border-subtle pt-3" title="Programación" action={
            <div className="flex min-h-11 items-center gap-2">
              <Checkbox
                aria-label={activityMessages.form.allDay}
                checked={allDay}
                id="activity-all-day"
                onCheckedChange={(value) => {
                  markDirty();
                  setAllDay(value);
                }}
              />
              <Label htmlFor="activity-all-day">
                {activityMessages.form.allDay}
              </Label>
            </div>
          }>
            <div className="grid min-w-0 gap-3 @min-[30rem]/activity:grid-cols-2">
              <div className="grid min-w-0 grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] content-start items-center gap-x-2 gap-y-1">
                <Label className="col-span-2" htmlFor="activity-start-date">{activityMessages.form.startsAt}</Label>
                <ResponsiveDatePicker
                  className="control-surface min-w-0 px-2 [&_svg]:hidden min-[365px]:[&_svg]:inline"
                  id="activity-start-date"
                  label={activityMessages.form.startsAt}
                  onChange={(value) => {
                    markDirty();
                    setStartsOn(value);
                  }}
                  value={startsOn}
                />
                {!allDay && <TimePicker
                  className="control-surface min-w-0 px-2 [&>span:last-child]:hidden [&_svg]:hidden @min-[21rem]/activity:[&_svg]:inline"
                  id="activity-start-time"
                  label="Hora de inicio"
                  onChange={(value) => {
                    markDirty();
                    setStartsTime(value);
                  }}
                  value={startsTime}
                />}
                <div className="col-span-2 empty:hidden"><FieldError errors={fieldErrors.startsAt} /></div>
              </div>
              <div className="grid min-w-0 grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] content-start items-center gap-x-2 gap-y-1">
                <Label className="col-span-2" htmlFor="activity-end-date">{activityMessages.form.endsAt}</Label>
                <ResponsiveDatePicker
                  className="control-surface min-w-0 px-2 [&_svg]:hidden min-[365px]:[&_svg]:inline"
                  id="activity-end-date"
                  label={activityMessages.form.endsAt}
                  onChange={(value) => {
                    markDirty();
                    setEndsOn(value);
                  }}
                  value={endsOn}
                />
                {!allDay && <TimePicker
                  className="control-surface min-w-0 px-2 [&>span:last-child]:hidden [&_svg]:hidden @min-[21rem]/activity:[&_svg]:inline"
                  id="activity-end-time"
                  label="Hora de fin"
                  onChange={(value) => {
                    markDirty();
                    setEndsTime(value);
                  }}
                  value={endsTime}
                />}
                <div className="col-span-2 empty:hidden"><FieldError errors={fieldErrors.endsAt} /></div>
              </div>
            </div>
            <ActivitySelectField
              id="activity-timezone"
              label="Zona de programación"
              onChange={(zone) => {
                if (!zone) return;
                markDirty();
                setSchedulingTimezone(zone);
              }}
              options={timezoneOptions.some(option => option.value === schedulingTimezone)
                ? [...timezoneOptions]
                : [{ value: schedulingTimezone, label: timezoneLabel(schedulingTimezone) }, ...timezoneOptions]}
              value={schedulingTimezone}
            />
              {!activity ? (
                <div className="space-y-3 pt-1">
                  <div className="flex min-h-11 items-center gap-2">
                    <Checkbox
                      aria-label={activityMessages.form.recurrence}
                      checked={recurring}
                      id="activity-recurring"
                      onCheckedChange={(value) => {
                        markDirty();
                        setRecurring(value);
                      }}
                    />
                    <Repeat2Icon className="size-4 text-primary" />
                    <Label htmlFor="activity-recurring">
                      {activityMessages.form.recurrence}
                    </Label>
                  </div>
                  {recurring ? (
                    <div className="mt-3 grid gap-3 sm:grid-cols-3">
                      <ActivitySelectField
                        id="recurrence-frequency"
                        label={activityMessages.form.frequency}
                        onChange={(value) => {
                          markDirty();
                          setRecurrenceFrequency(
                            value as "DAILY" | "WEEKLY" | "MONTHLY",
                          );
                        }}
                        options={[
                          { label: "Diaria", value: "DAILY" },
                          { label: "Semanal", value: "WEEKLY" },
                          { label: "Mensual", value: "MONTHLY" },
                        ]}
                        value={recurrenceFrequency}
                      />
                      <div className="space-y-2">
                        <Label htmlFor="recurrence-interval">
                          {activityMessages.form.interval}
                        </Label>
                        <Input
                          aria-label="Intervalo de recurrencia"
                          className="control-surface"
                          id="recurrence-interval"
                          inputMode="numeric"
                          max={12}
                          min={1}
                          onChange={(event) => {
                            markDirty();
                            setRecurrenceInterval(event.target.value);
                          }}
                          placeholder="Ej. 1"
                          type="number"
                          value={recurrenceInterval}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>
                          {activityMessages.form.recurrenceEndsAt}
                        </Label>
                        <ResponsiveDatePicker
                          className="control-surface"
                          label={activityMessages.form.recurrenceEndsAt}
                          onChange={(value) => {
                            markDirty();
                            setRecurrenceEndsOn(value);
                          }}
                          value={recurrenceEndsOn}
                        />
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : activity.series ? (
                <p className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Repeat2Icon aria-hidden="true" className="size-4 shrink-0" />
                  Los cambios se aplican a esta ocurrencia.
                </p>
              ) : null}
          </FormSection>
          <FormSection
            density="compact"
            surface="plain"
            className="border-t border-border-subtle pt-3"
            title="Asignación"
          >
            <ActivitySelectField
              error={
                fieldErrors.customerId
              }
              id="activity-customer"
              label="Cliente"
              onChange={(value) => {
                markDirty();
                setCustomerId(value);
              }}
              options={[
                { label: !activity && activeCustomers.length ? "Selecciona un cliente" : "Sin cliente", value: NONE },
                ...(model.customers ?? []).filter(customer => customer.isActive || customer.id === activity?.customer?.id).map((customer) => ({
                  label: customer.code
                    ? `${normalizeCustomerDisplayName(customer.name)} · ${customer.code}`
                    : (normalizeCustomerDisplayName(customer.name) ??
                      customer.name),
                  value: customer.id,
                })),
              ]}
              value={customerId}
            />
            <div className="grid grid-cols-2 gap-2.5">
              <ActivitySelectField
                error={fieldErrors.countryId}
                id="activity-country"
                label={activityMessages.form.country}
                onChange={(value) => {
                  markDirty();
                  setCountryId(value);
                  setTeamId(NONE);
                  setAssignedToId(NONE);
                }}
                options={model.countries.map((country) => ({
                  label: country.name,
                  value: country.id,
                }))}
                value={countryId}
              />
              <ActivitySelectField
                error={fieldErrors.teamId}
                id="activity-team"
                label={activityMessages.form.team}
                onChange={(value) => {
                  markDirty();
                  setTeamId(value);
                  setAssignedToId(NONE);
                }}
                options={[
                  { label: activityMessages.form.noTeam, value: NONE },
                  ...teams.map((team) => ({
                    label: team.name,
                    value: team.id,
                  })),
                ]}
                value={teamId}
              />
            </div>
            <ActivitySelectField
              error={fieldErrors.assignedToId}
              id="activity-technician"
              label={activityMessages.form.technician}
              onChange={(value) => {
                markDirty();
                setAssignedToId(value);
              }}
              options={[
                { label: activityMessages.form.none, value: NONE },
                ...model.technicians.map((technician) => ({
                  label: technician.name || technician.email || "Sin nombre",
                  value: technician.id,
                })),
              ]}
              value={assignedToId}
            />
          </FormSection>
          <details
            className="min-w-0 border-t border-border py-2"
            onToggle={(event) => setAdvancedOpen(event.currentTarget.open)}
            open={advancedOpen}
          >
            <summary className="min-h-11 cursor-pointer py-2 font-medium">
              Opciones
            </summary>
            <div className="mt-3 space-y-3 border-t border-border pt-3">
              <div className="grid min-w-0 grid-cols-1 gap-2.5 min-[390px]:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="activity-part-number">
                    Número de parte (opcional)
                  </Label>
                  <Input
                    className="control-surface"
                    id="activity-part-number"
                    onChange={(event) => {
                      markDirty();
                      setPartNumber(event.target.value);
                    }}
                    placeholder="Ej. 1234"
                    value={partNumber}
                  />
                  <FieldError errors={fieldErrors.partNumber} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="activity-part-url">
                    URL del parte (opcional)
                  </Label>
                  <Input
                    className="control-surface"
                    id="activity-part-url"
                    onChange={(event) => {
                      markDirty();
                      setPartUrl(event.target.value);
                    }}
                    placeholder="https://…"
                    type="url"
                    value={partUrl}
                  />
                  <FieldError errors={fieldErrors.partUrl} />
                </div>
              </div>
              <ActivitySelectField
                error={fieldErrors.statusId}
                id="activity-status"
                label={activityMessages.form.status}
                onChange={(value) => {
                  markDirty();
                  setStatusId(value);
                }}
                options={model.statuses
                  .filter((item) => item.code !== "CANCELLED")
                  .map((item) => ({ label: item.name, value: item.id }))}
                value={statusId}
              />
            </div>
          </details>
        </div>
      </ScrollArea>
      <FormActions className="mx-0 mt-0 shrink-0 flex-col! bg-card px-4 md:flex-row! md:items-center md:px-6">
        {!canSave && <p className="min-h-0! w-auto! text-xs text-muted-foreground md:mr-auto" id="activity-save-requirements">
          {title.trim().length < 3 ? "Escribe un título de al menos 3 caracteres." : customerRequiredMissing ? "Selecciona un cliente." : "Completa los campos obligatorios."}
        </p>}
        <Button
          className="w-full sm:min-w-44 sm:w-auto"
          aria-describedby={!canSave ? "activity-save-requirements" : undefined}
          data-form-submit="activity-save"
          disabled={pending || !canSave}
          type="submit"
        >
          {pending ? <LoaderCircleIcon className="animate-spin" /> : null}
          {pending ? "Guardando actividad…" : activityMessages.actions.save}
        </Button>
      </FormActions>
    </form>
  );
}

export function ActivityFormPanel(props: ActivityFormPanelProps) {
  const key =
    props.activity?.id ??
    `${props.initialStartsAt?.toISOString() ?? "new"}-${props.initialEndsAt?.toISOString() ?? "default"}`;
  return <ActivityEditor key={key} {...props} />;
}

function ActivityEditor(props: ActivityFormPanelProps) {
  const [dirty, setDirty] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const title = props.activity
    ? activityMessages.form.editTitle
    : activityMessages.form.createTitle;
  const form = (
    <ActivityForm
      activity={props.activity}
      initialEndsAt={props.initialEndsAt}
      initialCountryId={props.initialCountryId}
      initialStartsAt={props.initialStartsAt}
      model={props.model}
      onCompleted={() => {
        setDirty(false);
        props.onOpenChange(false);
      }}
      onDirtyChange={setDirty}
    />
  );

  function handleOpenChange(open: boolean) {
    if (!open && dirty) {
      setConfirmDiscardOpen(true);
      return;
    }
    props.onOpenChange(open);
  }

  return (
    <>
      <ResponsiveSheet
        presentation="editor"
        onOpenChange={handleOpenChange}
        open={props.open}
        title={title}
      >
        {form}
      </ResponsiveSheet>
      <ConfirmActionDialog
        cancelLabel="Seguir editando"
        confirmLabel="Descartar"
        description="Los cambios realizados en esta actividad se perderán."
        destructive
        onConfirm={() => {
          setDirty(false);
          setConfirmDiscardOpen(false);
          props.onOpenChange(false);
        }}
        onOpenChange={setConfirmDiscardOpen}
        open={confirmDiscardOpen}
        title="Descartar cambios sin guardar"
      />
    </>
  );
}

export type { ActivityFormPanelProps };
