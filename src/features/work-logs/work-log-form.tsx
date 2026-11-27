"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  CheckCircle2Icon,
  Clock3Icon,
  Link2OffIcon,
  PlayCircleIcon,
  SquareIcon,
  XCircleIcon,
} from "lucide-react";
import { useEffect, useState, useTransition } from "react";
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
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/product/states";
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
import { ActivityCombobox } from "@/features/work-logs/activity-combobox";
import { WorkLogAttachments } from "@/features/work-logs/work-log-attachments";
import { WorkLogTimer } from "@/features/work-logs/work-log-timer";
import type { WorkLogWorkspaceModel } from "@/features/work-logs/work-log-types";
import {
  formatDuration,
  formatWorkLogStatus,
  normalizeActivityTitle,
  normalizeCustomerDisplayName,
} from "@/lib/presentation/formatters";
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
}: {
  workspace: WorkLogWorkspaceModel;
  initialActivityId?: string;
  initialWorkLogId?: string;
}) {
  const active = workspace.activeWorkLog;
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
  const form = useForm<WorkLogFormValues>({
    defaultValues: defaultsFor(workspace, initialActivityId),
    resolver: zodResolver(workLogFormSchema),
  });

  useEffect(() => {
    form.reset(defaultsFor(workspace, initialActivityId));
  }, [active?.id, initialActivityId, workspace, form]);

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
  const completionReady = Boolean(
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
    ? "Elige la actividad que vas a atender."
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
    setCompletedRecord(null);
    if (!values.activityId) {
      form.setError("activityId", {
        message: "Selecciona una actividad para iniciar la jornada.",
      });
      return;
    }
    run(
      () => startWorkLog({ activityId: values.activityId }),
      "Jornada iniciada desde la actividad",
    );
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
      );
    });
  }

  function complete() {
    if (!active) return;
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
        <span>La jornada quedó guardada y vinculada a la actividad.</span>
        {completedRecord.activityId ? (
          <Link
            className="font-medium text-primary underline underline-offset-4"
            href={`/calendar?activityId=${completedRecord.activityId}`}
          >
            Volver a la actividad
          </Link>
        ) : null}
        <Link
          className="font-medium text-primary underline underline-offset-4"
          href={`/work-logs?record=${encodeURIComponent(completedRecord.historyId)}`}
        >
          Ver registro completado
        </Link>
      </AlertDescription>
    </Alert>
  ) : null;

  if (!active && !workspace.activities.length)
    return (
      <div className="space-y-4">
        {completionNotice}
        <EmptyState
          action={
            <Link
              className={buttonVariants({ className: "min-h-11" })}
              href="/calendar"
            >
              Ir al calendario
            </Link>
          }
          description="Cuando tengas una actividad asignada y pendiente, podrás iniciar aquí su jornada. También puedes abrirla directamente desde el calendario."
          title="No hay actividades listas para registrar"
        />
      </div>
    );

  return (
    <form
      className={`min-w-0 ${active ? "grid items-start gap-4 xl:grid-cols-[minmax(18rem,0.65fr)_minmax(0,1.35fr)]" : "space-y-4"}`}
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
        className="border-b border-border-subtle pb-4 xl:sticky xl:top-20 xl:col-start-1 xl:self-start"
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
                  : "Selecciona la actividad"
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
          <div className="min-w-0 space-y-2">
            <Label htmlFor="work-log-activity">Actividad programada</Label>
            <ActivityCombobox
              activities={workspace.activities}
              disabled={pending}
              id="work-log-activity"
              onValueChange={(value) =>
                form.setValue("activityId", value, {
                  shouldDirty: true,
                  shouldValidate: true,
                })
              }
              value={values.activityId}
            />
            <FieldError message={form.formState.errors.activityId?.message} />
            {!selectedActivity ? <p className="text-xs text-muted-foreground">Selecciona una actividad para habilitar el inicio.</p> : null}
            {selectedActivity ? (
              <dl
                aria-label="Contexto de la actividad"
                className="grid min-w-0 grid-cols-2 gap-x-4 gap-y-2 border-t border-border-subtle pt-3 text-sm sm:grid-cols-4"
              >
                <div className="min-w-0">
                  <dt className="text-xs text-muted-foreground">Cliente</dt>
                  <dd className="truncate font-medium">
                    {normalizeCustomerDisplayName(
                      selectedActivity.customer?.name,
                    ) ?? "Sin cliente"}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs text-muted-foreground">Técnico</dt>
                  <dd className="truncate font-medium">
                    {selectedActivity.assignedTo?.name ||
                      selectedActivity.assignedTo?.email ||
                      "Sin asignar"}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs text-muted-foreground">Referencia</dt>
                  <dd className="truncate font-medium">
                    {selectedActivity.partNumber || "Sin referencia"}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs text-muted-foreground">Territorio</dt>
                  <dd className="truncate font-medium">
                    {selectedActivity.country.name}
                    {selectedActivity.team
                      ? ` · ${selectedActivity.team.name}`
                      : ""}
                  </dd>
                </div>
              </dl>
            ) : null}
          </div>
        )}
        {active?.status === "IN_PROGRESS" ? (
          <WorkLogTimer
            disabled={pending || !active.capabilities.canUpdate}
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
          <fieldset className="min-w-0" disabled={pending || !canEditFields}>
            <FormSection
              density="compact"
              surface="plain"
              title="Datos y evidencia"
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

      {(!active && workspace.capabilities.canCreate) ||
      canSave ||
      canFinish ||
      canComplete ? (
        <FormActions className="bottom-[calc(4.5rem+env(safe-area-inset-bottom))] mx-0 md:bottom-0 sm:items-center xl:col-span-2">
          {!active && workspace.capabilities.canCreate ? (
            <Button disabled={pending || !selectedActivity} type="submit">
              <PlayCircleIcon /> Iniciar jornada
            </Button>
          ) : null}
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
  );
}
