"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, type FormEvent } from "react";
import { saveJourneyActivity } from "@/app/actions/journey-activities";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { WorkLogAttachments } from "./work-log-attachments";
import { WorkLogEvidence } from "./work-log-evidence";
import type { JourneyActivity, WorkLogPresentation, WorkLogWorkspaceModel } from "./work-log-types";

function focusTitle(element: HTMLInputElement | null) {
  element?.focus();
}

export function JourneyActivities({ journey, catalog, customers = [], onRefresh }: {
  journey: WorkLogPresentation;
  catalog?: WorkLogWorkspaceModel["journeyActivityCatalog"];
  customers?: WorkLogWorkspaceModel["customers"];
  onRefresh?: () => Promise<void>;
}) {
  const [draft, setDraft] = useState<{ id: string; activity?: JourneyActivity } | null>(null);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean }>();
  const router = useRouter();
  const titleId = useId();
  const activities = journey.recordedActivities ?? [];
  const count = activities.length + Number(Boolean(journey.activity));
  if (!catalog && !activities.length) return null;

  async function refresh() {
    if (onRefresh) await onRefresh();
    else router.refresh();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || inFlight.current) return;
    const data = Object.fromEntries(new FormData(event.currentTarget));
    inFlight.current = true;
    setPending(true);
    setMessage(undefined);
    try {
      const result = await saveJourneyActivity({
        ...data, activityId: draft.id, journeyId: journey.id,
        edit: Boolean(draft.activity), expectedUpdatedAt: draft.activity?.updatedAt,
      });
      if (!result.ok) {
        setMessage({ text: result.reason === "FORBIDDEN" ? "No tienes permiso para guardar esta actividad."
          : result.reason === "CONFLICT" ? "La jornada o la actividad ya cambió. Comprueba su estado."
          : "Revisa los datos y vuelve a intentar.", error: true });
        return;
      }
      setDraft(null);
      setMessage({ text: draft.activity ? "Actividad actualizada." : "Actividad registrada. Ya puedes añadir evidencias." });
      await refresh();
    } catch {
      setMessage({ text: "Se perdió la conexión. Puedes reintentar sin crear otra actividad.", error: true });
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  const fieldClass = "h-11 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-base sm:text-sm";
  return (
    <section aria-labelledby={titleId} className="min-w-0 space-y-3 border-t border-border pt-4 xl:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={titleId} className="font-semibold">Actividades de la jornada <span className="text-muted-foreground">({count})</span></h3>
        {catalog && !draft && <Button type="button" variant="outline" onClick={() => {
          setMessage(undefined);
          setDraft({ id: "c" + crypto.randomUUID().replaceAll("-", "") });
        }}>Registrar actividad</Button>}
      </div>
      {catalog && draft ? (
        <form aria-busy={pending} className="grid min-w-0 gap-3 border-b border-border pb-4 sm:grid-cols-2" aria-label={draft.activity ? "Editar trabajo" : "Nuevo trabajo"} onSubmit={submit}>
          <fieldset className="contents" disabled={pending}>
            <label className="grid gap-1 sm:col-span-2"><span className="text-sm font-medium">Título del trabajo</span><Input autoComplete="off" ref={focusTitle} className="h-11" name="title" defaultValue={draft.activity?.title} required minLength={3} maxLength={160} /></label>
            <label className="grid gap-1"><span className="text-sm font-medium" id={titleId + "-customerId"}>Cliente de la actividad</span><select className={fieldClass} name="customerId" aria-labelledby={titleId + "-customerId"} required defaultValue={draft.activity?.customer?.id ?? ""}><option value="">Elige un cliente</option>{customers.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
            <label className="grid gap-1"><span className="text-sm font-medium">Referencia de la actividad</span><Input className="h-11" name="partNumber" defaultValue={draft.activity?.partNumber ?? ""} required maxLength={120} /></label>
            <label className="grid gap-1"><span className="text-sm font-medium" id={titleId + "-typeId"}>Tipo</span><select className={fieldClass} name="typeId" aria-labelledby={titleId + "-typeId"} required defaultValue={draft.activity?.typeId ?? ""}><option value="">Elige un tipo</option>{catalog.types.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
            <label className="grid gap-1"><span className="text-sm font-medium" id={titleId + "-priorityId"}>Prioridad</span><select className={fieldClass} name="priorityId" aria-labelledby={titleId + "-priorityId"} required defaultValue={draft.activity?.priorityId ?? ""}><option value="">Elige una prioridad</option>{catalog.priorities.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
            <label className="grid gap-1 sm:col-span-2"><span className="text-sm font-medium">Descripción de la actividad</span><Textarea name="description" defaultValue={draft.activity?.description ?? ""} required maxLength={4000} /></label>
            <div className="flex flex-wrap justify-end gap-2 border-t border-border-subtle pt-3 sm:col-span-2 [&>button]:min-h-11">
              <Button type="button" variant="ghost" onClick={() => setDraft(null)}>Cancelar edición</Button>
              <Button type="submit">{pending ? "Guardando…" : "Guardar trabajo"}</Button>
            </div>
          </fieldset>
        </form>
      ) : null}
      {message && <p role={message.error ? "alert" : "status"} className={message.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{message.text}</p>}
      {journey.activity && <Link className="inline-flex text-sm font-medium underline underline-offset-4" href={`/calendar?view=agenda&activityId=${journey.activity.id}`}>{journey.activity.title}</Link>}
      {activities.length ? (
        <ul className="divide-y divide-border">
          {activities.map((activity) => (
            <li key={activity.id} className="py-2">
              <details className="min-w-0">
                <summary className="min-h-11 cursor-pointer break-words py-2 text-sm font-medium"><span>{activity.title}</span><span className="mt-0.5 block text-xs font-normal text-muted-foreground">{[activity.customer?.name, activity.partNumber, activity.status.name].filter(Boolean).join(" · ")}</span></summary>
                <div className="space-y-3 px-1 pb-3">
                  <p className="text-xs text-muted-foreground">{activity.type.name} · {activity.priority.name}</p>
                  <p className="whitespace-pre-wrap break-words text-sm">{activity.description}</p>
                  <div className="flex flex-wrap gap-2">
                    {catalog && <Button type="button" disabled={Boolean(draft)} variant="outline" onClick={() => {
                      setMessage(undefined);
                      setDraft({ id: activity.id, activity });
                    }}>Editar trabajo</Button>}
                    <Link className={buttonVariants({ variant: "ghost" })} href={`/calendar?view=agenda&activityId=${activity.id}`}>Abrir en Calendario</Link>
                  </div>
                  {catalog ? <WorkLogAttachments activityId={activity.id} workLogId={journey.id} attachments={activity.attachments} onChange={() => { void refresh(); }} />
                    : activity.attachments.length ? <WorkLogEvidence workLogId={journey.id} source="CALENDAR" attachments={activity.attachments} /> : null}
                </div>
              </details>
            </li>
          ))}
        </ul>
      ) : count === 0 && !draft ? <p className="text-sm text-muted-foreground">Todavía no has registrado trabajos en esta jornada.</p> : null}
    </section>
  );
}
