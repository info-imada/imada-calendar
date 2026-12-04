"use client";

import { useClientReady } from "@/hooks/use-client-ready";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  CalendarDaysIcon,
  CheckCircle2Icon,
  Clock3Icon,
  Link2OffIcon,
  LoaderCircleIcon,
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
  onUnsavedChanges,
  onCompletionNavigate,
  contextual = false,
}: {
  workspace: WorkLogWorkspaceModel;
  initialActivityId?: string;
  initialWorkLogId?: string;
  onRefresh?: () => Promise<void>;
  onUnsavedChanges?: (dirty: boolean) => void;
  onCompletionNavigate?: () => void;
  contextual?: boolean;
}) {
  const ready = useClientReady();
  const active = workspace.activeWorkLog;
  const startHelpId = useId();
  const router = useRouter();
  const [finishOpen, setFinishOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [unlinkOpen, setUnlinkOpen] = useState(false);
  const [completedRecord, setCompletedRecord] = useState<{
    activityId: string | null;
    historyId: string;
  } | null>(null);
  const [manualLocationOpen, setManualLocationOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const starting = useRef(false);
  const form = useForm<WorkLogFormValues>({
    defaultValues: defaultsFor(workspace, initialActivityId),
    resolver: zodResolver(workLogFormSchema),
  });
  const lastSnapshot = useRef({ workspace, initialActivityId });
  const hasUnsavedChanges = Object.keys(form.formState.dirtyFields).length > 0;

  useEffect(() => {
    onUnsavedChanges?.(Boolean(active) && hasUnsavedChanges);
  }, [active, hasUnsavedChanges, onUnsavedChanges]);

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
      if (result.errorCode === "CONFLICT") {
        if (onRefresh) await onRefresh();
        router.refresh();
      }
      toast.error(
        result.errorCode === "WORK_CONTEXT_REQUIRED"
          ? "Pide a Administración que configure tu registro de tarea."
          : result.errorCode === "FORBIDDEN"
          ? "No tienes permisos para esta operación."
          : result.errorCode === "CONFLICT"
            ? "El registro cambió o ya fue procesado."
            : "Revisa los datos e inténtalo nuevamente.",
      );
    });
  }

  const canStart = Boolean(selectedActivity || (!values.activityId && workspace.canStartDirectly));

  function begin() {
    if (starting.current || pending || !canStart) return;
    starting.current = true;
    setCompletedRecord(null);
    run(async () => {
      try {
        return await startWorkLog(selectedActivity ? { activityId: selectedActivity.id } : {});
      } catch {
        return { success: false };
      } finally {
        starting.current = false;
      }
    }, "Hora de inicio marcada");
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
            ...draftFields(),
          }),
        "Borrador guardado",
        () => form.reset(values),
      );
    });
  }

  function draftFields() {
    return {
      customerId: values.customerId || undefined,
      customerLocationId: values.customerLocationId || undefined,
      machineReference: values.machineReference,
      location: values.location,
      description: values.description,
      attachmentIds: values.attachmentIds,
    };
  }

  function finish() {
    if (!active) return;
    const draft = active.source === "CALENDAR" && canSave && hasUnsavedChanges
      ? draftFields()
      : undefined;
    run(
      () => finishWorkLog({ workLogId: active.id, source: active.source, ...(draft && { draft }) }),
      "Hora de finalización marcada",
      draft ? () => form.reset(values) : undefined,
    );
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
      form.setError(manualLocationOpen || !selectedCustomer?.locations.length ? "location" : "customerLocationId", {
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
      "Registro cancelado",
    );
  }

  function unlink() {
    if (!active) return;
    setUnlinkOpen(false);
    run(
      () => unlinkWorkLog({ workLogId: active.id }),
      "Tarea desvinculada",
    );
  }

  const completionNotice = completedRecord ? (
    <Alert role="status" className="border-primary/25 bg-primary/5">
      <CheckCircle2Icon aria-hidden="true" />
      <AlertTitle>Registro completado</AlertTitle>
      <AlertDescription className="flex flex-wrap gap-x-4 gap-y-2">
        <span>{completedRecord.activityId ? "El registro quedó guardado y vinculado a la tarea." : "El registro quedó guardado en el historial."}</span>
        {completedRecord.activityId ? (
          <Link
            className="font-medium text-primary underline underline-offset-4"
            href={`/calendar?activityId=${completedRecord.activityId}`}
            onNavigate={onCompletionNavigate}
          >
            Volver a la tarea
          </Link>
        ) : null}
        {pending ? (
          <span role="status">Preparando historial…</span>
        ) : (
          <Link
            className="font-medium text-primary underline underline-offset-4"
            href={`/work-logs?record=${encodeURIComponent(completedRecord.historyId)}`}
            onNavigate={onCompletionNavigate}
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
        <h2 className="font-display text-base font-semibold">Inicio no disponible</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">Solicita a Administración acceso para registrar trabajo.</p>
      </section>
    </div>;

  return (
    <>
    <form
      className={`min-w-0 ${contextual ? "flex min-h-full flex-col gap-3" : active ? "mx-auto flex w-full max-w-4xl flex-col gap-3" : "w-full"}`}
      onSubmit={(event) => {
        event.preventDefault();
        if (!active) begin();
        else if (canComplete) complete();
        else if (canSave) save();
      }}
      aria-label="Registro de tarea"
    >
      {completionNotice ? <div className="xl:col-span-2">{completionNotice}</div> : null}
      <FormSection
        className={!active && !contextual ? "max-w-3xl border-b border-border-subtle pb-4" : "border-b border-border-subtle pb-3"}
        density="compact"
        surface="plain"
        title={
          active?.status === "COMPLETION_PENDING"
            ? "Registro pendiente de completar"
            : active?.status === "COMPLETED"
              ? "Registro completado"
              : active?.status === "CANCELLED"
                ? "Registro cancelado"
                : active
                  ? "Tarea en curso"
                  : "Hora de inicio pendiente"
        }
      >
        {active ? (
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {active.status !== "IN_PROGRESS" && <StatusBadge
              label={formatWorkLogStatus(active.status)}
              tone={active.status === "COMPLETED" ? "success" : active.status === "CANCELLED" ? "danger" : active.status === "COMPLETION_PENDING" ? "warning" : "info"}
            />}
            <span className="text-xs text-muted-foreground">
              Hora de {timezoneLabel(active.timezone)}
            </span>
          </div>
        ) : (
          <div className="min-w-0 space-y-4">
            <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p id={startHelpId} aria-live="polite" className="min-w-0 text-sm text-muted-foreground">
                {selectedActivity ? `Registrarás ${normalizeActivityTitle(selectedActivity.title)}.`
                  : canStart ? "Marca la hora de inicio para registrar el trabajo."
                  : workspace.activities.length ? "Elige una tarea agendada o pide a Administración que habilite el registro directo."
                  : "Pide a Administración que configure tu registro de tarea."}
              </p>
              <Button aria-describedby={startHelpId} className="min-h-11 w-full shrink-0 sm:w-fit" disabled={pending || !canStart} type="submit">
                {pending ? <LoaderCircleIcon aria-hidden="true" className="animate-spin" /> : <PlayCircleIcon aria-hidden="true" />}
                {pending ? "Marcando hora…" : "Marcar hora de inicio"}
              </Button>
            </div>
            {workspace.activities.length > 0 && (
              <section className="min-w-0 space-y-2 border-t border-border-subtle pt-3" aria-label="Tareas agendadas">
                <div className="flex items-center gap-2">
                  <CalendarDaysIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                  <Label htmlFor="work-log-activity">Tarea agendada <span className="font-normal text-muted-foreground">(opcional)</span></Label>
                </div>
                <div className="flex min-w-0 items-center gap-1.5">
                  <div className="min-w-0 flex-1">
                    <ActivityCombobox activities={workspace.activities} disabled={pending} id="work-log-activity"
                      onValueChange={(value) => form.setValue("activityId", value, { shouldDirty: true, shouldValidate: true })}
                      value={values.activityId} viewerTimezone={workspace.currentUser.timezone} />
                  </div>
                  {values.activityId && <Button aria-label="Quitar tarea agendada" disabled={pending} onClick={() => form.setValue("activityId", "", { shouldDirty: true })} size="icon" type="button" variant="ghost"><XIcon aria-hidden="true" /></Button>}
                </div>
                <FieldError message={form.formState.errors.activityId?.message} />
                {selectedActivity && (() => {
                  const schedule = activityOptionSchedule(selectedActivity, workspace.currentUser.timezone);
                  return <div className="min-w-0 space-y-1 border-l-2 border-primary/50 pl-3 text-sm">
                    <p className="font-medium">{normalizeActivityTitle(selectedActivity.title)}</p>
                    <p className="wrap-anywhere text-muted-foreground">
                      {[normalizeCustomerDisplayName(selectedActivity.customer?.name), selectedActivity.customerLocation?.name, selectedActivity.machineReference ?? selectedActivity.partNumber].filter(Boolean).join(" · ") || "Puedes añadir los datos después de marcar el inicio."}
                    </p>
                    <p className="text-xs text-muted-foreground">{formatCivilDate(schedule.start)} · {schedule.label} · {timezoneLabel(selectedActivity.schedulingTimezone ?? workspace.currentUser.timezone)}</p>
                  </div>;
                })()}
              </section>
            )}
          </div>
        )}
        {active?.status === "IN_PROGRESS" && (
          <p className="text-sm text-muted-foreground">
            Inicio · {formatWorkLogDateTime(active.startedAt, active.timezone)}
          </p>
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
      </FormSection>

      {active ? (
        <div className="min-w-0 xl:col-start-2">
            <fieldset className="min-w-0" disabled={!ready || pending || !canEditFields}>
            <FormSection
              density="compact"
              surface="plain"
              title={completeWithActivities ? "Resumen del registro" : "Datos del trabajo"}
            >
              {(active.activity?.description || active.activity?.partNumber) && (
                <details className="border-b border-border-subtle pb-2 text-sm">
                  <summary className="cursor-pointer font-medium">Trabajo previsto</summary>
                  {active.activity.partNumber && <p className="mt-2 break-words text-muted-foreground">Referencia · {active.activity.partNumber}</p>}
                  {active.activity.description && <p className="mt-2 whitespace-pre-wrap text-muted-foreground">{active.activity.description}</p>}
                </details>
              )}
              <div className="grid min-w-0 gap-3 sm:grid-cols-2">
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
                {!manualLocationOpen && !values.location && selectedCustomer?.locations.length ? <div className="min-w-0 space-y-2">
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
                  <Button className="h-auto min-h-8 px-0 text-xs text-muted-foreground" onClick={() => { form.setValue("customerLocationId", "", { shouldDirty: true }); setManualLocationOpen(true); }} size="sm" type="button" variant="ghost">Escribir otra ubicación</Button>
                </div> : null}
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
                {(manualLocationOpen || Boolean(values.location) || (selectedCustomer && !selectedCustomer.locations.length)) && <div className="min-w-0 space-y-2">
                  <Label htmlFor="work-log-manual-location">
                    Ubicación
                  </Label>
                  <Input
                    id="work-log-manual-location"
                    placeholder="Ej. Bodega norte"
                    {...form.register("location")}
                  />
                  <FieldError message={form.formState.errors.location?.message} />
                  {Boolean(selectedCustomer?.locations.length) && <Button className="h-auto min-h-8 px-0 text-xs text-muted-foreground" onClick={() => { form.setValue("location", "", { shouldDirty: true }); setManualLocationOpen(false); }} size="sm" type="button" variant="ghost">Elegir ubicación del cliente</Button>}
                </div>}
                <div className="min-w-0 space-y-2 sm:col-span-2">
                  <Label htmlFor="work-log-description">Descripción del trabajo realizado</Label>
                  <Textarea
                    aria-invalid={Boolean(form.formState.errors.description)}
                    className="min-h-28"
                    id="work-log-description"
                    placeholder="Describe el trabajo, las revisiones y los resultados"
                    {...form.register("description")}
                  />
                  <FieldError
                    message={form.formState.errors.description?.message}
                  />
                </div>
              </div>
            </FormSection>
          </fieldset>
          <section aria-label="Adjuntos del registro" className="min-w-0 border-t border-border py-4">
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
              <Link2OffIcon /> Desvincular tarea agendada
            </Button>
          ) : null}
          {active.capabilities.canCancel ? (
            <Button
              disabled={pending}
              onClick={() => setCancelOpen(true)}
              type="button"
              variant="ghost"
            >
              <XCircleIcon /> Cancelar registro
            </Button>
          ) : null}
        </div>
      ) : null}

      {canSave ||
      canFinish ||
      canComplete ? (
        <FormActions className={contextual ? "bottom-0 mx-0 flex-nowrap! sm:items-center" : "bottom-[calc(4.5rem+env(safe-area-inset-bottom))] mx-0 flex-nowrap! md:bottom-0 sm:items-center"}>
          {hasUnsavedChanges && <p className="sr-only" role="status">Cambios sin guardar</p>}
          {canSave ? (
            <Button aria-label="Guardar como borrador" className="min-w-0 shrink! px-2.5 sm:px-4" disabled={pending} type="submit" variant="outline">
              <Clock3Icon className="hidden sm:inline" /> <span className="sm:hidden">Borrador</span><span className="hidden sm:inline">Guardar como borrador</span>
            </Button>
          ) : null}
          {canFinish ? (
            <Button
              aria-label="Marcar hora de finalización"
              className="min-w-0 flex-1! px-2.5 sm:flex-none! sm:px-4"
              disabled={pending}
              onClick={() => setFinishOpen(true)}
              type="button"
            >
              <SquareIcon className="hidden sm:inline" /> <span className="sm:hidden">Marcar hora de fin</span><span className="hidden sm:inline">Marcar hora de finalización</span>
            </Button>
          ) : null}
          {canComplete ? (
            <Button disabled={pending || !completionReady} type="submit">
              <CheckCircle2Icon /> Guardar registro de tarea
            </Button>
          ) : null}
        </FormActions>
      ) : null}

      <ConfirmActionDialog
        confirmLabel="Marcar hora de finalización"
        description="La hora de finalización se tomará del servidor y ya no podrá modificarse. Después podrás completar los datos del registro."
        destructive
        onConfirm={() => {
          setFinishOpen(false);
          finish();
        }}
        onOpenChange={setFinishOpen}
        open={finishOpen}
        title="¿Marcar hora de finalización?"
      />
      <ConfirmActionDialog
        confirmLabel="Desvincular"
        description="El registro y sus evidencias se conservarán. La tarea recuperará el estado previo, salvo si se fijó un estado manual."
        destructive
        onConfirm={unlink}
        onOpenChange={setUnlinkOpen}
        open={unlinkOpen}
        title="¿Desvincular tarea agendada?"
      />

      <Dialog onOpenChange={setCancelOpen} open={cancelOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>¿Cancelar registro?</DialogTitle>
            <DialogDescription>
              El registro conservará los adjuntos y el historial. Indica el motivo de la cancelación.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="work-log-cancel-reason">
              Motivo de cancelación
            </Label>
            <Textarea
              id="work-log-cancel-reason"
              onChange={(event) => setCancelReason(event.target.value)}
              placeholder="Ej. Inicio marcado por error"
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
              Cancelar registro
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
    {active?.source === "CALENDAR" && <JourneyActivities key={active.id} journey={active} catalog={workspace.journeyActivityCatalog} customers={workspace.customers} onRefresh={onRefresh} />}
    </>
  );
}
