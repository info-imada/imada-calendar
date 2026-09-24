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

import {
  cancelWorkLog,
  completeWorkLog,
  finishWorkLog,
  resetWorkLogStart,
  saveWorkLogDraft,
  startWorkLog,
  unlinkWorkLog,
} from "@/app/actions/work-logs";
import { ConfirmActionDialog, FormActions, FormSection } from "@/components/product/forms";
import { Badge } from "@/components/ui/badge";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ActivityCombobox } from "@/features/work-logs/activity-combobox";
import { WorkLogAttachments } from "@/features/work-logs/work-log-attachments";
import { WorkLogTimer } from "@/features/work-logs/work-log-timer";
import type { WorkLogWorkspaceModel } from "@/features/work-logs/work-log-types";
import { formatWorkLogStatus } from "@/lib/presentation/formatters";
import { useRouter } from "next/navigation";

const workLogFormSchema = z.object({
  activityId: z.string(),
  // Shared records serialize MariaDB BIGINT attachment IDs as decimal strings;
  // the source is still resolved server-side before any mutation.
  attachmentIds: z.array(z.union([z.string().cuid(), z.string().regex(/^\d+$/)])).max(5),
  customerId: z.string(),
  customerLocationId: z.string(),
  description: z.string().max(10_000, "La descripción supera el límite de 10.000 caracteres."),
  location: z.string().max(255, "La ubicación manual supera el límite de 255 caracteres."),
  machineReference: z.string().max(255, "El modelo o serie supera el límite de 255 caracteres."),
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
  return message ? <p className="text-xs text-destructive" role="alert">{message}</p> : null;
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
  const selectedActivity = workspace.activities.find((activity) => activity.id === values.activityId);
  const selectedCustomerLocation = selectedCustomer?.locations.find(
    (location) => location.id === values.customerLocationId,
  );
  const canEditFields = Boolean(
    active && !["COMPLETED", "CANCELLED"].includes(active.status),
  );
  const completionReady = Boolean(
    active
      && values.customerId
      && values.machineReference.trim()
      && values.description.trim()
      && (values.customerLocationId || values.location.trim()),
  );

  function run(
    action: () => Promise<{ success: boolean; errorCode?: string }>,
    successMessage: string,
  ) {
    startTransition(async () => {
      const result = await action();
      if (result.success) {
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
    if (!values.activityId) {
      form.setError("activityId", { message: "Selecciona una actividad para iniciar la jornada." });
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
        () => saveWorkLogDraft({
          workLogId: active.id,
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
    if (!values.customerId) form.setError("customerId", { message: "Selecciona un cliente." });
    if (!values.machineReference.trim()) form.setError("machineReference", { message: "Indica el modelo o número de serie." });
    if (!values.description.trim()) form.setError("description", { message: "Describe el trabajo realizado." });
    if (!values.customerLocationId && !values.location.trim()) {
      form.setError("customerLocationId", { message: "Selecciona una ubicación o indica una ubicación manual." });
    }
    if (!completionReady) return;
    void form.trigger().then((valid) => {
      if (!valid) return;
      run(
        () => completeWorkLog({
          workLogId: active.id,
          customerId: values.customerId,
          customerLocationId: values.customerLocationId || undefined,
          machineReference: values.machineReference,
          location: values.location || undefined,
          description: values.description,
          attachmentIds: values.attachmentIds,
        }),
        "Registro completado",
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

  return (
    <form
      className="min-w-0 space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (active?.status === "COMPLETION_PENDING") complete();
        else if (active?.status === "IN_PROGRESS") save();
      }}
    >
      <FormSection
        description="La hora se toma siempre del servidor y se muestra en tu zona horaria capturada."
        title="Jornada"
      >
        {active ? (
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Badge variant={active.status === "COMPLETED" || active.status === "CANCELLED" ? "secondary" : "default"}>
              {formatWorkLogStatus(active.status)}
            </Badge>
            <span className="rounded-md bg-muted px-2 py-1 text-xs text-muted-foreground">
              Zona: {active.timezone}
            </span>
          </div>
        ) : (
          <div className="min-w-0 space-y-2">
            <Label htmlFor="work-log-activity">Actividad programada</Label>
            <ActivityCombobox
              activities={workspace.activities}
              disabled={pending}
              id="work-log-activity"
              onValueChange={(value) => form.setValue("activityId", value, { shouldDirty: true, shouldValidate: true })}
              value={values.activityId}
            />
            <FieldError message={form.formState.errors.activityId?.message} />
            {selectedActivity ? (
              <div className="flex flex-wrap gap-1.5 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                <Badge variant="outline">{selectedActivity.country.name}</Badge>
                {selectedActivity.team ? <Badge variant="outline">{selectedActivity.team.name}</Badge> : null}
                {selectedActivity.customer ? <Badge variant="outline">{selectedActivity.customer.name}</Badge> : null}
                {selectedActivity.partNumber ? <Badge variant="outline">{selectedActivity.partNumber}</Badge> : null}
              </div>
            ) : <p className="text-xs text-muted-foreground">El cliente, la referencia y el alcance se cargarán desde la actividad elegida.</p>}
          </div>
        )}
        {!active ? (
          <Button className="w-full sm:w-auto" disabled={pending || !workspace.capabilities.canCreate} onClick={begin} type="button">
            <PlayCircleIcon /> Iniciar jornada
          </Button>
        ) : null}
        {active?.status === "IN_PROGRESS" ? <WorkLogTimer disabled={pending} onReset={() => run(() => resetWorkLogStart({ workLogId: active.id }), "Hora de inicio reiniciada")} serverNow={workspace.serverNow} startedAt={active.startedAt} startResetUsedAt={active.startResetUsedAt} /> : null}
      </FormSection>

      <fieldset className="min-w-0" disabled={pending || !canEditFields}>
        <FormSection density="compact" description="Los datos heredados de la actividad son editables para reflejar el trabajo real." title="Datos y evidencia">
          <div className="grid min-w-0 gap-3 lg:grid-cols-2">
            <div className="min-w-0 space-y-2">
              <Label htmlFor="work-log-customer">Cliente</Label>
              <Select
                onValueChange={(value) => {
                  form.setValue("customerId", value ?? "", { shouldDirty: true });
                  form.setValue("customerLocationId", "", { shouldDirty: true });
                }}
                value={values.customerId}
              >
                <SelectTrigger aria-invalid={Boolean(form.formState.errors.customerId)} className="w-full" id="work-log-customer">
                  <SelectValue placeholder="Selecciona un cliente">{selectedCustomer?.name}</SelectValue>
                </SelectTrigger>
                <SelectContent>{workspace.customers.map((customer) => <SelectItem key={customer.id} value={customer.id}>{customer.name}</SelectItem>)}</SelectContent>
              </Select>
              <FieldError message={form.formState.errors.customerId?.message} />
            </div>
            <div className="min-w-0 space-y-2">
              <Label htmlFor="work-log-location">Ubicación</Label>
              <Select disabled={!selectedCustomer?.locations.length} onValueChange={(value) => form.setValue("customerLocationId", value ?? "", { shouldDirty: true })} value={values.customerLocationId}>
                <SelectTrigger aria-invalid={Boolean(form.formState.errors.customerLocationId)} className="w-full" id="work-log-location">
                  <SelectValue placeholder={selectedCustomer ? "Selecciona una ubicación" : "Selecciona primero un cliente"}>{selectedCustomerLocation?.name}</SelectValue>
                </SelectTrigger>
                <SelectContent>{selectedCustomer?.locations.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent>
              </Select>
              <FieldError message={form.formState.errors.customerLocationId?.message} />
            </div>
            <div className="min-w-0 space-y-2">
              <Label htmlFor="work-log-reference">Modelo o número de serie</Label>
              <Input aria-invalid={Boolean(form.formState.errors.machineReference)} id="work-log-reference" placeholder="Ej. IMADA-12345" {...form.register("machineReference")} />
              <FieldError message={form.formState.errors.machineReference?.message} />
            </div>
            <div className="min-w-0 space-y-2">
              <Label htmlFor="work-log-manual-location">Ubicación manual <span className="font-normal text-muted-foreground">(si no está en catálogo)</span></Label>
              <Input id="work-log-manual-location" placeholder="Ej. Bodega norte" {...form.register("location")} />
              <FieldError message={form.formState.errors.location?.message} />
            </div>
            <div className="min-w-0 space-y-2 lg:col-span-2">
              <Label htmlFor="work-log-description">Descripción</Label>
              <Textarea aria-invalid={Boolean(form.formState.errors.description)} className="min-h-28" id="work-log-description" placeholder="Describe las actividades, revisiones y resultados de la tarea" {...form.register("description")} />
              <FieldError message={form.formState.errors.description?.message} />
            </div>
            <div className="min-w-0 lg:col-span-2">
              <WorkLogAttachments attachments={active?.attachments ?? []} onChange={(ids) => form.setValue("attachmentIds", ids, { shouldDirty: true, shouldValidate: true })} source={active?.source} workLogId={active?.id ?? null} />
              <FieldError message={form.formState.errors.attachmentIds?.message} />
            </div>
          </div>
        </FormSection>
      </fieldset>

      {active ? (
        <FormActions>
          <Button disabled={pending || active.status !== "IN_PROGRESS"} type="submit" variant="outline">
            <Clock3Icon /> Guardar borrador
          </Button>
          {active.status === "IN_PROGRESS" ? <Button disabled={pending} onClick={() => setFinishOpen(true)} type="button"><SquareIcon /> Marcar finalización</Button> : null}
          {active.status === "COMPLETION_PENDING" ? <Button disabled={pending || !completionReady} type="submit"><CheckCircle2Icon /> Completar registro</Button> : null}
          {active.capabilities.canUnlink ? <Button disabled={pending} onClick={() => setUnlinkOpen(true)} type="button" variant="outline"><Link2OffIcon /> Desvincular actividad</Button> : null}
          {active.capabilities.canCancel ? <Button disabled={pending} onClick={() => setCancelOpen(true)} type="button" variant="destructive"><XCircleIcon /> Cancelar jornada</Button> : null}
        </FormActions>
      ) : null}

      <ConfirmActionDialog
        confirmLabel="Marcar finalización"
        description="La hora de finalización se tomará del servidor y ya no podrá modificarse. Después podrás completar los datos del registro."
        destructive
        onConfirm={() => {
          setFinishOpen(false);
          if (active) run(() => finishWorkLog({ workLogId: active.id }), "Finalización marcada");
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
              La jornada conservará evidencia e historial, liberará la jornada activa y se desvinculará de la actividad. Indica el motivo para la auditoría.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="work-log-cancel-reason">Motivo de cancelación</Label>
            <Textarea id="work-log-cancel-reason" onChange={(event) => setCancelReason(event.target.value)} placeholder="Ej. Jornada iniciada por error" value={cancelReason} />
          </div>
          <DialogFooter>
            <Button onClick={() => setCancelOpen(false)} type="button" variant="outline">Volver</Button>
            <Button disabled={pending || cancelReason.trim().length < 2} onClick={cancel} type="button" variant="destructive">Cancelar jornada</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
  );
}
