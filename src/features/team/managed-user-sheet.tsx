"use client";

import { useMemo, useState, useTransition, type FormEvent } from "react";
import { CopyIcon, KeyRoundIcon, LoaderCircleIcon } from "lucide-react";
import { toast } from "sonner";

import {
  createManagedUser,
  updateManagedUser,
  type AuthorizationActionResult,
} from "@/app/actions/authorization";
import {
  ConfirmActionDialog,
  FormActions,
  FormSection,
  ResponsiveSheet,
} from "@/components/product/forms";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { effectiveTimezone, timezoneLabel, timezoneOptions } from "@/lib/dates/timezone";

type ScopeType = "GLOBAL" | "COUNTRY" | "TEAM";

export type ManagedUserFormModel = {
  actorPriority: number;
  isGlobalAdmin?: boolean;
  roles: { id: string; key: string; name: string; priority: number }[];
  countries: {
    id: string;
    name: string;
    teams: { id: string; name: string }[];
  }[];
};

export type EditableManagedUser = {
  id: string;
  name: string;
  email: string;
  timezone?: string;
  assignments?: {
    id: string;
    roleId: string;
    roleKey: string;
    roleName: string;
    rolePriority: number;
    scopeType: ScopeType;
    countryId: string | null;
    teamId: string | null;
  }[];
};

function resultMessage(result: AuthorizationActionResult) {
  if (result.success) return null;
  if (result.errorCode === "CONFLICT")
    return "Ya existe un usuario con ese correo electrónico.";
  if (result.errorCode === "FORBIDDEN")
    return "La política de seguridad bloqueó esta operación.";
  if (result.errorCode === "VALIDATION")
    return "Revisa los campos requeridos y vuelve a intentarlo.";
  return "No fue posible guardar el usuario. Inténtalo nuevamente.";
}

function FieldError({ error, id }: { error?: string; id: string }) {
  return error ? (
    <p aria-live="polite" className="text-xs text-destructive" id={id} role="alert">
      {error}
    </p>
  ) : null;
}

export function ManagedUserSheet({
  member,
  model,
  onOpenChange,
  onSaved,
  open,
}: {
  member?: EditableManagedUser | null;
  model: ManagedUserFormModel;
  onOpenChange: (open: boolean) => void;
  onSaved: (userId: string) => void;
  open: boolean;
}) {
  const assignableRoles = useMemo(
    () =>
      model.roles.filter(
        (role) =>
          role.priority < model.actorPriority ||
          (model.isGlobalAdmin && role.priority === model.actorPriority),
      ),
    [model.actorPriority, model.isGlobalAdmin, model.roles],
  );
  const currentAssignment = member?.assignments?.[0];
  const defaultRoleId = useMemo(
    () =>
      assignableRoles.find((role) => role.key === "TECNICO")?.id ??
      "",
    [assignableRoles],
  );
  const [name, setName] = useState(member?.name ?? "");
  const [email, setEmail] = useState(member?.email ?? "");
  const [accessStatus, setAccessStatus] = useState<"PENDING" | "ACTIVE">(
    "ACTIVE",
  );
  const [roleId, setRoleId] = useState(
    currentAssignment?.roleId ?? defaultRoleId,
  );
  const [scopeType, setScopeType] = useState<ScopeType | "">(
    currentAssignment?.scopeType ?? "",
  );
  const [countryId, setCountryId] = useState(
    currentAssignment?.countryId ?? "",
  );
  const [teamId, setTeamId] = useState(
    currentAssignment?.teamId ?? "",
  );
  const [timezone, setTimezone] = useState(() => effectiveTimezone(member?.timezone));
  const [temporaryPassword, setTemporaryPassword] = useState<string | null>(
    null,
  );
  const [emailStatus, setEmailStatus] = useState<
    "SENT" | "QUEUED" | "FAILED" | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmEdit, setConfirmEdit] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const isEditing = Boolean(member);
  const selectedCountry = model.countries.find(
    (country) => country.id === countryId,
  );

  const [initialValues] = useState(() => JSON.stringify([name, email, timezone, accessStatus, roleId, scopeType, countryId, teamId]));
  const dirty = JSON.stringify([name, email, timezone, accessStatus, roleId, scopeType, countryId, teamId]) !== initialValues;
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  function requestClose() {
    if (pending) return;
    if (dirty && !temporaryPassword) { setConfirmDiscard(true); return; }
    setTemporaryPassword(null);
    onOpenChange(false);
  }

  function scopeInput() {
    if (scopeType === "COUNTRY") return { scopeType, countryId } as const;
    if (scopeType === "TEAM") return { scopeType, teamId } as const;
    if (scopeType === "GLOBAL") return { scopeType } as const;
    return null;
  }

  function handleCreate() {
    const scope = scopeInput();
    if (!scope) return;
    setError(null);
    startTransition(async () => {
      const result = await createManagedUser({
        accessStatus,
        email,
        timezone,
        name,
        roleId,
        ...scope,
      });
      const message = resultMessage(result);
      if (message) {
        setError(message);
        return;
      }
      if (!result.success || !result.entityId) return;
      onSaved(result.entityId);
      setEmailStatus(result.emailStatus ?? null);
      toast.success(
        result.emailStatus === "SENT"
          ? "Usuario creado; el proveedor aceptó el correo"
          : "Usuario creado y registrado en auditoría",
      );
      if (result.temporaryPassword) {
        setTemporaryPassword(result.temporaryPassword);
      } else {
        onOpenChange(false);
      }
    });
  }

  function handleUpdate() {
    if (!member) return;
    setConfirmEdit(false);
    setError(null);
    startTransition(async () => {
      const result = await updateManagedUser({
        assignmentId: currentAssignment?.id,
        email,
        timezone,
        name,
        roleId,
        userId: member.id,
        ...scopeInput(),
      });
      const message = resultMessage(result);
      if (message) {
        setError(message);
        return;
      }
      if (!result.success) return;
      onSaved(member.id);
      toast.success("Perfil actualizado y registrado en auditoría");
      onOpenChange(false);
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    if (
      !(submitter instanceof HTMLElement) ||
      submitter.dataset.formSubmit !== "managed-user-save"
    ) {
      return;
    }
    if (isEditing) setConfirmEdit(true);
    else handleCreate();
  }

  const canSubmit = Boolean(
    name.trim() &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) &&
    (isEditing ||
      (roleId &&
        (scopeType === "GLOBAL" ||
          (scopeType === "COUNTRY" && countryId) ||
          (scopeType === "TEAM" && teamId)))),
  );

  return (
    <>
      <ResponsiveSheet
        description={isEditing ? "Puedes gestionar el estado y la contraseña desde el perfil." : undefined}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) requestClose();
          else onOpenChange(true);
        }}
        open={open}
        title={isEditing ? "Editar usuario" : "Nuevo usuario"}
        mobileMode="fullscreen"
        presentation={isEditing ? undefined : "compact"}
      >
        {temporaryPassword ? (
          <div className="mx-auto flex min-h-0 w-full min-w-0 max-w-2xl flex-1 flex-col gap-4 overflow-y-auto px-4 py-5 md:px-6">
            <Alert className="status-warning">
              <KeyRoundIcon />
              <AlertTitle>Guárdala ahora</AlertTitle>
              <AlertDescription className="mt-2 space-y-3">
                <p>
                  Esta contraseña temporal solo se mostrará durante este paso.
                </p>
                <p>
                  {emailStatus === "SENT"
                    ? "El proveedor aceptó un enlace para que el usuario elija su contraseña. La contraseña temporal no se incluye en el correo."
                    : "No se pudo confirmar el envío. Copia la contraseña y compártela por un canal seguro."}
                </p>
                <code className="block rounded-lg border border-border bg-background px-3 py-2 text-sm font-semibold break-all">
                  {temporaryPassword}
                </code>
                <Button
                  onClick={() => {
                    void navigator.clipboard.writeText(temporaryPassword).then(() => toast.success("Contraseña copiada")).catch(() => toast.error("No pudimos copiar la contraseña. Selecciónala y cópiala manualmente."));
                  }}
                  type="button"
                  variant="outline"
                >
                  <CopyIcon /> Copiar contraseña
                </Button>
              </AlertDescription>
            </Alert>
            <FormActions>
              <Button onClick={() => onOpenChange(false)} type="button">
                Finalizar
              </Button>
            </FormActions>
          </div>
        ) : (
          <form
            className="mx-auto flex min-h-0 w-full min-w-0 max-w-2xl flex-1 flex-col gap-4 overflow-x-hidden overflow-y-auto px-4 py-4 md:px-6"
            onSubmit={submit}
          >
            <FormSection
              className="border-b border-border-subtle pb-4"
              density="compact"
              surface="plain"
              title="Identidad"
            >
              <div className="grid min-w-0 gap-4 md:grid-cols-2">
                <div className="space-y-2 md:col-span-2">
                  <Label htmlFor="managed-user-name">Nombre completo</Label>
                  <Input
                    aria-describedby={
                      fieldErrors.name ? "managed-user-name-error" : undefined
                    }
                    aria-invalid={Boolean(fieldErrors.name)}
                    autoComplete="name"
                    id="managed-user-name"
                    onChange={(event) => {
                      setName(event.target.value);
                      setFieldErrors((current) => ({ ...current, name: "" }));
                    }}
                    placeholder="Ej. Ana Torres"
                    required
                    value={name}
                  />
                  <FieldError error={fieldErrors.name} id="managed-user-name-error" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="managed-user-email">Correo electrónico</Label>
                  <Input
                    aria-describedby={
                      fieldErrors.email ? "managed-user-email-error" : undefined
                    }
                    aria-invalid={Boolean(fieldErrors.email)}
                    autoComplete="email"
                    id="managed-user-email"
                    onChange={(event) => {
                      setEmail(event.target.value);
                      setFieldErrors((current) => ({ ...current, email: "" }));
                    }}
                    placeholder="ana.torres@combilift.com"
                    required
                    type="email"
                    value={email}
                  />
                  <FieldError error={fieldErrors.email} id="managed-user-email-error" />
                </div>
                <div className="min-w-0 space-y-2">
                  <Label htmlFor="managed-user-timezone">Zona horaria</Label>
                  <Select value={timezone} onValueChange={(value) => { if (value) setTimezone(value); }}>
                    <SelectTrigger aria-label="Zona horaria" aria-required="true" id="managed-user-timezone" className="min-h-11 w-full min-w-0">
                      <SelectValue>{timezoneLabel(timezone)}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {!timezoneOptions.some(option => option.value === timezone) && <SelectItem value={timezone}>{timezone}</SelectItem>}
                      {timezoneOptions.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </FormSection>

            <FormSection
              className="border-b border-border-subtle pb-4"
              density="compact"
              surface="plain"
              title={isEditing ? "Acceso" : "Acceso inicial"}
            >
              <div className="grid min-w-0 gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="managed-user-roleId">{isEditing ? "Rol" : "Rol inicial"}</Label>
                  <Select
                    onValueChange={(value) => {
                      setRoleId(value ?? "");
                      setFieldErrors((current) => ({ ...current, roleId: "" }));
                    }}
                    value={roleId}
                  >
                    <SelectTrigger
                      aria-describedby={
                        fieldErrors.roleId
                          ? "managed-user-roleId-error"
                          : undefined
                      }
                      aria-invalid={Boolean(fieldErrors.roleId)}
                      aria-label={isEditing ? "Rol" : "Rol inicial"}
                      className="w-full"
                      id="managed-user-roleId"
                    >
                      <SelectValue placeholder="Selecciona un rol">
                        {assignableRoles.find((role) => role.id === roleId)?.name}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {assignableRoles.map((role) => (
                        <SelectItem key={role.id} value={role.id}>
                          {role.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldError error={fieldErrors.roleId} id="managed-user-roleId-error" />
                </div>
              </div>
              <details className="space-y-3" open={!isEditing || undefined}>
                <summary className="cursor-pointer text-sm">Configuración de acceso</summary>
                <div className="grid min-w-0 gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="managed-user-scope">Alcance del acceso</Label>
                  <Select
                    onValueChange={(value) =>
                      setScopeType((value ?? "") as ScopeType | "")
                    }
                    value={scopeType}
                  >
                    <SelectTrigger
                      id="managed-user-scope"
                      aria-label="Alcance del acceso"
                      className="w-full"
                    >
                      <SelectValue placeholder="Selecciona un alcance">
                        {scopeType === "GLOBAL"
                          ? "Global"
                          : scopeType === "COUNTRY"
                            ? "País"
                            : scopeType === "TEAM" ? "Equipo" : undefined}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="GLOBAL">Global</SelectItem>
                      <SelectItem value="COUNTRY">País</SelectItem>
                      <SelectItem value="TEAM">Equipo</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {scopeType === "COUNTRY" || scopeType === "TEAM" ? (
                  <div className="space-y-2">
                    <Label htmlFor="managed-user-country">País</Label>
                    <Select
                      onValueChange={(value) => {
                        const next = value ?? "";
                        setCountryId(next);
                        setTeamId("");
                      }}
                      value={countryId}
                    >
                      <SelectTrigger
                        id="managed-user-country"
                        aria-label={isEditing ? "País" : "País inicial"}
                        className="w-full"
                      >
                        <SelectValue placeholder="Selecciona un país">
                          {selectedCountry?.name}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {model.countries.map((country) => (
                          <SelectItem key={country.id} value={country.id}>
                            {country.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : null}
                {scopeType === "TEAM" ? (
                  <div className="space-y-2">
                    <Label htmlFor="managed-user-team">Equipo</Label>
                    <Select
                      onValueChange={(value) => setTeamId(value ?? "")}
                      value={teamId}
                    >
                      <SelectTrigger
                        id="managed-user-team"
                        aria-label={isEditing ? "Equipo" : "Equipo inicial"}
                        className="w-full"
                      >
                        <SelectValue placeholder="Selecciona un equipo">
                          {
                            selectedCountry?.teams.find(
                              (team) => team.id === teamId,
                            )?.name
                          }
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {selectedCountry?.teams.map((team) => (
                          <SelectItem key={team.id} value={team.id}>
                            {team.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : null}
                </div>
              </details>
            </FormSection>

            {!isEditing ? (
              <>
                <FormSection
                  density="compact"
                  surface="plain"
                  title="Estado inicial"
                >
                  <Select
                    onValueChange={(value) =>
                      setAccessStatus(
                        (value ?? "ACTIVE") as "PENDING" | "ACTIVE",
                      )
                    }
                    value={accessStatus}
                  >
                    <SelectTrigger
                      aria-label="Estado inicial"
                      className="w-full"
                    >
                      <SelectValue>
                        {accessStatus === "ACTIVE" ? "Activo" : "Pendiente"}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ACTIVE">Activo</SelectItem>
                      <SelectItem value="PENDING">Pendiente</SelectItem>
                    </SelectContent>
                  </Select>
                </FormSection>
              </>
            ) : null}

            {error ? (
              <Alert aria-live="polite" role="alert" variant="destructive">
                <AlertTitle>No se guardaron los cambios</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
            <FormActions>
              <Button
                onClick={requestClose}
                type="button"
                variant="outline"
              >
                Cancelar
              </Button>
              <Button
                className="w-full md:w-auto"
                data-form-submit="managed-user-save"
                disabled={pending || !canSubmit}
                type="submit"
              >
                {pending
                  ? <><LoaderCircleIcon aria-hidden="true" className="animate-spin" /> Guardando…</>
                  : isEditing
                    ? "Guardar cambios"
                    : "Crear usuario"}
              </Button>
            </FormActions>
          </form>
        )}
      </ResponsiveSheet>

      <ConfirmActionDialog open={confirmDiscard} onOpenChange={setConfirmDiscard} title="¿Descartar los cambios?" description="Los cambios de este usuario todavía no se han guardado." confirmLabel="Descartar cambios" onConfirm={() => { setConfirmDiscard(false); onOpenChange(false); }} />
      <ConfirmActionDialog
        confirmLabel="Guardar cambios"
        description={
          member
            ? `Actualizarás la identidad y el acceso operativo de ${member.name}. Los permisos individuales y las acciones sensibles se mantienen protegidos.`
            : ""
        }
        onConfirm={handleUpdate}
        onOpenChange={setConfirmEdit}
        open={confirmEdit}
        title="Confirmar edición"
      />
    </>
  );
}
