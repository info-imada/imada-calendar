"use client";

import { useClientReady } from "@/hooks/use-client-ready";

import { collectionHref, useCollectionSearch } from "@/hooks/use-collection-search";
import { CollectionPagination } from "@/components/product/collection-pagination";
import { useMemo, useState, useTransition } from "react";
import {
  CopyIcon,
  ChevronRightIcon,
  ArrowDownUpIcon,
  KeyRoundIcon,
  LockKeyholeIcon,
  PencilIcon,
  PlusIcon,
  ShieldCheckIcon,
  UserCheckIcon,
  UserCogIcon,
  UserXIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import {
  assignUserRole,
  deleteUserPermissionOverride,
  resetTemporaryPassword,
  revokeUserRole,
  setManagedUserStatus,
  setUserPermissionOverride,
  setUserRegistrationContext,
  type AuthorizationActionResult,
  type TemporaryPasswordResetActionResult,
} from "@/app/actions/authorization";
import {
  ConfirmActionDialog,
  FormSection,
  ResponsiveSheet,
} from "@/components/product/forms";
import {
  OperationalToolbar,
  PageContainer,
} from "@/components/product/page";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SearchInput } from "@/components/product/search-input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { ManagedUserSheet } from "@/features/team/managed-user-sheet";
import { MemberDetailNavigation } from "@/features/team/member-detail-navigation";

type AccessStatus = "PENDING" | "ACTIVE" | "SUSPENDED";
type ScopeType = "GLOBAL" | "COUNTRY" | "TEAM";

export type TeamMember = {
  id: string;
  name: string;
  email: string;
  timezone?: string;
  defaultWorkScope?: string | null;
  registrationOptions?: { key: string; label: string }[];
  registrationNeedsSetup?: boolean;
  accessStatus?: AccessStatus;
  hasLocalCredential?: boolean;
  activities: number;
  nextAbsence: string | null;
  scope?: string;
  assignments?: {
    id: string;
    roleId: string;
    roleKey: string;
    roleName: string;
    rolePriority: number;
    scopeType: ScopeType;
    countryId: string | null;
    teamId: string | null;
    scopeLabel: string;
  }[];
  permissionScopes?: {
    key: string;
    label: string;
    permissions: {
      key: string;
      label: string;
      category: string;
      source: "role" | "override";
    }[];
  }[];
  overrides?: {
    id: string;
    permissionId: string;
    permissionKey: string;
    permissionLabel: string;
    category: string;
    effect: "GRANT" | "DENY";
    scopeLabel: string;
  }[];
};

export type TeamDirectory = {
  roleId?: string;
  query: string;
  status: "ALL" | AccessStatus;
  order: "original" | "asc" | "desc";
  page: number;
  pageSize: number;
  total: number;
  overallTotal?: number;
};

export type TeamWorkspaceModel = {
  directory?: TeamDirectory;
  currentUserId: string;
  canManageUsers: boolean;
  isGlobalAdmin: boolean;
  actorPriority: number;
  members: TeamMember[];
  roles: { id: string; key: string; name: string; priority: number }[];
  permissions: { id: string; key: string; label: string; category: string }[];
  countries: {
    id: string;
    name: string;
    teams: { id: string; name: string }[];
  }[];
};

type PendingConfirmation = {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  run: () => Promise<AuthorizationActionResult | TemporaryPasswordResetActionResult>;
};

const statusLabels: Record<AccessStatus, string> = {
  PENDING: "Pendiente",
  ACTIVE: "Activo",
  SUSPENDED: "Suspendido",
};

const statusClasses: Record<AccessStatus, string> = {
  PENDING: "status-warning",
  ACTIVE: "status-success",
  SUSPENDED: "status-danger",
};

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

// Presentation only: stored scope labels and assignment payloads stay intact.
function displayScope(label: string) {
  return /^(global\s*·\s*)+global$/i.test(label.trim()) ? "Global" : label;
}

function RegistrationPreference({ member }: { member: TeamMember }) {
  const router = useRouter();
  const [scope, setScope] = useState(
    member.registrationOptions?.some(option => option.key === member.defaultWorkScope)
      ? member.defaultWorkScope ?? "AUTO" : "AUTO",
  );
  const [pending, startTransition] = useTransition();
  if (!member.registrationOptions?.length) return null;
  return <details className="px-2 py-3 text-sm">
    <summary className="cursor-pointer font-medium">
      Configuración del registro
      {member.registrationNeedsSetup && <span className="ml-2 text-xs text-muted-foreground">· Pendiente</span>}
    </summary>
    <div className="mt-3 max-w-sm space-y-2">
      <Label htmlFor="user-registration-context">Lugar de trabajo habitual</Label>
      <Select value={scope} onValueChange={value => setScope(value ?? "AUTO")}>
        <SelectTrigger id="user-registration-context"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="AUTO">Asignación única, si existe</SelectItem>
          {member.registrationOptions.map(option => <SelectItem key={option.key} value={option.key}>{option.label}</SelectItem>)}
        </SelectContent>
      </Select>
      <p className="text-xs text-muted-foreground">{member.registrationNeedsSetup
        ? "Elige un lugar autorizado para habilitar el inicio de registros sin una tarea agendada."
        : "El inicio de registro utiliza este lugar cuando se requiere una preferencia."}</p>
      <Button size="sm" disabled={pending || scope === (member.defaultWorkScope ?? "AUTO")} onClick={() => startTransition(async () => {
        const result = await setUserRegistrationContext({ userId: member.id, scope: scope === "AUTO" ? null : scope });
        if (result.success) { toast.success("Configuración guardada"); router.refresh(); }
        else toast.error("No se pudo guardar la configuración");
      })}>{pending ? "Guardando…" : "Guardar configuración"}</Button>
    </div>
  </details>;
}

function MemberDetail({
  member,
  model,
  onConfirm,
  onEdit,
}: {
  member: TeamMember;
  model: TeamWorkspaceModel;
  onConfirm: (confirmation: PendingConfirmation) => void;
  onEdit: (member: TeamMember) => void;
}) {
  const currentAssignment = member.assignments?.[0];
  const [scopeType, setScopeType] = useState<ScopeType>(
    currentAssignment?.scopeType ?? "GLOBAL",
  );
  const [countryId, setCountryId] = useState(
    currentAssignment?.countryId ?? "",
  );
  const [teamId, setTeamId] = useState(
    currentAssignment?.teamId ?? "",
  );
  const [roleId, setRoleId] = useState(
    currentAssignment?.roleId ??
    model.roles.find((role) => role.priority < model.actorPriority)?.id ??
    "",
  );
  const [permissionId, setPermissionId] = useState(
    model.permissions[0]?.id ?? "",
  );
  const [effect, setEffect] = useState<"GRANT" | "DENY">("DENY");
  const [temporaryPassword, setTemporaryPassword] = useState<string | null>(
    null,
  );
  const [section, setSection] = useState("summary");
  const isSelf = member.id === model.currentUserId;
  const canMutate = model.canManageUsers && !isSelf;
  const selectedCountry = model.countries.find(
    (country) => country.id === countryId,
  );
  const assignableRoles = model.roles.filter(
    (role) =>
      role.priority < model.actorPriority ||
      (model.isGlobalAdmin && role.priority === model.actorPriority),
  );

  function assignmentInput() {
    if (scopeType === "COUNTRY") return { scopeType, countryId } as const;
    if (scopeType === "TEAM") return { scopeType, teamId } as const;
    return { scopeType } as const;
  }

  return (
    <div className="mx-auto min-h-0 w-full min-w-0 max-w-2xl flex-1 overflow-x-hidden overflow-y-auto px-4 py-4 md:px-6">
      {model.isGlobalAdmin && !isSelf ? (
        <div className="mb-3 flex justify-end">
          <Button
            onClick={() => onEdit(member)}
            size="sm"
            type="button"
            variant="outline"
          >
            <PencilIcon /> Editar usuario
          </Button>
        </div>
      ) : null}
      <Tabs
        onValueChange={(value) => setSection(String(value))}
        value={section}
      >
        <MemberDetailNavigation
          onValueChange={setSection}
          showAdvanced={model.isGlobalAdmin && !isSelf}
          value={section}
        />

        <TabsContent className="min-w-0 space-y-2 divide-y divide-border-subtle pt-3" value="summary">
          <FormSection
            density="compact"
            surface="plain"
            description="Identidad y situación operativa actual."
            title="Perfil"
          >
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <p className="text-xs text-muted-foreground">Correo</p>
                <p className="mt-1 break-all text-sm font-medium">
                  {member.email}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">
                  Inicio de sesión
                </p>
                <p className="mt-1 text-sm font-medium">
                  {member.hasLocalCredential
                    ? "Cuenta local"
                    : "Sin credencial local"}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Carga próxima</p>
                <p className="mt-1 text-sm font-medium">
                  {member.activities} {member.activities === 1 ? "tarea" : "tareas"}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Disponibilidad</p>
                <p className="mt-1 text-sm font-medium">
                  {member.nextAbsence
                    ? `Ausencia: ${member.nextAbsence}`
                    : "Disponible"}
                </p>
              </div>
            </div>
          </FormSection>
          <FormSection
            density="compact"
            surface="plain"
            title="Acceso"
          >
            {member.assignments?.length ? (
              <details className="space-y-2">
                <summary className="cursor-pointer text-sm font-medium">Ver asignaciones de acceso</summary>
                {member.assignments.map((assignment) => (
                  <div
                    className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-border-subtle py-3 last:border-0"
                    key={assignment.id}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium">
                        {assignment.roleName}
                      </p>
                      <p className="wrap-break-word text-xs text-muted-foreground">
                        {displayScope(assignment.scopeLabel)}
                      </p>
                    </div>
                    {canMutate ? (
                      <Button
                        aria-label={`Revocar ${assignment.roleName}`}
                        onClick={() =>
                          onConfirm({
                            title: "Revocar asignación",
                            description: `Se retirará el rol ${assignment.roleName} en ${assignment.scopeLabel}.`,
                            confirmLabel: "Revocar rol",
                            destructive: true,
                            run: () =>
                              revokeUserRole({ assignmentId: assignment.id }),
                          })
                        }
                        size="sm"
                        variant="ghost"
                      >
                        Revocar
                      </Button>
                    ) : null}
                  </div>
                ))}
              </details>
            ) : (
              <p className="text-sm text-muted-foreground">
                Este usuario no tiene roles asignados.
              </p>
            )}
          </FormSection>
        {model.isGlobalAdmin && <RegistrationPreference key={`${member.id}:${member.defaultWorkScope ?? ""}`} member={member} />}
        </TabsContent>

        <TabsContent className="min-w-0 space-y-2 divide-y divide-border-subtle pt-3" value="permissions">
          {member.permissionScopes?.length ? (
            member.permissionScopes.map((scope) => {
              const categories = scope.permissions.reduce(
                (groups, permission) => {
                  const group = groups.get(permission.category) ?? [];
                  group.push(permission);
                  groups.set(permission.category, group);
                  return groups;
                },
                new Map<string, (typeof scope.permissions)[number][]>(),
              );
              return (
                <FormSection
                  density="compact"
                  surface="plain"
                  key={scope.key}
                  title={displayScope(scope.label)}
                  description="Permisos efectivos concedidos en este alcance."
                >
                  {[...categories.entries()].map(([category, permissions]) => (
                    <div key={category}>
                      <p className="label-overline mb-2">{category}</p>
                      <div className="divide-y divide-border-subtle">
                        {permissions.map((permission) => (
                          <div
                            className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 text-sm"
                            key={permission.key}
                          >
                            <span className="min-w-0 wrap-break-word">{permission.label}</span>
                            {permission.source === "override" && <Badge variant="outline">Excepción</Badge>}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </FormSection>
              );
            })
          ) : (
            <Alert>
              <LockKeyholeIcon />
              <AlertTitle>Sin permisos efectivos</AlertTitle>
              <AlertDescription>
                Asigna un rol para habilitar capacidades operativas.
              </AlertDescription>
            </Alert>
          )}
          <FormSection
            density="compact"
            surface="plain"
            description="Excepciones explícitas aplicadas sobre los permisos heredados."
            title="Overrides"
          >
            {member.overrides?.length ? (
              <div className="space-y-2">
                {member.overrides.map((override) => (
                  <div
                    className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-border-subtle py-3 last:border-0"
                    key={override.id}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          className={
                            override.effect === "DENY"
                              ? "status-danger"
                              : "status-success"
                          }
                          variant="outline"
                        >
                          {override.effect === "DENY" ? "No permitido" : "Permitido"}
                        </Badge>
                        <p className="text-sm font-medium">
                          {override.permissionLabel}
                        </p>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {displayScope(override.scopeLabel)}
                      </p>
                    </div>
                    {model.isGlobalAdmin && !isSelf ? (
                      <Button
                        aria-label={`Eliminar override ${override.permissionLabel}`}
                        onClick={() =>
                          onConfirm({
                            title: "Eliminar excepción",
                            description: `Se restaurará el permiso heredado para ${override.permissionLabel}.`,
                            confirmLabel: "Eliminar override",
                            destructive: true,
                            run: () =>
                              deleteUserPermissionOverride({
                                overrideId: override.id,
                              }),
                          })
                        }
                        size="sm"
                        variant="ghost"
                      >
                        Eliminar
                      </Button>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                No hay excepciones individuales.
              </p>
            )}
          </FormSection>
        </TabsContent>

        {model.isGlobalAdmin && !isSelf ? (
          <TabsContent className="min-w-0 space-y-2 divide-y divide-border-subtle pt-3" value="access">
            {!canMutate ? (
              <Alert>
                <ShieldCheckIcon />
                <AlertTitle>Acceso de solo lectura</AlertTitle>
                <AlertDescription>
                  {isSelf
                    ? "No puedes modificar tu propia seguridad."
                    : "Tu alcance no permite administrar este usuario."}
                </AlertDescription>
              </Alert>
            ) : null}

            {canMutate && assignableRoles.length ? (
              <FormSection
                density="compact"
                surface="plain"
                description="Elige el rol y el territorio donde aplicará."
                title="Asignar rol"
              >
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label>Rol</Label>
                    <Select
                      onValueChange={(value) => setRoleId(value ?? "")}
                      value={roleId}
                    >
                      <SelectTrigger
                        className="w-full"
                        aria-label="Rol a asignar"
                      >
                        <SelectValue placeholder="Selecciona un rol">
                          {model.roles.find((role) => role.id === roleId)?.name}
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
                  </div>
                  <div className="space-y-2">
                    <Label>Alcance</Label>
                    <Select
                      onValueChange={(value) =>
                        setScopeType((value ?? "GLOBAL") as ScopeType)
                      }
                      value={scopeType}
                    >
                      <SelectTrigger
                        className="w-full"
                        aria-label="Alcance del rol"
                      >
                        <SelectValue>
                          {scopeType === "GLOBAL"
                            ? "Global"
                            : scopeType === "COUNTRY"
                              ? "País"
                              : "Equipo"}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="GLOBAL">Global</SelectItem>
                        <SelectItem value="COUNTRY">País</SelectItem>
                        <SelectItem value="TEAM">Equipo</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {scopeType !== "GLOBAL" ? (
                    <div className="space-y-2">
                      <Label>País</Label>
                      <Select
                        onValueChange={(value) => {
                          const next = value ?? "";
                          setCountryId(next);
                          setTeamId(
                            model.countries.find(
                              (country) => country.id === next,
                            )?.teams[0]?.id ?? "",
                          );
                        }}
                        value={countryId}
                      >
                        <SelectTrigger
                          className="w-full"
                          aria-label="País del alcance"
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
                      <Label>Equipo</Label>
                      <Select
                        onValueChange={(value) => setTeamId(value ?? "")}
                        value={teamId}
                      >
                        <SelectTrigger
                          className="w-full"
                          aria-label="Equipo del alcance"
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
                <Button
                  className="min-h-11 w-full md:w-auto xl:min-h-9"
                  disabled={
                    !roleId ||
                    (scopeType === "COUNTRY" && !countryId) ||
                    (scopeType === "TEAM" && !teamId)
                  }
                  onClick={() => {
                    const role = model.roles.find((item) => item.id === roleId);
                    onConfirm({
                      title: "Confirmar asignación",
                      description: `Asignarás ${role?.name ?? "este rol"} a ${member.name}.`,
                      confirmLabel: "Asignar rol",
                      run: () =>
                        assignUserRole({
                          userId: member.id,
                          roleId,
                          ...assignmentInput(),
                        }),
                    });
                  }}
                >
                  <UserCogIcon /> Asignar rol
                </Button>
              </FormSection>
            ) : null}

            {model.isGlobalAdmin && !isSelf ? (
              <FormSection
                density="compact"
                surface="plain"
                description="DENY siempre prevalece sobre permisos heredados o concedidos."
                title="Excepción individual"
              >
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="space-y-2 md:col-span-2">
                    <Label>Permiso</Label>
                    <Select
                      onValueChange={(value) => setPermissionId(value ?? "")}
                      value={permissionId}
                    >
                      <SelectTrigger
                        className="w-full"
                        aria-label="Permiso individual"
                      >
                        <SelectValue placeholder="Selecciona un permiso">
                          {
                            model.permissions.find(
                              (permission) => permission.id === permissionId,
                            )?.label
                          }
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {model.permissions.map((permission) => (
                          <SelectItem key={permission.id} value={permission.id}>
                            {permission.category} · {permission.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Efecto</Label>
                    <Select
                      onValueChange={(value) =>
                        setEffect((value ?? "DENY") as "GRANT" | "DENY")
                      }
                      value={effect}
                    >
                      <SelectTrigger
                        className="w-full"
                        aria-label="Efecto del permiso"
                      >
                        <SelectValue>
                          {effect === "DENY" ? "Denegar" : "Conceder"}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="DENY">Denegar</SelectItem>
                        <SelectItem value="GRANT">Conceder</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Alcance</Label>
                    <Select
                      onValueChange={(value) =>
                        setScopeType((value ?? "GLOBAL") as ScopeType)
                      }
                      value={scopeType}
                    >
                      <SelectTrigger
                        className="w-full"
                        aria-label="Alcance del permiso"
                      >
                        <SelectValue>
                          {scopeType === "GLOBAL"
                            ? "Global"
                            : scopeType === "COUNTRY"
                              ? "País"
                              : "Equipo"}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="GLOBAL">Global</SelectItem>
                        <SelectItem value="COUNTRY">País</SelectItem>
                        <SelectItem value="TEAM">Equipo</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {scopeType !== "GLOBAL" ? (
                    <div className="space-y-2">
                      <Label>País</Label>
                      <Select
                        onValueChange={(value) => {
                          const next = value ?? "";
                          setCountryId(next);
                          setTeamId(
                            model.countries.find(
                              (country) => country.id === next,
                            )?.teams[0]?.id ?? "",
                          );
                        }}
                        value={countryId}
                      >
                        <SelectTrigger
                          className="w-full"
                          aria-label="País del permiso"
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
                      <Label>Equipo</Label>
                      <Select
                        onValueChange={(value) => setTeamId(value ?? "")}
                        value={teamId}
                      >
                        <SelectTrigger
                          className="w-full"
                          aria-label="Equipo del permiso"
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
                <Button
                  className="min-h-11 w-full md:w-auto xl:min-h-9"
                  disabled={
                    !permissionId ||
                    (scopeType === "COUNTRY" && !countryId) ||
                    (scopeType === "TEAM" && !teamId)
                  }
                  onClick={() => {
                    const permission = model.permissions.find(
                      (item) => item.id === permissionId,
                    );
                    onConfirm({
                      title: "Confirmar excepción",
                      description: `${effect === "DENY" ? "Denegarás" : "Concederás"} ${permission?.label ?? "el permiso"} a ${member.name}.`,
                      confirmLabel: "Aplicar override",
                      destructive: effect === "DENY",
                      run: () =>
                        setUserPermissionOverride({
                          userId: member.id,
                          permissionId,
                          effect,
                          ...assignmentInput(),
                        }),
                    });
                  }}
                >
                  <KeyRoundIcon /> Aplicar override
                </Button>
              </FormSection>
            ) : null}

            {model.isGlobalAdmin && !isSelf ? (
              <FormSection
                density="compact"
                surface="plain"
                description="Controla el acceso y recupera las credenciales del usuario."
                title="Estado y autenticación"
              >
                <div className="flex min-w-0 flex-col gap-2 md:flex-row md:flex-wrap">
                  {member.accessStatus !== "ACTIVE" ? (
                    <Button
                      onClick={() =>
                        onConfirm({
                          title: "Activar usuario",
                          description: `${member.name} podrá iniciar sesión inmediatamente.`,
                          confirmLabel: "Activar",
                          run: () =>
                            setManagedUserStatus({
                              userId: member.id,
                              accessStatus: "ACTIVE",
                            }),
                        })
                      }
                      variant="outline"
                    >
                      <UserCheckIcon /> Activar
                    </Button>
                  ) : (
                    <Button
                      onClick={() =>
                        onConfirm({
                          title: "Suspender usuario",
                          description: `${member.name} perderá acceso al sistema hasta una reactivación.`,
                          confirmLabel: "Suspender",
                          destructive: true,
                          run: () =>
                            setManagedUserStatus({
                              userId: member.id,
                              accessStatus: "SUSPENDED",
                            }),
                        })
                      }
                      variant="destructive"
                    >
                      <UserXIcon /> Suspender
                    </Button>
                  )}
                  {member.hasLocalCredential ? (
                    <Button
                      onClick={() =>
                        onConfirm({
                          title: "Restablecer contraseña",
                          description:
                            "Se generará una contraseña temporal de un solo uso y el usuario deberá cambiarla al entrar.",
                          confirmLabel: "Generar contraseña",
                          run: async () => {
                            const result = await resetTemporaryPassword({
                              userId: member.id,
                            });
                            if (result.success)
                              setTemporaryPassword(
                                result.temporaryPassword ?? null,
                              );
                            return result;
                          },
                        })
                      }
                      variant="outline"
                    >
                      <KeyRoundIcon /> Contraseña temporal
                    </Button>
                  ) : null}
                </div>
                {temporaryPassword ? (
                  <Alert className="status-warning">
                    <KeyRoundIcon />
                    <AlertTitle>Contraseña temporal</AlertTitle>
                    <AlertDescription className="mt-2 flex flex-col gap-2">
                      <code className="rounded-md bg-background px-3 py-2 text-sm font-semibold break-all">
                        {temporaryPassword}
                      </code>
                      <Button
                        onClick={() => {
                          void navigator.clipboard.writeText(temporaryPassword).then(() => toast.success("Contraseña copiada")).catch(() => toast.error("No pudimos copiar la contraseña. Selecciónala y cópiala manualmente."));
                        }}
                        size="sm"
                        variant="outline"
                      >
                        <CopyIcon /> Copiar ahora
                      </Button>
                    </AlertDescription>
                  </Alert>
                ) : null}
              </FormSection>
            ) : null}
          </TabsContent>
        ) : null}
      </Tabs>
    </div>
  );
}

export function TeamWorkspace({
  embedded = false,
  members,
  model,
}: {
  embedded?: boolean;
  members?: TeamMember[];
  model?: TeamWorkspaceModel;
}) {
  const workspace: TeamWorkspaceModel = model ?? {
    currentUserId: "",
    canManageUsers: false,
    isGlobalAdmin: false,
    actorPriority: 0,
    members: members ?? [],
    roles: [],
    permissions: [],
    countries: [],
  };
  const router = useRouter();
  // A controlled search must wait until React can keep its first input event.
  const searchReady = useClientReady();
  const directory = workspace.directory;
  const [localStatus, setStatus] = useState<TeamDirectory["status"]>("ALL");
  const [page, setPage] = useState(1);
  const [localOrder, setOrder] = useState<TeamDirectory["order"]>("original");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [managedEditor, setManagedEditor] = useState<{
    member?: TeamMember;
  } | null>(null);
  const [confirmation, setConfirmation] = useState<PendingConfirmation | null>(
    null,
  );
  const [pending, startTransition] = useTransition();
  const selectedMember =
    workspace.members.find((member) => member.id === selectedId) ?? null;

  const status = directory?.status ?? localStatus;
  const order = directory?.order ?? localOrder;

  const href = (next: { query: string; status: TeamDirectory["status"]; order: TeamDirectory["order"]; page: number; clearRole?: boolean }) =>
    collectionHref("/settings", { tab: "users", q: next.query.trim(), role: next.clearRole ? undefined : directory?.roleId, status: next.status === "ALL" ? undefined : next.status,
      order: next.order === "original" ? undefined : next.order, page: next.page > 1 ? next.page : undefined });
  const search = useCollectionSearch(directory?.query, (query) => href({ query, status, order, page: 1 }));
  const { query, setQuery, pending: navigating } = search;

  function navigate(next: Parameters<typeof href>[0]) {
    search.navigate(href(next));
  }

  const filteredMembers = useMemo(() => {
    if (directory) return workspace.members;
    const normalizedQuery = query.trim().toLocaleLowerCase();
    const matches = workspace.members.filter((member) => {
      const scopes = member.assignments?.map(
        (assignment) => assignment.scopeLabel,
      ) ?? [member.scope ?? ""];
      const matchesQuery =
        !normalizedQuery ||
        [member.name, member.email, ...scopes].some((value) =>
          value.toLocaleLowerCase().includes(normalizedQuery),
        );
      return (
        matchesQuery &&
        (status === "ALL" || (member.accessStatus ?? "ACTIVE") === status)
      );
    });
    if (order !== "original") {
      const direction = order === "asc" ? 1 : -1;
      matches.sort((a, b) => direction * a.name.localeCompare(b.name, "es", { sensitivity: "base", numeric: true }));
    }
    return matches;
  }, [directory, query, status, order, workspace.members]);
  const pageSize = directory?.pageSize ?? 20;
  const total = directory?.total ?? filteredMembers.length;
  const overallTotal = directory?.overallTotal ?? workspace.members.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = directory?.page ?? Math.min(page, pageCount);
  const start = (currentPage - 1) * pageSize;
  const visibleMembers = directory ? filteredMembers : filteredMembers.slice(start, start + pageSize);

  function goToPage(next: number) {
    if (directory) navigate({ query, status, order, page: next });
    else setPage(next);
  }

  const pagination = pageCount > 1 ? <CollectionPagination label="Páginas de usuarios" page={currentPage} pageCount={pageCount} pageSize={pageSize} total={total} noun="personas" pending={navigating}
    canNext={currentPage < pageCount} onPrevious={() => goToPage(currentPage - 1)} onNext={() => goToPage(currentPage + 1)} onPage={goToPage} /> : null;

  const statusOptions = [["ALL", "Todos"], ["ACTIVE", "Activos"], ["PENDING", "Pendientes"], ["SUSPENDED", "Suspendidos"]] as const;
  const activeFilterCount = Number(Boolean(query.trim())) + Number(status !== "ALL") + Number(Boolean(directory?.roleId));
  const roleFilter = workspace.roles.find(role => role.id === directory?.roleId);

  function executeConfirmation() {
    if (!confirmation) return;
    const action = confirmation.run;
    setConfirmation(null);
    startTransition(async () => {
      const result = await action();
      if (result.success) {
        toast.success("Cambio aplicado y auditado");
        router.refresh();
      } else {
        toast.error(
          result.errorCode === "LEGACY_PASSWORD_MANAGED_EXTERNALLY"
            ? "El restablecimiento de esta cuenta está temporalmente bloqueado para evitar desincronizar sus accesos."
            : result.errorCode === "FORBIDDEN"
              ? "La política de seguridad bloqueó el cambio"
              : "No fue posible aplicar el cambio",
        );
      }
    });
  }

  const Container = embedded ? "section" : PageContainer;
  const Heading = embedded ? "h2" : "h1";
  return (
    <Container className={embedded ? "min-w-0 space-y-3" : "workspace-page w-full"}>
      <header className="flex flex-wrap items-center justify-between gap-3 md:sticky md:top-0 md:z-10 md:bg-card md:py-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <Heading className={embedded ? "text-base font-semibold" : "page-heading-compact"}>Usuarios</Heading>
            <span className="rounded-md bg-muted px-2 py-1 text-xs tabular-nums text-muted-foreground">
              {overallTotal} {overallTotal === 1 ? "persona" : "personas"}
            </span>
          </div>
        </div>
        {workspace.isGlobalAdmin ? (
          <Button className="min-h-11 px-3" onClick={() => setManagedEditor({})}>
            <PlusIcon aria-hidden="true" /> Nuevo usuario
          </Button>
        ) : null}
      </header>
      <div className="min-w-0">
        <OperationalToolbar className="mb-3" controlsClassName="border-0 pt-0" label="Herramientas de usuarios">
          <div className="flex w-full min-w-0 flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-0.5 rounded-lg bg-muted/70 p-0.5" role="group" aria-label="Filtrar por estado">
              {statusOptions.map(([value, label]) => (
                <button type="button" key={value} aria-pressed={status === value}
                  className="min-h-11 rounded-md px-2.5 text-sm text-muted-foreground aria-pressed:bg-card aria-pressed:font-semibold aria-pressed:text-foreground xl:min-h-9"
                  onClick={() => { if (directory) navigate({ query, status: value, order, page: 1 }); else { setStatus(value); setPage(1); } }}>{label}</button>
              ))}
            </div>
            <div className="flex w-full min-w-0 items-center gap-2 lg:w-auto">
              <SearchInput aria-label="Buscar personas" className="flex-1 lg:w-72" disabled={!searchReady} placeholder="Nombre o correo" value={query} maxLength={160}
                onChange={(event) => { setQuery(event.target.value); setPage(1); }} />
              <Select items={{ original: "Estado y nombre", asc: "Nombre A–Z", desc: "Nombre Z–A" }} value={order} onValueChange={(value) => { const next = value === "asc" || value === "desc" ? value : "original"; if (directory) navigate({ query, status, order: next, page: 1 }); else { setOrder(next); setPage(1); } }}>
                <SelectTrigger aria-label="Ordenar personas" title="Ordenar personas" className="min-h-11 shrink-0 max-sm:size-11 max-sm:justify-center max-sm:p-0 max-sm:[&>svg:last-child]:hidden xl:min-h-9"><ArrowDownUpIcon aria-hidden="true" /><SelectValue className="max-sm:sr-only" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="original">Estado y nombre</SelectItem>
                  <SelectItem value="asc">Nombre A–Z</SelectItem>
                  <SelectItem value="desc">Nombre Z–A</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </OperationalToolbar>

      {activeFilterCount ? (
        <p className="border-t px-4 py-2 text-xs text-muted-foreground" role="status">
          {total} de {overallTotal} personas {roleFilter && <span>· {roleFilter.name}</span>}
          <Button size="sm" variant="ghost" onClick={() => { setQuery(""); if (directory) navigate({ query: "", status: "ALL", order, page: 1, clearRole: true }); else { setStatus("ALL"); setPage(1); } }}>Limpiar todo</Button>
        </p>
      ) : null}
      {pagination}
      <table aria-busy={navigating} aria-label="Usuarios" className="block w-full text-left md:table md:table-fixed">
        <thead className="sr-only md:not-sr-only">
          <tr className="border-y border-border-subtle bg-muted/55 text-sm font-semibold text-muted-foreground">
            <th className="w-[40%] px-2 py-3" scope="col">Persona</th>
            <th className="w-[15%] px-3 py-3" scope="col">Estado</th>
            <th className="w-[25%] px-3 py-3" scope="col">Roles</th>
            <th className="w-[20%] px-3 py-3" scope="col">Planificación</th>
          </tr>
        </thead>
        <tbody className="block divide-y border-t md:table-row-group md:border-t-0">
          {visibleMembers.map((member) => {
            const accessStatus = member.accessStatus ?? "ACTIVE";
            const roles = [...new Set(member.assignments?.map(assignment => assignment.roleName))];
            return (
              <tr key={member.id} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 gap-y-1.5 px-3 py-3.5 transition-colors hover:bg-muted/35 md:table-row md:p-0">
                <td className="min-w-0 md:px-3 md:py-2 md:pl-2">
                  <button
                    className="flex min-h-11 w-full min-w-0 items-center gap-2.5 rounded-lg text-left hover:text-[var(--brand-ink)]"
                    onClick={() => setSelectedId(member.id)}
                    type="button"
                  >
                    <Avatar className="size-9 shrink-0">
                      <AvatarFallback className="bg-muted font-semibold text-foreground">{initials(member.name)}</AvatarFallback>
                    </Avatar>
                    <span className="min-w-0">
                      <span className="block wrap-anywhere text-sm font-semibold leading-snug md:truncate" title={member.name}>{member.name}</span>
                      <span className="mt-0.5 block truncate text-xs text-muted-foreground" title={member.email}>{member.email}</span>
                    </span>
                    <ChevronRightIcon aria-hidden="true" className="ml-auto size-4 shrink-0 text-muted-foreground" />
                  </button>
                </td>
                <td className="self-center md:px-3 md:py-2">
                  <Badge className={statusClasses[accessStatus]} variant="outline">{statusLabels[accessStatus]}</Badge>
                </td>
                <td className="min-w-0 pl-[2.875rem] text-xs md:px-3 md:py-2 md:text-sm">
                  <span className="block wrap-anywhere font-medium">{roles.join(", ") || "Sin rol"}</span>
                </td>
                <td className="col-span-2 min-w-0 pl-[2.875rem] text-xs text-muted-foreground md:px-3 md:py-2">
                  {member.activities ? <span className="mr-1 md:mr-0 md:block">{member.activities} {member.activities === 1 ? "tarea" : "tareas"}</span> : null}
                  {member.nextAbsence ? <span>Ausencia {member.nextAbsence}</span> : null}
                  {!member.activities && !member.nextAbsence ? <><span aria-hidden="true" className="hidden md:inline">—</span><span className="sr-only">Sin tareas próximas ni ausencias previstas</span></> : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {pagination}
      {!filteredMembers.length ? (
        <p className="px-4 py-10 text-center text-sm text-muted-foreground">No hay usuarios que coincidan con los filtros.</p>
      ) : null}
      </div>

      <ResponsiveSheet
        mobileMode="fullscreen"
        description={selectedMember?.email}
        heading={selectedMember?.name}
        metadata={
          selectedMember ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <Badge
                className={
                  statusClasses[selectedMember.accessStatus ?? "ACTIVE"]
                }
                variant="outline"
              >
                {statusLabels[selectedMember.accessStatus ?? "ACTIVE"]}
              </Badge>
              <Badge variant="outline">
                {selectedMember.hasLocalCredential
                  ? "Cuenta local"
                  : "Sin credencial local"}
              </Badge>
            </div>
          ) : null
        }
        onOpenChange={(open) => !open && setSelectedId(null)}
        open={Boolean(selectedMember)}
        title="Detalle de usuario"
      >
        {selectedMember ? (
          <MemberDetail
            key={selectedMember.id}
            member={selectedMember}
            model={workspace}
            onConfirm={setConfirmation}
            onEdit={(member) => {
              setSelectedId(null);
              setManagedEditor({ member });
            }}
          />
        ) : null}
      </ResponsiveSheet>

      {workspace.isGlobalAdmin && managedEditor ? (
        <ManagedUserSheet
          key={managedEditor.member?.id ?? "new"}
          member={
            managedEditor?.member
              ? {
                assignments: managedEditor.member.assignments,
                email: managedEditor.member.email,
                timezone: managedEditor.member.timezone,
                id: managedEditor.member.id,
                name: managedEditor.member.name,
              }
              : undefined
          }
          model={workspace}
          onOpenChange={(open) => !open && setManagedEditor(null)}
          onSaved={() => router.refresh()}
          open={Boolean(managedEditor)}
        />
      ) : null}

      <ConfirmActionDialog
        confirmLabel={confirmation?.confirmLabel}
        description={confirmation?.description ?? ""}
        destructive={confirmation?.destructive}
        onConfirm={executeConfirmation}
        onOpenChange={(open) => !open && setConfirmation(null)}
        open={Boolean(confirmation) && !pending}
        title={confirmation?.title ?? "Confirmar cambio"}
      />
    </Container>
  );
}
