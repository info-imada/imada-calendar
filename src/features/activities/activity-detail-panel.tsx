"use client";

import {
  civilDateAt,
  effectiveTimezone,
  formatCivilDate,
  formatUtcOffset,
  timezoneLabel,
  zonedTime,
} from "@/lib/dates/timezone";

import { ActivityEntries } from "./activity-entries";
import { PagedCollection } from "@/components/product/paged-collection";
import {
  EllipsisIcon,
  LoaderCircleIcon,
  MessageCircleOffIcon,
  MessageSquareTextIcon,
  PencilIcon,
  RefreshCcwIcon,
  Repeat2Icon,
  ShieldCheckIcon,
  Trash2Icon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent } from "react";
import { toast } from "sonner";
import {
  formatWorkLogIndicator,
  normalizeActivityTitle,
  normalizeCustomerDisplayName,
} from "@/lib/presentation/formatters";

import {
  addActivityComment,
  cancelActivity,
  changeActivityStatus,
  resynchronizeActivityWithWorkLog,
} from "@/app/actions/activities";
import { startWorkLog } from "@/app/actions/work-logs";
import { DetailField, DetailSection } from "@/components/product/details";
import { MetadataRow } from "@/components/product/detail-header";
import {
  ConfirmActionDialog,
  ResponsiveSheet,
} from "@/components/product/forms";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import type {
  ActivityPresentation,
  ActivityWorkspaceModel,
} from "@/features/activities/activity-types";
import {
  formatActivityDate,
  formatActivityDateTime,
} from "@/lib/dates/format-activity-date";
import { cn } from "@/lib/utils";
import { activityMessages } from "@/messages/common";

import { useQuickWorkLog } from "@/features/work-logs/quick-work-log-action";

type ActivityDetailPanelProps = {
  activity: ActivityPresentation | null;
  model: ActivityWorkspaceModel;
  onEdit: (activity: ActivityPresentation) => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
};

function statusClass(code: string) {
  if (code === "COMPLETED") return "status-success";
  if (code === "IN_PROGRESS") return "status-warning";
  if (code === "BLOCKED" || code === "CANCELLED") return "status-danger";
  return "status-info";
}

const auditLabels: Record<string, string> = {
  SYNC_ACTIVITY_STATUS_FROM_WORK_LOG:
    "Estado actualizado desde el registro de tarea",
  CREATE_ACTIVITY: "Tarea creada",
  UPDATE_ACTIVITY: "Tarea actualizada",
  REASSIGN_ACTIVITY: "Técnico reasignado",
  CHANGE_ACTIVITY_STATUS: "Estado actualizado",
  CANCEL_ACTIVITY: "Tarea cancelada",
  COMMENT_ACTIVITY: "Comentario agregado",
};

const recurrenceLabels: Record<string, { label: string; unit: string }> = {
  DAILY: { label: "Diaria", unit: "día" },
  MONTHLY: { label: "Mensual", unit: "mes" },
  WEEKLY: { label: "Semanal", unit: "semana" },
};

export function ActivityDetailPanel({
  activity,
  model,
  onEdit,
  onOpenChange,
  open,
}: ActivityDetailPanelProps) {
  const openQuickWorkLog = useQuickWorkLog();
  const queuedRegistration = useRef<string | null>(null);
  const router = useRouter();
  const [statusId, setStatusId] = useState(activity?.status.id ?? "");
  const [cancelOpen, setCancelOpen] = useState(false);
  const [resynchronizeOpen, setResynchronizeOpen] = useState(false);
  const [commentBody, setCommentBody] = useState("");
  const [commentRevision, setCommentRevision] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  if (!activity) return null;
  const activityId = activity.id;
  const isCancelled = activity.status.code === "CANCELLED";
  const canUpdate = activity.capabilities.canUpdate && !isCancelled;
  const canComment = activity.capabilities.canComment;
  const canChangeStatus =
    canUpdate &&
    model.statuses.some(
      (status) =>
        status.code !== "CANCELLED" && status.id !== activity.status.id,
    );

  function markStart() {
    setError(null);
    startTransition(async () => {
      const result = await startWorkLog({ activityId }).catch(
        () => ({ success: false, errorCode: "UNAVAILABLE" }) as const,
      );
      if (!result.success) {
        setError(
          result.errorCode === "CONFLICT"
            ? "La tarea cambió o ya tienes un registro abierto. Revisa Registro de tarea."
            : "No se pudo marcar la hora de inicio para esta tarea.",
        );
        router.refresh();
        return;
      }
      toast.success("Hora de inicio marcada");
      if (openQuickWorkLog) {
        queuedRegistration.current = activityId;
        onOpenChange(false);
      } else {
        router.push(`/work-logs?activity=${activityId}`);
      }
    });
  }

  function updateStatus() {
    setError(null);
    startTransition(async () => {
      const result = await changeActivityStatus({
        activityId,
        statusId,
      });
      if (!result.success) {
        setError(activityMessages.feedback.unexpected);
        return;
      }
      toast.success(activityMessages.feedback.statusChanged);
      router.refresh();
    });
  }

  function confirmCancellation() {
    setError(null);
    startTransition(async () => {
      const result = await cancelActivity({ activityId });
      if (!result.success) {
        setError(activityMessages.feedback.unexpected);
        return;
      }
      toast.success(activityMessages.feedback.cancelled);
      setCancelOpen(false);
      onOpenChange(false);
      router.refresh();
    });
  }

  function confirmResynchronization() {
    setError(null);
    startTransition(async () => {
      const result = await resynchronizeActivityWithWorkLog({ activityId });
      if (!result.success) {
        setError(activityMessages.feedback.unexpected);
        return;
      }
      toast.success(
        "La tarea volvió a sincronizarse con el Registro de tarea.",
      );
      setResynchronizeOpen(false);
      router.refresh();
    });
  }

  function submitComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = commentBody.trim();
    if (body.length < 2) {
      setError("Escribe un comentario de al menos 2 caracteres.");
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await addActivityComment({
        activityId,
        body,
      });
      if (!result.success) {
        setError(activityMessages.feedback.unexpected);
        return;
      }
      setCommentBody("");
      setCommentRevision((revision) => revision + 1);
      toast.success(activityMessages.feedback.commented);
      if (!activity?.serverPagedEntries) router.refresh();
    });
  }

  const noComments = (
    <Alert>
      <MessageCircleOffIcon aria-hidden />
      <AlertTitle>{activityMessages.detail.noComments}</AlertTitle>
    </Alert>
  );
  const noAudit = (
    <Alert>
      <ShieldCheckIcon aria-hidden />
      <AlertTitle>{activityMessages.detail.noAudit}</AlertTitle>
    </Alert>
  );

  const renderComments = (visible: ActivityPresentation["comments"]) => (
    <div className="space-y-3">
      {visible.map((comment) => (
        <article
          className="border-b border-border-subtle py-3 last:border-b-0"
          key={comment.id}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-medium">
              {comment.author.name || comment.author.email}
            </p>
            <time
              className="whitespace-nowrap text-xs text-muted-foreground"
              dateTime={comment.createdAt}
            >
              {formatActivityDateTime(comment.createdAt)}
            </time>
          </div>
          <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">
            {comment.body}
          </p>
        </article>
      ))}
    </div>
  );

  const renderAudit = (visible: ActivityPresentation["audit"]) => (
    <ol className="space-y-3">
      {visible.map((entry) => (
        <li
          className="flex gap-3 border-b border-border-subtle py-3 last:border-b-0"
          key={entry.id}
        >
          <div className="grid size-8 shrink-0 place-items-center rounded-full bg-primary/12 text-primary">
            <ShieldCheckIcon aria-hidden className="size-4" />
          </div>
          <div>
            <p className="font-medium">
              {auditLabels[entry.action] ?? "Cambio registrado"}
            </p>
            <time
              className="whitespace-nowrap text-xs text-muted-foreground"
              dateTime={entry.createdAt}
            >
              {formatActivityDateTime(entry.createdAt)}
            </time>
          </div>
        </li>
      ))}
    </ol>
  );

  return (
    <>
      <ResponsiveSheet
        ariaLabel={activityMessages.detail.title}
        description={activity.type.name}
        heading={normalizeActivityTitle(activity.title) ?? "Tarea"}
        onOpenChange={onOpenChange}
        onOpenChangeComplete={(visible) => {
          if (visible || !queuedRegistration.current) return;
          const activityId = queuedRegistration.current;
          queuedRegistration.current = null;
          openQuickWorkLog?.(activityId, () => onOpenChange(true));
        }}
        open={open}
        title={activityMessages.detail.title}
      >
        <ScrollArea className="min-h-0 flex-1">
          <div className="min-w-0 space-y-3 p-4">
            {error ? (
              <Alert className="mb-4" variant="destructive">
                <AlertTitle>Acción no completada</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
            <section
              aria-label="Datos principales de la tarea"
              className="min-w-0 space-y-3 border-b border-border pb-4"
            >
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Badge
                  className={statusClass(activity.status.code)}
                  variant="outline"
                >
                  {activity.status.name}
                </Badge>
                <span className="text-muted-foreground">
                  Prioridad {activity.priority.name.toLocaleLowerCase()}
                </span>
                {activity.workLog?.sync.isOutOfSync ? (
                  <Badge className="status-danger" variant="outline">
                    Registro desincronizado
                  </Badge>
                ) : activity.workLog ? (
                  <span className="text-muted-foreground">
                    {
                      formatWorkLogIndicator(
                        activity.workLog.status,
                        activity.workLog.sync.isOutOfSync,
                      ).label
                    }
                  </span>
                ) : null}
                {activity.series ? (
                  <Badge className="status-subtle" variant="outline">
                    <Repeat2Icon aria-hidden="true" /> Recurrente
                  </Badge>
                ) : null}
              </div>
              <MetadataRow
                className="text-sm min-[520px]:grid-cols-2"
                items={[
                  {
                    label: "Horario",
                    value: scheduledActivitySummary(activity),
                  },
                  {
                    label: "Técnico",
                    value:
                      activity.assignedTo?.name ||
                      activity.assignedTo?.email ||
                      "Sin técnico asignado",
                  },
                  {
                    label: "Cliente",
                    value:
                      normalizeCustomerDisplayName(activity.customer?.name) ??
                      "Sin cliente",
                  },
                  ...(activity.customerLocation
                    ? [
                        {
                          label: "Ubicación",
                          value: activity.customerLocation.name,
                        },
                      ]
                    : []),
                ]}
              />
              <div
                aria-label="Acciones de la tarea"
                className="flex flex-wrap items-center gap-2 pt-1"
              >
                {activity.workLog && activity.capabilities.canOpenWorkLog ? (
                  <div className="flex flex-col gap-2 md:flex-row md:flex-wrap md:items-center">
                    <Link
                      className={cn(
                        buttonVariants(),
                        "min-h-11 w-full md:w-auto",
                      )}
                      href={
                        activity.capabilities.canContinueWorkLog
                          ? `/work-logs?activity=${activity.id}`
                          : `/work-logs?record=${encodeURIComponent(`${activity.workLog.source === "CONTROL_HORARIO" ? "control_horario" : "calendar"}:${activity.workLog.id}`)}`
                      }
                    >
                      {activity.capabilities.canContinueWorkLog
                        ? "Continuar registro"
                        : "Ver registro de tarea"}
                    </Link>
                    {activity.workLog.sync.gateActive &&
                    activity.capabilities.canResynchronizeWorkLog ? (
                      <Button
                        disabled={pending}
                        onClick={() => setResynchronizeOpen(true)}
                        variant="outline"
                      >
                        <RefreshCcwIcon /> Resincronizar
                      </Button>
                    ) : null}
                  </div>
                ) : activity.capabilities.canCreateWorkLog ? (
                  <Button
                    className="min-h-11 w-full md:w-auto"
                    disabled={pending}
                    onClick={markStart}
                    type="button"
                  >
                    Marcar hora de inicio
                  </Button>
                ) : null}
                {canUpdate ? (
                  <Button
                    className="min-h-11"
                    onClick={() => {
                      onOpenChange(false);
                      onEdit(activity);
                    }}
                    type="button"
                    variant={
                      activity.capabilities.canOpenWorkLog ||
                      activity.capabilities.canCreateWorkLog
                        ? "ghost"
                        : "default"
                    }
                  >
                    <PencilIcon /> {activityMessages.actions.edit}
                  </Button>
                ) : null}
              </div>
            </section>
            <Tabs defaultValue="summary">
              <TabsList aria-label="Secciones del detalle" className="w-full">
                <TabsTrigger className="min-h-11 xl:min-h-8" value="summary">
                  {activityMessages.detail.summary}
                </TabsTrigger>
                <TabsTrigger className="min-h-11 xl:min-h-8" value="comments">
                  {activityMessages.detail.comments}
                </TabsTrigger>
                {activity.capabilities.canReadAudit ? (
                  <TabsTrigger className="min-h-11 xl:min-h-8" value="audit">
                    Historial
                  </TabsTrigger>
                ) : null}
              </TabsList>
              <TabsContent className="mt-4 space-y-3" value="summary">
                <DetailSection title="Equipo intervenido">
                  <div className="grid gap-4 min-[520px]:grid-cols-2">
                    {activity.machineReference ? (
                      <DetailField
                        label="Modelo o número de serie"
                        value={activity.machineReference}
                      />
                    ) : null}
                    {activity.partNumber ? (
                      <DetailField
                        label="Número de parte"
                        value={activity.partNumber}
                      />
                    ) : null}
                  </div>
                  {activity.partUrl ? (
                    <a
                      className="mt-3 block break-all text-sm text-primary underline underline-offset-4"
                      href={activity.partUrl}
                      rel="noreferrer"
                      target="_blank"
                    >
                      Abrir enlace del parte
                    </a>
                  ) : null}
                </DetailSection>

                <DetailSection title="Descripción">
                  <p className="whitespace-pre-wrap text-sm leading-6 text-muted-foreground">
                    {activity.description?.trim() || "Sin descripción"}
                  </p>
                </DetailSection>

                {activity.series?.recurrenceRule ? (
                  <DetailSection
                    icon={Repeat2Icon}
                    title={activityMessages.detail.recurrence}
                  >
                    <p className="text-sm leading-6 text-muted-foreground">
                      {(() => {
                        const rule = activity.series.recurrenceRule;
                        const recurrence = recurrenceLabels[rule.frequency] ?? {
                          label: rule.frequency,
                          unit: "periodo",
                        };
                        const plural = rule.interval === 1 ? "" : "s";
                        const end = rule.endsAt
                          ? formatCivilDate(
                              civilDateAt(rule.endsAt, rule.timezone),
                            )
                          : "sin fecha de fin";

                        return `${recurrence.label} · cada ${rule.interval} ${recurrence.unit}${plural} · hasta ${end}`;
                      })()}
                    </p>
                  </DetailSection>
                ) : null}

                <DetailSection
                  icon={ShieldCheckIcon}
                  title={isCancelled ? "Tarea cerrada" : "Seguimiento"}
                  tone={isCancelled ? "danger" : "default"}
                >
                  {isCancelled ? (
                    <div className="space-y-1">
                      <p className="text-sm leading-6 text-muted-foreground">
                        Esta tarea fue cancelada y ya no admite cambios
                        operativos. Los comentarios y la auditoría permanecen
                        disponibles.
                      </p>
                    </div>
                  ) : canUpdate ? (
                    <>
                      {canChangeStatus && (
                        <div className="space-y-2">
                          <Label htmlFor="detail-status">
                            {activityMessages.detail.changeStatus}
                          </Label>
                          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                            <Select
                              onValueChange={(value) =>
                                setStatusId(value ?? "")
                              }
                              value={statusId}
                            >
                              <SelectTrigger
                                aria-label={
                                  activityMessages.detail.changeStatus
                                }
                                className="w-full"
                                id="detail-status"
                              >
                                <SelectValue
                                  placeholder={
                                    activityMessages.detail.changeStatus
                                  }
                                >
                                  {
                                    model.statuses.find(
                                      (status) => status.id === statusId,
                                    )?.name
                                  }
                                </SelectValue>
                              </SelectTrigger>
                              <SelectContent>
                                {model.statuses
                                  .filter(
                                    (status) => status.code !== "CANCELLED",
                                  )
                                  .map((status) => (
                                    <SelectItem
                                      key={status.id}
                                      value={status.id}
                                    >
                                      {status.name}
                                    </SelectItem>
                                  ))}
                              </SelectContent>
                            </Select>
                            <Button
                              disabled={
                                pending || statusId === activity.status.id
                              }
                              onClick={updateStatus}
                              type="button"
                              variant="outline"
                            >
                              {pending ? (
                                <LoaderCircleIcon className="animate-spin" />
                              ) : null}
                              {activityMessages.actions.applyStatus}
                            </Button>
                          </div>
                        </div>
                      )}
                      <div className="flex justify-end">
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            render={
                              <Button
                                className="min-h-11"
                                disabled={pending}
                                variant="ghost"
                              />
                            }
                          >
                            <EllipsisIcon /> Más acciones
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem
                              className="text-destructive"
                              onClick={() => setCancelOpen(true)}
                            >
                              <Trash2Icon /> {activityMessages.actions.cancel}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </>
                  ) : (
                    <p className="text-sm leading-6 text-muted-foreground">
                      Tienes acceso de solo lectura a esta tarea.
                    </p>
                  )}
                  <p className="border-t border-border pt-3 text-xs text-muted-foreground">
                    {activityMessages.detail.createdBy}:{" "}
                    {activity.createdBy.name || activity.createdBy.email} ·{" "}
                    {formatActivityDateTime(activity.createdAt)}
                  </p>
                </DetailSection>
              </TabsContent>
              <TabsContent className="mt-4 space-y-3" value="comments">
                {canComment ? (
                  <form onSubmit={submitComment}>
                    <DetailSection
                      icon={MessageSquareTextIcon}
                      title="Nueva nota interna"
                    >
                      <Label htmlFor="activity-comment">Comentario</Label>
                      <Textarea
                        aria-describedby="activity-comment-help"
                        className="control-surface"
                        id="activity-comment"
                        minLength={2}
                        name="body"
                        onChange={(event) => setCommentBody(event.target.value)}
                        placeholder="Escribe una actualización para el equipo..."
                        required
                        value={commentBody}
                      />
                      <p
                        className="text-xs text-muted-foreground"
                        id="activity-comment-help"
                      >
                        {commentBody.trim().length}/2 caracteres mínimos
                      </p>
                      <Button
                        className="w-fit"
                        disabled={pending || commentBody.trim().length < 2}
                        type="submit"
                      >
                        <MessageSquareTextIcon />
                        {activityMessages.actions.addComment}
                      </Button>
                    </DetailSection>
                  </form>
                ) : null}
                {activity.serverPagedEntries ? (
                  <ActivityEntries
                    activityId={activity.id}
                    kind="comments"
                    label="Páginas de comentarios"
                    empty={noComments}
                    key={commentRevision}
                  >
                    {renderComments}
                  </ActivityEntries>
                ) : activity.comments.length ? (
                  <PagedCollection
                    items={activity.comments}
                    label="Páginas de comentarios"
                  >
                    {renderComments}
                  </PagedCollection>
                ) : (
                  noComments
                )}
              </TabsContent>
              {activity.capabilities.canReadAudit ? (
                <TabsContent className="mt-4" value="audit">
                  {activity.serverPagedEntries ? (
                    <ActivityEntries
                      activityId={activity.id}
                      kind="audit"
                      label="Páginas de auditoría"
                      empty={noAudit}
                      key={`${activity.updatedAt}:${commentRevision}`}
                    >
                      {renderAudit}
                    </ActivityEntries>
                  ) : activity.audit.length ? (
                    <PagedCollection
                      items={activity.audit}
                      label="Páginas de auditoría"
                    >
                      {renderAudit}
                    </PagedCollection>
                  ) : (
                    noAudit
                  )}
                </TabsContent>
              ) : null}
            </Tabs>
          </div>
        </ScrollArea>
      </ResponsiveSheet>
      <ConfirmActionDialog
        confirmLabel="Resincronizar"
        description="Se quitará el override manual persistente y la tarea adoptará el estado actual de su Registro de tarea."
        onConfirm={confirmResynchronization}
        onOpenChange={setResynchronizeOpen}
        open={resynchronizeOpen}
        title="¿Resincronizar tarea?"
      />
      <Dialog onOpenChange={setCancelOpen} open={cancelOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>¿Cancelar esta tarea?</DialogTitle>
            <DialogDescription>
              La tarea dejará de bloquear la agenda del técnico y el cambio
              quedará en auditoría.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>
              Volver
            </DialogClose>
            <Button
              disabled={pending}
              onClick={confirmCancellation}
              type="button"
              variant="destructive"
            >
              Confirmar cancelación
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function scheduledActivitySummary(activity: ActivityPresentation) {
  if (activity.allDay) {
    const start = scheduledActivityDay(activity.startsAt, activity);
    const end = scheduledActivityDay(activity.endsAt, activity, true);
    return `${start === end ? start : `${start} – ${end}`} · Todo el día`;
  }
  const zone = effectiveTimezone(
    activity.schedulingTimezone ?? activity.series?.recurrenceRule?.timezone,
  );
  const startDate = civilDateAt(activity.startsAt, zone);
  const endDate = civilDateAt(activity.endsAt, zone);
  const startOffset = formatUtcOffset(activity.startsAt, zone);
  const endOffset = formatUtcOffset(activity.endsAt, zone);
  const offsetsDiffer = startOffset !== endOffset;
  const startTime = zonedTime(activity.startsAt, zone);
  const endTime = zonedTime(activity.endsAt, zone);
  const start = `${formatCivilDate(startDate)} · ${startTime}${offsetsDiffer ? ` (${startOffset})` : ""}`;
  const end = `${startDate === endDate ? "" : `${formatCivilDate(endDate)} · `}${endTime}${offsetsDiffer ? ` (${endOffset})` : ""}`;
  return `${start}–${end} · ${timezoneLabel(zone)}${offsetsDiffer ? "" : `, ${startOffset}`}`;
}

function scheduledActivityDay(
  value: string,
  activity: ActivityPresentation,
  end = false,
) {
  if (!activity.schedulingTimezone) return formatActivityDate(value);
  return formatCivilDate(
    civilDateAt(
      new Date(value).getTime() - Number(end),
      activity.schedulingTimezone,
    ),
  );
}
