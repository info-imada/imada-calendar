"use client";

import { useClientReady } from "@/hooks/use-client-ready";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  CalendarDaysIcon,
  CheckCircle2Icon,
  Clock3Icon,
  Link2OffIcon,
  LoaderCircleIcon,
  MapPinIcon,
  PlayCircleIcon,
  SquareIcon,
  XCircleIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import Link from "next/link";

import {
  cancelWorkLog,
  completeWorkLog,
  finishWorkLog,
  resetWorkLogStart,
  saveWorkLogDraft,
  startWorkLog,
  unlinkWorkLog,
} from "@/app/actions/work-logs";
import {
  ConfirmActionDialog,
  FormActions,
  FormSection,
} from "@/components/product/forms";
import { StatusBadge } from "@/components/product/badges";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ActivityCombobox, activityOptionSchedule } from "@/features/work-logs/activity-combobox";
import { JourneyActivities } from "./journey-activities";
import { WorkLogAttachments } from "@/features/work-logs/work-log-attachments";
import { WorkLogTimer } from "@/features/work-logs/work-log-timer";
import type { WorkLogWorkspaceModel } from "@/features/work-logs/work-log-types";
import {
  formatDuration,
  formatWorkLogStatus,
  normalizeActivityTitle,
  normalizeCustomerDisplayName,
} from "@/lib/presentation/formatters";
import { formatCivilDate, timezoneLabel } from "@/lib/dates/timezone";
import { formatWorkLogDateTime } from "@/lib/work-logs/time";
import { useRouter } from "next/navigation";

const workLogFormSchema = z.object({
  activityId: z.string(),
  // Shared records serialize MariaDB BIGINT attachment IDs as decimal strings;
  // the source is still resolved server-side before any mutation.
  attachmentIds: z
    .array(z.union([z.string().cuid(), z.string().regex(/^\d+$/)]))
    .max(5),
  customerId: z.string(),
  customerLocationId: z.string(),
  description: z
    .string()
    .max(10_000, "La descripción supera el límite de 10.000 caracteres."),
  location: z
    .string()
    .max(255, "La ubicación manual supera el límite de 255 caracteres."),
  machineReference: z
    .string()
    .max(255, "El modelo o serie supera el límite de 255 caracteres."),
});

type WorkLogFormValues = z.infer<typeof workLogFormSchema>;

function defaultsFor(
  workspace: WorkLogWorkspaceModel,
  initialActivityId?: string,
): WorkLogFormValues {
  const active = workspace.activeWorkLog;

  return {
    activityId: active?.activityId ?? initialActivityId ?? "",
    attachmentIds: active?.attachments.map((attachment) => attachment.id) ?? [],
    customerId: active?.customer?.id ?? "",
    customerLocationId: active?.customerLocation?.id ?? "",
    description: active?.description ?? "",
    location: active?.location ?? "",
    machineReference: active?.machineReference ?? "",
  };
}

function FieldError({ message }: { message?: string }) {
  return message ? (
    <p className="text-xs text-destructive" role="alert">
      {message}
    </p>
  ) : null;
}

export function WorkLogForm({
  workspace,
  initialActivityId,
  onRefresh,
  contextual = false,
}: {
  workspace: WorkLogWorkspaceModel;
  initialActivityId?: string;
  initialWorkLogId?: string;
  onRefresh?: () => Promise<void>;
  contextual?: boolean;
}) {
  const ready = useClientReady();
  const active = workspace.activeWorkLog;
  const startHelpId = useId();
  const territories = workspace.manualTerritories ?? [];
  const [territoryId, setTerritoryId] = useState("");
  const territory = territories.find((option) => (option.teamId ?? option.countryId) === territoryId)
    ?? (territories.length === 1 ? territories[0] : undefined);
  const router = useRouter();
  const [finishOpen, setFinishOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [unlinkOpen, setUnlinkOpen] = useState(false);
  const [completedRecord, setCompletedRecord] = useState<{
    activityId: string | null;
    historyId: string;
  } | null>(null);
  const [pending, startTransition] = useTransition();
  const starting = useRef(false);
  const form = useForm<WorkLogFormValues>({
    defaultValues: defaultsFor(workspace, initialActivityId),
    resolver: zodResolver(workLogFormSchema),
  });
  const lastSnapshot = useRef({ workspace, initialActivityId });
  const hasUnsavedChanges = Object.keys(form.formState.dirtyFields).length > 0;

  useEffect(() => {
    const previous = lastSnapshot.current;
    if (previous.workspace === workspace && previous.initialActivityId === initialActivityId) return;
    lastSnapshot.current = { workspace, initialActivityId };
    const sameJourney = active && previous.workspace.activeWorkLog?.id === active.id &&
      previous.workspace.activeWorkLog.source === active.source;
    const previousSelection = form.getValues("activityId");
    const keepSelection = !active && !previous.workspace.activeWorkLog && previous.initialActivityId === initialActivityId
      && (previousSelection === "" || workspace.activities.some(activity => activity.id === previousSelection));
    const defaults = defaultsFor(workspace, initialActivityId);
    form.reset({ ...defaults, activityId: keepSelection ? previousSelection : defaults.activityId }, { keepDirtyValues: Boolean(sameJourney) });
  }, [active, initialActivityId, workspace, form]);

  const watchedValues = useWatch({ control: form.control });
  const values: WorkLogFormValues = {
    activityId: watchedValues.activityId ?? "",
    attachmentIds: watchedValues.attachmentIds ?? [],
    customerId: watchedValues.customerId ?? "",
    customerLocationId: watchedValues.customerLocationId ?? "",
    description: watchedValues.description ?? "",
    location: watchedValues.location ?? "",
    machineReference: watchedValues.machineReference ?? "",
  };
  const selectedCustomer = workspace.customers.find(
    (customer) => customer.id === values.customerId,
  );
  const selectedActivity = workspace.activities.find(
    (activity) => activity.id === values.activityId,
  );
  const selectedCustomerLocation = selectedCustomer?.locations.find(
    (location) => location.id === values.customerLocationId,
  );
  const canEditFields = Boolean(
    active &&
    (active.capabilities.canUpdate || active.capabilities.canComplete) &&
    !["COMPLETED", "CANCELLED"].includes(active.status),
  );
  const completeWithActivities = active?.source === "CALENDAR" && !active.activityId && Boolean(active.recordedActivities?.length);
  const completionReady = completeWithActivities || Boolean(
    active &&
    values.customerId &&
    values.machineReference.trim() &&
    values.description.trim() &&
    (values.customerLocationId || values.location.trim()),
  );
  const canSave = Boolean(
    active?.capabilities.canUpdate && active.status === "IN_PROGRESS",
  );
  const canFinish = Boolean(
    active?.capabilities.canFinish && active.status === "IN_PROGRESS",
  );
  const canComplete = Boolean(
    active?.capabilities.canComplete && active.status === "COMPLETION_PENDING",
  );
  const nextStep = !active
    ? "Selecciona el territorio o vincula una actividad."
    : canFinish
      ? "Siguiente paso: marcar finalización cuando termine el trabajo."
      : canComplete
        ? "Siguiente paso: completar los datos y cerrar el registro."
        : active.status === "COMPLETED"
          ? "Registro completado."
          : active.status === "CANCELLED"
            ? "Jornada cancelada."
            : "Consulta el estado de esta jornada.";

  function run(
    action: () => Promise<{ success: boolean; errorCode?: string }>,
    successMessage: string,
    onSuccess?: () => void,
  ) {
    startTransition(async () => {
      const result = await action();
      if (result.success) {
        onSuccess?.();
        toast.success(successMessage);
        if (onRefresh) await onRefresh();
        router.refresh();
        return;
      }
      toast.error(
        result.errorCode === "FORBIDDEN"
          ? "No tienes permisos para esta operación."
          : result.errorCode === "CONFLICT"
            ? "El registro cambió o ya fue procesado."
            : "Revisa los datos e inténtalo nuevamente.",
      );
    });
  }

  function begin() {
    if (starting.current || pending || (!selectedActivity && (!territory || values.activityId))) return;
    const target = selectedActivity
      ? { activityId: selectedActivity.id }
      : { countryId: territory!.countryId, teamId: territory!.teamId };
    starting.current = true;
    setCompletedRecord(null);
    run(async () => {
      try {
        return await startWorkLog(target);
      } catch {
        return { success: false };
      } finally {
        starting.current = false;
      }
    }, selectedActivity ? "Jornada iniciada desde la actividad" : "Jornada iniciada");
  }

  function save() {
    if (!active) return;
    void form.trigger().then((valid) => {
      if (!valid) return;
      run(
        () =>
          saveWorkLogDraft({
            workLogId: active.id,
            ...(active.source === "CONTROL_HORARIO"
              ? { source: active.source }
              : {}),
            customerId: values.customerId || undefined,
            customerLocationId: values.customerLocationId || undefined,
            machineReference: values.machineReference,
            location: values.location,
            description: values.description,
            attachmentIds: values.attachmentIds,
          }),
        "Borrador guardado",
        () => form.reset(values),
      );
    });
  }

  function complete() {
    if (!active) return;
    if (completeWithActivities) {
      run(() => completeWorkLog({ workLogId: active.id, source: "CALENDAR", useActivities: true }), "Registro completado",
        () => setCompletedRecord({ activityId: null, historyId: active.historyId }));
      return;
    }
    if (!values.customerId)
      form.setError("customerId", { message: "Selecciona un cliente." });
    if (!values.machineReference.trim())
      form.setError("machineReference", {
        message: "Indica el modelo o número de serie.",
      });
    if (!values.description.trim())
      form.setError("description", {
        message: "Describe el trabajo realizado.",
      });
    if (!values.customerLocationId && !values.location.trim()) {
      form.setError("customerLocationId", {
        message: "Selecciona una ubicación o indica una ubicación manual.",
      });
    }
    if (!completionReady) return;
    void form.trigger().then((valid) => {
      if (!valid) return;
      run(
        () =>
          completeWorkLog({
            workLogId: active.id,
            ...(active.source === "CONTROL_HORARIO"
              ? { source: active.source }
              : {}),
            customerId: values.customerId,
            customerLocationId: values.customerLocationId || undefined,
            machineReference: values.machineReference,
            location: values.location || undefined,
            description: values.description,
            attachmentIds: values.attachmentIds,
          }),
        "Registro completado",
        () =>
          setCompletedRecord({
            activityId: active.activityId,
            historyId: active.historyId,
          }),
      );
    });
  }

  function cancel() {
    if (!active) return;
    const reason = cancelReason.trim();
    if (reason.length < 2) return;
    setCancelOpen(false);
    run(
      () => cancelWorkLog({ workLogId: active.id, reason }),
      "Jornada cancelada",
    );
  }

  function unlink() {
    if (!active) return;
    setUnlinkOpen(false);
    run(
      () => unlinkWorkLog({ workLogId: active.id }),
      "Actividad desvinculada",
    );
  }

  const completionNotice = completedRecord ? (
    <Alert role="status" className="border-primary/25 bg-primary/5">
      <CheckCircle2Icon aria-hidden="true" />
      <AlertTitle>Registro completado</AlertTitle>
      <AlertDescription className="flex flex-wrap gap-x-4 gap-y-2">
        <span>{completedRecord.activityId ? "La jornada quedó guardada y vinculada a la actividad." : "La jornada quedó guardada en el historial."}</span>
        {completedRecord.activityId ? (
          <Link
            className="font-medium text-primary underline underline-offset-4"
            href={`/calendar?activityId=${completedRecord.activityId}`}
          >
            Volver a la actividad
          </Link>
        ) : null}
        {pending ? (
          <span role="status">Preparando historial…</span>
        ) : (
          <Link
            className="font-medium text-primary underline underline-offset-4"
            href={`/work-logs?record=${encodeURIComponent(completedRecord.historyId)}`}
          >
            Ver registro completado
          </Link>
        )}
      </AlertDescription>
    </Alert>
  ) : null;

  if (!active && !workspace.capabilities.canCreate)
    return <div className="space-y-4">
      {completionNotice}
      <section className="max-w-xl space-y-2 rounded-xl bg-muted px-4 py-4 sm:px-5">
        <h2 className="font-display text-base font-semibold">Inicio de jornada no disponible</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">Solicita a Administración acceso a un país o equipo para registrar trabajo.</p>
      </section>
    </div>;

  return (
    <>
      {active?.source === "CALENDAR" && <JourneyActivities key={active.id} journey={active} catalog={workspace.journeyActivityCatalog} customers={workspace.customers} onRefresh={onRefresh} />}
    <form
      className={`min-w-0 ${contextual ? "flex min-h-full flex-col gap-4" : active ? "grid items-start gap-6 xl:grid-cols-[minmax(16rem,0.55fr)_minmax(0,1.45fr)]" : "w-full"}`}
      onSubmit={(event) => {
        event.preventDefault();
        if (!active) begin();
        else if (canComplete) complete();
        else if (canSave) save();
      }}
      aria-label="Registro de jornada"
    >
      {completionNotice ? <div className="xl:col-span-2">{completionNotice}</div> : null}
      <FormSection
        className={!active && !contextual ? "max-w-5xl py-2 sm:py-4" : contextual ? "border-b border-border-subtle pb-4" : "rounded-xl bg-muted/55 px-4 py-4 sm:px-5 xl:sticky xl:top-6 xl:col-start-1 xl:self-start"}
        density="compact"
        surface="plain"
        title={
          active?.status === "COMPLETION_PENDING"
            ? "Jornada pendiente de completar"
            : active?.status === "COMPLETED"
              ? "Registro completado"
              : active?.status === "CANCELLED"
                ? "Jornada cancelada"
                : active
                  ? "Jornada activa"
                  : "Iniciar jornada"
        }
      >
        {active ? (
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <StatusBadge
              label={formatWorkLogStatus(active.status)}
              tone={active.status === "COMPLETED" ? "success" : active.status === "CANCELLED" ? "danger" : active.status === "COMPLETION_PENDING" ? "warning" : "info"}
            />
            <span className="text-xs text-muted-foreground">
              Hora del servidor · {active.timezone}
            </span>
          </div>
        ) : (
          <div className="min-w-0">
            <p className="mb-4 max-w-prose text-sm text-muted-foreground">Vincula un servicio previsto o inicia desde un territorio para registrar los trabajos durante la jornada.</p>
            <div className={`grid min-w-0 divide-y divide-border-subtle border-y border-border-subtle ${!contextual ? "lg:grid-cols-2 lg:divide-x lg:divide-y-0" : ""}`}>
              {workspace.activities.length > 0 && <section className="min-w-0 py-4 lg:pr-4" aria-label="Desde una actividad programada">
                <div className="mb-3 flex items-start gap-2.5">
                  <CalendarDaysIcon aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
                  <div className="min-w-0">
                    <Label className="font-semibold" htmlFor="work-log-activity">Desde una actividad programada</Label>
                    <p className="mt-0.5 text-xs text-muted-foreground">{workspace.activities.length} {workspace.activities.length === 1 ? "actividad para registrar" : "actividades para registrar"}</p>
                  </div>
                </div>
                <div className="flex min-w-0 items-center gap-1.5">
                  <div className="min-w-0 flex-1">
                    <ActivityCombobox activities={workspace.activities} disabled={pending} id="work-log-activity"
                      onValueChange={(value) => form.setValue("activityId", value, { shouldDirty: true, shouldValidate: true })}
                      value={values.activityId} viewerTimezone={workspace.currentUser.timezone} />
                  </div>
                  {values.activityId && <Button aria-label="Quitar actividad vinculada" disabled={pending} onClick={() => form.setValue("activityId", "", { shouldDirty: true })} size="icon" type="button" variant="ghost"><XIcon aria-hidden="true" /></Button>}
                </div>
                <FieldError message={form.formState.errors.activityId?.message} />
              </section>}
              {territories.length > 0 && <section className={`min-w-0 py-4 ${!contextual && workspace.activities.length ? "lg:pl-4" : ""}`} aria-label="Jornada sin actividad programada">
                <div className="mb-3 flex items-start gap-2.5">
                  <MapPinIcon aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold">Jornada sin actividad programada</h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">Añade intervenciones cuando la jornada esté en curso.</p>
                  </div>
                </div>
                {selectedActivity
                  ? <Button className="min-h-11 px-2" onClick={() => form.setValue("activityId", "", { shouldDirty: true })} type="button" variant="ghost">Registrar sin actividad</Button>
                  : <Select disabled={pending} value={territory?.teamId ?? territory?.countryId ?? ""} onValueChange={(value) => setTerritoryId(value ?? "")}>
                      <SelectTrigger id="work-log-territory" aria-label="Territorio del trabajo" aria-describedby={startHelpId} className="min-h-11 w-full">
                        <SelectValue placeholder="Selecciona un país o equipo">{territory?.label}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {territories.map((option) => <SelectItem key={option.teamId ?? option.countryId} value={option.teamId ?? option.countryId}>{option.label}</SelectItem>)}
                      </SelectContent>
                    </Select>}
              </section>}
            </div>
            {selectedActivity && (() => {
              const schedule = activityOptionSchedule(selectedActivity, workspace.currentUser.timezone);
              return <div className="mt-4 min-w-0 rounded-lg bg-muted/55 p-3 sm:p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">Actividad vinculada a la jornada</h3>
                  <StatusBadge label={selectedActivity.status.name} tone={selectedActivity.status.code === "IN_PROGRESS" ? "warning" : "info"} />
                </div>
                <dl aria-label="Contexto de la actividad" className="mt-3 grid min-w-0 gap-x-4 gap-y-2 text-sm min-[360px]:grid-cols-2">
                  <div className="min-w-0"><dt className="text-xs text-muted-foreground">Cliente</dt><dd className="wrap-anywhere font-medium">{normalizeCustomerDisplayName(selectedActivity.customer?.name) ?? "Sin cliente"}</dd></div>
                  <div className="min-w-0"><dt className="text-xs text-muted-foreground">Territorio</dt><dd className="wrap-anywhere font-medium">{selectedActivity.country.name}{selectedActivity.team ? ` · ${selectedActivity.team.name}` : ""}</dd></div>
                  <div className="min-w-0"><dt className="text-xs text-muted-foreground">Horario</dt><dd className="wrap-anywhere font-medium">{formatCivilDate(schedule.start)} · {schedule.label} · {timezoneLabel(selectedActivity.schedulingTimezone ?? workspace.currentUser.timezone)}</dd></div>
                  <div className="min-w-0"><dt className="text-xs text-muted-foreground">Técnico</dt><dd className="wrap-anywhere font-medium">{selectedActivity.assignedTo?.name || selectedActivity.assignedTo?.email || "Sin asignar"}</dd></div>
                  {selectedActivity.partNumber && <div className="min-w-0"><dt className="text-xs text-muted-foreground">Referencia</dt><dd className="wrap-anywhere font-medium">{selectedActivity.partNumber}</dd></div>}
                </dl>
              </div>;
            })()}
            <div className="mt-4 flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p id={startHelpId} aria-live="polite" className="min-w-0 text-sm text-muted-foreground">
                {selectedActivity || (territory && !values.activityId) ? "El cronómetro comienza al iniciar."
                  : territories.length ? "Selecciona un territorio o una actividad para continuar."
                    : "Selecciona la actividad que vas a registrar."}
              </p>
              <Button aria-describedby={startHelpId} className="min-h-11 w-full shrink-0 sm:w-fit" disabled={pending || (!selectedActivity && (!territory || Boolean(values.activityId)))} type="submit">
                {pending ? <LoaderCircleIcon aria-hidden="true" className="animate-spin" /> : <PlayCircleIcon aria-hidden="true" />} {pending ? "Iniciando…" : "Iniciar jornada"}
              </Button>
            </div>
          </div>
        )}
        {active?.status === "IN_PROGRESS" ? (
          <WorkLogTimer
            key={active.startedAt}
            allowReset={active.capabilities.canUpdate}
            disabled={pending}
            onReset={() =>
              run(
                () =>
                  resetWorkLogStart({
                    workLogId: active.id,
                    source: active.source,
                  }),
                "Hora de inicio reiniciada",
              )
            }
            serverNow={workspace.serverNow}
            startedAt={active.startedAt}
            startResetUsedAt={active.startResetUsedAt}
          />
        ) : null}
        {active && active.status !== "IN_PROGRESS" ? (
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">Inicio</dt>
              <dd className="mt-1 font-medium">{formatWorkLogDateTime(active.startedAt, active.timezone)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Finalización</dt>
              <dd className="mt-1 font-medium">{active.endedAt ? formatWorkLogDateTime(active.endedAt, active.timezone) : "Sin finalizar"}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Duración</dt>
              <dd className="mt-1 font-mono font-semibold">{formatDuration(active.durationMinutes) ?? "En curso"}</dd>
            </div>
          </dl>
        ) : null}
        {active?.activity ? (
          <p className="min-w-0 text-sm text-muted-foreground">
            <span className="font-medium text-foreground">
              {normalizeActivityTitle(active.activity.title)}
            </span>
            {active.customer
              ? ` · ${normalizeCustomerDisplayName(active.customer.name)}`
              : ""}
          </p>
        ) : null}
        {active ? (
          <p className="text-sm font-medium" role="status">
            {nextStep}
          </p>
        ) : null}
      </FormSection>

      {active ? (
        <div className="min-w-0 xl:col-start-2">
            <fieldset className="min-w-0" disabled={!ready || pending || !canEditFields}>
            <FormSection
              density="compact"
              surface="plain"
              title={completeWithActivities ? "Resumen general de la jornada" : "Datos del trabajo"}
            >
              <div className="grid min-w-0 gap-3 md:grid-cols-2">
                <div className="min-w-0 space-y-2">
                  <Label htmlFor="work-log-customer">Cliente</Label>
                  <Select
                    onValueChange={(value) => {
                      form.setValue("customerId", value ?? "", {
                        shouldDirty: true,
                      });
                      form.setValue("customerLocationId", "", {
                        shouldDirty: true,
                      });
                    }}
                    value={values.customerId}
                  >
                    <SelectTrigger
                      aria-invalid={Boolean(form.formState.errors.customerId)}
                      className="w-full"
                      id="work-log-customer"
                    >
                      <SelectValue placeholder="Selecciona un cliente">
                        {normalizeCustomerDisplayName(selectedCustomer?.name)}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {workspace.customers.map((customer) => (
                        <SelectItem key={customer.id} value={customer.id}>
                          {normalizeCustomerDisplayName(customer.name)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldError
                    message={form.formState.errors.customerId?.message}
                  />
                </div>
                <div className="min-w-0 space-y-2">
                  <Label htmlFor="work-log-location">Ubicación</Label>
                  <Select
                    disabled={!selectedCustomer?.locations.length}
                    onValueChange={(value) =>
                      form.setValue("customerLocationId", value ?? "", {
                        shouldDirty: true,
                      })
                    }
                    value={values.customerLocationId}
                  >
                    <SelectTrigger
                      aria-invalid={Boolean(
                        form.formState.errors.customerLocationId,
                      )}
                      className="w-full"
                      id="work-log-location"
                    >
                      <SelectValue
                        placeholder={
                          selectedCustomer
                            ? "Selecciona una ubicación"
                            : "Selecciona primero un cliente"
                        }
                      >
                        {selectedCustomerLocation?.name}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {selectedCustomer?.locations.map((item) => (
                        <SelectItem key={item.id} value={item.id}>
                          {item.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldError
                    message={form.formState.errors.customerLocationId?.message}
                  />
                </div>
                <div className="min-w-0 space-y-2">
                  <Label htmlFor="work-log-reference">
                    Modelo o número de serie
                  </Label>
                  <Input
                    aria-invalid={Boolean(form.formState.errors.machineReference)}
                    id="work-log-reference"
                    placeholder="Ej. IMADA-12345"
                    {...form.register("machineReference")}
                  />
                  <FieldError
                    message={form.formState.errors.machineReference?.message}
                  />
                </div>
                <div className="min-w-0 space-y-2">
                  <Label htmlFor="work-log-manual-location">
                    Ubicación manual{" "}
                    <span className="font-normal text-muted-foreground">
                      (si no está en catálogo)
                    </span>
                  </Label>
                  <Input
                    id="work-log-manual-location"
                    placeholder="Ej. Bodega norte"
                    {...form.register("location")}
                  />
                  <FieldError message={form.formState.errors.location?.message} />
                </div>
                <div className="min-w-0 space-y-2 md:col-span-2">
                  <Label htmlFor="work-log-description">Descripción</Label>
                  <Textarea
                    aria-invalid={Boolean(form.formState.errors.description)}
                    className="min-h-28"
                    id="work-log-description"
                    placeholder="Describe las actividades, revisiones y resultados de la tarea"
                    {...form.register("description")}
                  />
                  <FieldError
                    message={form.formState.errors.description?.message}
                  />
                </div>
              </div>
            </FormSection>
          </fieldset>
          <section aria-label="Evidencia de la jornada" className="min-w-0 border-t border-border py-4">
            <WorkLogAttachments
              attachments={active.attachments}
              onChange={(ids) => form.setValue("attachmentIds", ids, { shouldDirty: true, shouldValidate: true })}
              readOnly={pending || !canEditFields}
              source={active.source}
              workLogId={active.id}
            />
            <FieldError message={form.formState.errors.attachmentIds?.message} />
          </section>
        </div>
      ) : null}

      {active &&
      (active.capabilities.canUnlink || active.capabilities.canCancel) ? (
        <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3 xl:col-span-2">
          {active.capabilities.canUnlink ? (
            <Button
              disabled={pending}
              onClick={() => setUnlinkOpen(true)}
              type="button"
              variant="ghost"
            >
              <Link2OffIcon /> Desvincular actividad
            </Button>
          ) : null}
          {active.capabilities.canCancel ? (
            <Button
              disabled={pending}
              onClick={() => setCancelOpen(true)}
              type="button"
              variant="ghost"
            >
              <XCircleIcon /> Cancelar jornada
            </Button>
          ) : null}
        </div>
      ) : null}

      {canSave ||
      canFinish ||
      canComplete ? (
        <FormActions className={contextual ? "bottom-0 mx-0 flex-col! sm:flex-row! sm:items-center xl:col-span-2" : "bottom-[calc(4.5rem+env(safe-area-inset-bottom))] mx-0 flex-col! md:bottom-0 sm:flex-row! sm:items-center xl:col-span-2"}>
          {hasUnsavedChanges && <p className="flex items-center justify-center text-xs text-muted-foreground sm:mr-auto sm:justify-start" role="status">Cambios sin guardar</p>}
          {canSave ? (
            <Button disabled={pending} type="submit" variant="outline">
              <Clock3Icon /> Guardar borrador
            </Button>
          ) : null}
          {canFinish ? (
            <Button
              disabled={pending}
              onClick={() => setFinishOpen(true)}
              type="button"
            >
              <SquareIcon /> Marcar finalización
            </Button>
          ) : null}
          {canComplete ? (
            <Button disabled={pending || !completionReady} type="submit">
              <CheckCircle2Icon /> Completar registro
            </Button>
          ) : null}
        </FormActions>
      ) : null}

      <ConfirmActionDialog
        confirmLabel="Marcar finalización"
        description="La hora de finalización se tomará del servidor y ya no podrá modificarse. Después podrás completar los datos del registro."
        destructive
        onConfirm={() => {
          setFinishOpen(false);
          if (active)
            run(
              () =>
                finishWorkLog({ workLogId: active.id, source: active.source }),
              "Finalización marcada",
            );
        }}
        onOpenChange={setFinishOpen}
        open={finishOpen}
        title="¿Marcar finalización?"
      />
      <ConfirmActionDialog
        confirmLabel="Desvincular"
        description="La jornada y sus evidencias se conservarán. La actividad volverá al estado previo salvo que un administrador haya fijado un override manual."
        destructive
        onConfirm={unlink}
        onOpenChange={setUnlinkOpen}
        open={unlinkOpen}
        title="¿Desvincular actividad?"
      />

      <Dialog onOpenChange={setCancelOpen} open={cancelOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>¿Cancelar jornada?</DialogTitle>
            <DialogDescription>
              La jornada conservará evidencia e historial, liberará la jornada
              activa y se desvinculará de la actividad. Indica el motivo para la
              auditoría.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="work-log-cancel-reason">
              Motivo de cancelación
            </Label>
            <Textarea
              id="work-log-cancel-reason"
              onChange={(event) => setCancelReason(event.target.value)}
              placeholder="Ej. Jornada iniciada por error"
              value={cancelReason}
            />
          </div>
          <DialogFooter>
            <Button
              onClick={() => setCancelOpen(false)}
              type="button"
              variant="outline"
            >
              Volver
            </Button>
            <Button
              disabled={pending || cancelReason.trim().length < 2}
              onClick={cancel}
              type="button"
              variant="destructive"
            >
              Cancelar jornada
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
    </>
  );
}
