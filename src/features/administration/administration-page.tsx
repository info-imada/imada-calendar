"use client";

import { useMemo, useState, useTransition, type FormEvent } from "react";
import {
  Building2Icon,
  ChevronDownIcon,
  LockKeyholeIcon,
  PencilIcon,
  PlusIcon,
  ShieldCheckIcon,
  Trash2Icon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import {
  createCountry,
  createCustomer,
  createCustomerLocation,
  createTeam,
  deleteCountry,
  deleteCustomer,
  deleteTeam,
  setCustomerStatus,
  setCustomerLocationStatus,
  updateCustomer,
  updateCustomerLocation,
  updateTeam,
} from "@/app/actions/administration";
import {
  createRole,
  setRolePermission,
  type AuthorizationActionResult,
} from "@/app/actions/authorization";
import {
  ConfirmActionDialog,
  FormActions,
  FormSection,
  ResponsiveSheet,
} from "@/components/product/forms";
import {
  OperationalToolbar,
  PageContainer,
  PageHeader,
} from "@/components/product/page";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { normalizeCustomerDisplayName } from "@/lib/presentation/formatters";
import { administrationMessages } from "@/messages/common";

export type AdministrationModel = {
  actorPriority?: number;
  countries: {
    id: string;
    code: string;
    name: string;
    teams: { id: string; name: string }[];
  }[];
  customers?: {
    id: string;
    name: string;
    code: string | null;
    isActive: boolean;
    locations?: { id: string; name: string; isActive: boolean }[];
  }[];
  roles: {
    id: string;
    key: string;
    name?: string;
    description?: string | null;
    isSystem?: boolean;
    priority?: number;
    permissionIds?: string[];
  }[];
  permissions?: {
    id: string;
    key: string;
    label: string;
    category: string;
  }[];
  users?: {
    id: string;
    email: string | null;
    name: string | null;
    accessStatus: "PENDING" | "ACTIVE" | "SUSPENDED";
    assignments: {
      id: string;
      role: string;
      scopeType: string;
      scope?: string;
    }[];
  }[];
};

type PermissionConfirmation = {
  roleId: string;
  roleName: string;
  permissionId: string;
  permissionLabel: string;
  enabled: boolean;
};

function CountrySheet() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [pending, startTransition] = useTransition();

  return (
    <>
      <Button className="w-full md:w-auto" onClick={() => setOpen(true)}>
        <PlusIcon /> {administrationMessages.countries.add}
      </Button>
      <ResponsiveSheet
        description="Añade un territorio disponible para equipos y actividades."
        mobileMode="fullscreen"
        onOpenChange={setOpen}
        open={open}
        title={administrationMessages.forms.createCountry}
      >
        <form
          className="mx-auto flex min-h-0 w-full min-w-0 max-w-2xl flex-1 flex-col gap-4 overflow-x-hidden overflow-y-auto px-4 py-4 md:px-6"
          onSubmit={(event) => {
            event.preventDefault();
            startTransition(async () => {
              const result = await createCountry({ code, name });
              if (result.success) {
                toast.success("País creado y registrado en auditoría");
                router.refresh();
                setCode("");
                setName("");
                setOpen(false);
              } else toast.error("No fue posible crear el país");
            });
          }}
        >
          <FormSection
            density="compact"
            surface="plain"
            description="Usa el código ISO corto y un nombre reconocible."
            title="Identificación"
          >
            <div className="grid min-w-0 gap-4 md:grid-cols-[8rem_minmax(0,1fr)]">
              <div className="space-y-2">
                <Label htmlFor="country-code">
                  {administrationMessages.forms.code}
                </Label>
                <Input
                  id="country-code"
                  maxLength={3}
                  name="code"
                  onChange={(event) => setCode(event.target.value)}
                  placeholder="Ej. PA"
                  required
                  value={code}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="country-name">
                  {administrationMessages.forms.name}
                </Label>
                <Input
                  id="country-name"
                  name="name"
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Ej. Panamá"
                  required
                  value={name}
                />
              </div>
            </div>
          </FormSection>
          <FormActions>
            <Button onClick={() => setOpen(false)} type="button" variant="outline">Cancelar</Button>
            <Button
              disabled={pending || !code.trim() || !name.trim()}
              type="submit"
            >
              {pending ? "Guardando…" : administrationMessages.forms.save}
            </Button>
          </FormActions>
        </form>
      </ResponsiveSheet>
    </>
  );
}

function TeamSheet({
  countries,
  team,
}: Pick<AdministrationModel, "countries"> & {
  team?: { id: string; name: string; countryId: string };
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(team?.name ?? "");
  const [countryId, setCountryId] = useState(
    team?.countryId ?? countries[0]?.id ?? "",
  );
  const [pending, startTransition] = useTransition();
  if (!countries.length) return null;

  const isEditing = Boolean(team);
  const formKey = team?.id ?? "new";

  return (
    <>
      <Button
        aria-label={
          isEditing
            ? `Editar equipo ${team?.name}`
            : administrationMessages.countries.addTeam
        }
        className={isEditing ? "w-auto" : "w-full md:w-auto"}
        onClick={() => setOpen(true)}
        size={isEditing ? "sm" : "default"}
        variant={isEditing ? "outline" : "outline"}
      >
        {isEditing ? <PencilIcon /> : <PlusIcon />}
        {isEditing ? "Editar" : administrationMessages.countries.addTeam}
      </Button>
      <ResponsiveSheet
        mobileMode="fullscreen"
        onOpenChange={setOpen}
        open={open}
        title={
          isEditing ? "Editar equipo" : administrationMessages.forms.createTeam
        }
      >
        <form
          className="mx-auto flex min-h-0 w-full min-w-0 max-w-2xl flex-1 flex-col gap-4 overflow-x-hidden overflow-y-auto px-4 py-4 md:px-6"
          onSubmit={(event) => {
            event.preventDefault();
            startTransition(async () => {
              const result = team
                ? await updateTeam({ teamId: team.id, countryId, name })
                : await createTeam({ countryId, name });
              if (result.success) {
                toast.success(
                  isEditing
                    ? "Equipo actualizado"
                    : "Equipo creado y registrado en auditoría",
                );
                router.refresh();
                if (!isEditing) setName("");
                setOpen(false);
              } else {
                toast.error(
                  result.errorCode === "CONFLICT"
                    ? "Ya existe un equipo con ese nombre en el país"
                    : "No fue posible guardar el equipo",
                );
              }
            });
          }}
        >
          <FormSection
            density="compact"
            surface="plain"
            description="Selecciona el país y usa un nombre operativo específico."
            title="Ubicación y nombre"
          >
            <div className="grid min-w-0 gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor={`team-country-${formKey}`}>
                  {administrationMessages.forms.country}
                </Label>
                <Select
                  onValueChange={(value) => setCountryId(value ?? "")}
                  value={countryId}
                >
                  <SelectTrigger
                    aria-label={administrationMessages.forms.country}
                    className="w-full"
                    id={`team-country-${formKey}`}
                  >
                    <SelectValue placeholder="Selecciona un país">
                      {
                        countries.find((country) => country.id === countryId)
                          ?.name
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {countries.map((country) => (
                      <SelectItem key={country.id} value={country.id}>
                        {country.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor={`team-name-${formKey}`}>
                  {administrationMessages.forms.team}
                </Label>
                <Input
                  id={`team-name-${formKey}`}
                  name="name"
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Ej. Soporte Técnico Panamá"
                  required
                  value={name}
                />
              </div>
            </div>
          </FormSection>
          <FormActions>
            <Button onClick={() => setOpen(false)} type="button" variant="outline">Cancelar</Button>
            <Button
              disabled={pending || !countryId || !name.trim()}
              type="submit"
            >
              {pending
                ? "Guardando…"
                : isEditing
                  ? "Guardar cambios"
                  : administrationMessages.forms.save}
            </Button>
          </FormActions>
        </form>
      </ResponsiveSheet>
    </>
  );
}

function TeamDeleteButton({ team }: { team: { id: string; name: string } }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function confirmDelete() {
    setOpen(false);
    startTransition(async () => {
      const result = await deleteTeam({ teamId: team.id });
      if (result.success) {
        toast.success("Equipo eliminado");
        router.refresh();
      } else {
        toast.error(
          result.errorCode === "NOT_FOUND"
            ? "El equipo ya no existe"
            : result.errorCode === "CONFLICT" && result.dependencyLabels?.length
              ? `No se puede eliminar: ${result.dependencyLabels.join(", ")}.`
              : "No fue posible eliminar el equipo",
        );
      }
    });
  }

  return (
    <>
      <Button
        aria-label={`Eliminar equipo ${team.name}`}
        disabled={pending}
        onClick={() => setOpen(true)}
        size="sm"
        variant="ghost"
      >
        <Trash2Icon />
        <span className="sr-only">Eliminar</span>
      </Button>
      <ConfirmActionDialog
        confirmLabel="Eliminar equipo"
        description={`Eliminarás “${team.name}” permanentemente solo si no tiene actividades, jornadas, asignaciones ni permisos asociados. Esta acción no se puede deshacer.`}
        destructive
        onConfirm={confirmDelete}
        onOpenChange={setOpen}
        open={open}
        title="Eliminar equipo"
      />
    </>
  );
}

function CountryDeleteButton({
  country,
}: {
  country: AdministrationModel["countries"][number];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function confirmDelete() {
    setOpen(false);
    startTransition(async () => {
      const result = await deleteCountry({ countryId: country.id });
      if (result.success) {
        toast.success("País y equipos vacíos eliminados");
        router.refresh();
        return;
      }

      toast.error(
        result.errorCode === "NOT_FOUND"
          ? "El país ya no existe"
          : result.errorCode === "CONFLICT" && result.dependencyLabels?.length
            ? `No se puede eliminar: ${result.dependencyLabels.join(", ")}.`
            : "No fue posible eliminar el país",
      );
    });
  }

  return (
    <>
      <Button
        aria-label={`Eliminar país ${country.name}`}
        disabled={pending}
        onClick={() => setOpen(true)}
        size="sm"
        variant="ghost"
      >
        <Trash2Icon />
        <span className="sr-only">Eliminar país</span>
      </Button>
      <ConfirmActionDialog
        confirmLabel="Eliminar país"
        description={`Eliminarás “${country.name}” y sus equipos únicamente si no hay actividades, jornadas, asignaciones ni permisos relacionados. No se modificarán datos históricos. Esta acción no se puede deshacer.`}
        destructive
        onConfirm={confirmDelete}
        onOpenChange={setOpen}
        open={open}
        title="Eliminar país"
      />
    </>
  );
}

function CustomerSheet({
  customer,
}: {
  customer?: NonNullable<AdministrationModel["customers"]>[number];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(customer?.name ?? "");
  const [code, setCode] = useState(customer?.code ?? "");
  const [pending, startTransition] = useTransition();

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const result = customer
        ? await updateCustomer({ customerId: customer.id, name, code })
        : await createCustomer({ name, code });
      if (result.success) {
        toast.success(customer ? "Cliente actualizado" : "Cliente creado");
        setOpen(false);
        router.refresh();
      } else
        toast.error(
          result.errorCode === "CONFLICT"
            ? "Ya existe un cliente con ese código"
            : "No fue posible guardar el cliente",
        );
    });
  }

  return (
    <>
      <Button
        className={
          customer
            ? "min-h-11 xl:min-h-0"
            : "min-h-11 w-full xl:min-h-0 md:w-auto"
        }
        onClick={() => setOpen(true)}
        variant={customer ? "outline" : "default"}
      >
        {customer ? (
          "Editar"
        ) : (
          <>
            <PlusIcon /> Nuevo cliente
          </>
        )}
      </Button>
      <ResponsiveSheet
        description="Los clientes activos aparecen al crear una actividad."
        mobileMode="fullscreen"
        onOpenChange={setOpen}
        open={open}
        title={customer ? "Editar cliente" : "Nuevo cliente"}
      >
        <form
          className="mx-auto flex min-h-0 w-full min-w-0 max-w-2xl flex-1 flex-col gap-4 overflow-x-hidden overflow-y-auto px-4 py-4 md:px-6"
          onSubmit={save}
        >
          <FormSection
            density="compact"
            surface="plain"
            description="Usa el nombre que reconocerán técnicos y coordinadores."
            title="Datos del cliente"
          >
            <div className="grid min-w-0 gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor={`customer-name-${customer?.id ?? "new"}`}>
                  Nombre
                </Label>
                <Input
                  id={`customer-name-${customer?.id ?? "new"}`}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Ej. Cliente industrial"
                  required
                  value={name}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor={`customer-code-${customer?.id ?? "new"}`}>
                  Código (opcional)
                </Label>
                <Input
                  id={`customer-code-${customer?.id ?? "new"}`}
                  onChange={(event) => setCode(event.target.value)}
                  placeholder="Ej. CLI-001"
                  value={code}
                />
              </div>
            </div>
          </FormSection>
          <FormActions>
            <Button onClick={() => setOpen(false)} type="button" variant="outline">Cancelar</Button>
            <Button disabled={pending || !name.trim()} type="submit">
              {pending ? "Guardando…" : "Guardar cliente"}
            </Button>
          </FormActions>
        </form>
      </ResponsiveSheet>
    </>
  );
}

function CustomerDeleteButton({
  customer,
}: {
  customer: NonNullable<AdministrationModel["customers"]>[number];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function confirmDelete() {
    setOpen(false);
    startTransition(async () => {
      const result = await deleteCustomer({ customerId: customer.id });
      if (result.success) {
        toast.success("Cliente eliminado");
        router.refresh();
      } else {
        toast.error(
          result.errorCode === "NOT_FOUND"
            ? "El cliente ya no existe"
            : result.errorCode === "CONFLICT"
              ? "No se puede eliminar un cliente con registros históricos; desactívalo."
              : "No fue posible eliminar el cliente",
        );
      }
    });
  }

  return (
    <>
      <Button
        aria-label={`Eliminar cliente ${normalizeCustomerDisplayName(customer.name)}`}
        disabled={pending}
        onClick={() => setOpen(true)}
        size="sm"
        variant="ghost"
      >
        <Trash2Icon />
        <span className="sr-only">Eliminar</span>
      </Button>
      <ConfirmActionDialog
        confirmLabel="Eliminar cliente"
        description={`Se eliminará “${normalizeCustomerDisplayName(customer.name)}” y se quitará su referencia de las actividades existentes. Esta acción no se puede deshacer.`}
        destructive
        onConfirm={confirmDelete}
        onOpenChange={setOpen}
        open={open}
        title="Eliminar cliente"
      />
    </>
  );
}

function CustomerLocationsEditor({
  customer,
}: {
  customer: NonNullable<AdministrationModel["customers"]>[number];
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [pending, startTransition] = useTransition();
  const locations = customer.locations ?? [];

  function addLocation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) return;
    startTransition(async () => {
      const result = await createCustomerLocation({
        customerId: customer.id,
        name,
      });
      if (result.success) {
        setName("");
        router.refresh();
        toast.success("Ubicación añadida");
      } else
        toast.error(
          result.errorCode === "CONFLICT"
            ? "Ya existe esa ubicación para el cliente"
            : "No fue posible añadir la ubicación",
        );
    });
  }

  return (
    <details className="group/locations mt-2 min-w-0 border-t border-border-subtle pt-2">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium text-muted-foreground focus-visible:rounded-md focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        Ubicaciones ({locations.length})
        <ChevronDownIcon aria-hidden="true" className="size-4 shrink-0 transition-transform group-open/locations:rotate-180" />
      </summary>
      <div className="space-y-2 pb-1">
        {locations.map((location) => (
          <CustomerLocationRow
            customerId={customer.id}
            key={location.id}
            location={location}
          />
        ))}
        {!locations.length ? (
          <p className="text-xs text-muted-foreground">
            Sin ubicaciones registradas.
          </p>
        ) : null}
      </div>
      <form
        className="mt-3 flex min-w-0 flex-col gap-2 md:flex-row"
        onSubmit={addLocation}
      >
        <Input
          aria-label={`Nueva ubicación para ${normalizeCustomerDisplayName(customer.name)}`}
          className="min-w-0 flex-1 bg-background"
          onChange={(event) => setName(event.target.value)}
          placeholder="Ej. Planta Madrid"
          value={name}
        />
        <Button className="min-h-11 xl:min-h-8" disabled={pending || !name.trim()} size="sm" type="submit">
          <PlusIcon aria-hidden="true" /> Añadir ubicación
        </Button>
      </form>
    </details>
  );
}

function CustomerLocationRow({
  customerId,
  location,
}: {
  customerId: string;
  location: { id: string; name: string; isActive: boolean };
}) {
  const router = useRouter();
  const [name, setName] = useState(location.name);
  const [pending, startTransition] = useTransition();
  const dirty = name.trim() !== location.name;
  return (
    <div className="flex min-w-0 flex-col gap-2 border-b border-border-subtle py-3 last:border-0 md:flex-row md:items-end">
      <div className="min-w-0 flex-1 space-y-2">
        <Label htmlFor={`location-name-${location.id}`} className="text-xs text-muted-foreground">Nombre de ubicación</Label>
        <Input
          aria-label={`Nombre de ubicación ${location.name}`}
          id={`location-name-${location.id}`}
          className="min-w-0 flex-1"
          disabled={pending}
          onChange={(event) => setName(event.target.value)}
          value={name}
        />
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2 md:shrink-0">
        <Badge variant={location.isActive ? "secondary" : "outline"}>
          {location.isActive ? "Activa" : "Inactiva"}
        </Badge>
        {dirty ? (
          <Button
            aria-label={`Guardar ubicación ${location.name}`}
            className="min-h-11 xl:min-h-8"
            disabled={pending || !name.trim()}
            onClick={() =>
              startTransition(async () => {
                const result = await updateCustomerLocation({
                  locationId: location.id,
                  customerId,
                  name,
                });
                if (result.success) {
                  router.refresh();
                  toast.success("Ubicación actualizada");
                } else toast.error("No fue posible actualizar la ubicación");
              })
            }
            size="sm"
            variant="ghost"
          >
            Guardar
          </Button>
        ) : null}
        <Button
          aria-label={`${location.isActive ? "Desactivar" : "Activar"} ubicación ${location.name}`}
          className="min-h-11 xl:min-h-8"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const result = await setCustomerLocationStatus({
                locationId: location.id,
                isActive: !location.isActive,
              });
              if (result.success) {
                router.refresh();
                toast.success(
                  location.isActive
                    ? "Ubicación desactivada"
                    : "Ubicación activada",
                );
              } else toast.error("No fue posible actualizar la ubicación");
            })
          }
          size="sm"
          variant="ghost"
        >
          {location.isActive ? "Desactivar" : "Activar"}
        </Button>
      </div>
    </div>
  );
}

function CustomerCatalog({
  customers = [],
}: Pick<AdministrationModel, "customers">) {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);
  return (
    <section className="min-w-0">
      <header className="flex min-w-0 flex-col gap-3 border-b border-border pb-4 md:flex-row md:items-start md:justify-between">
        <div>
          <h2 className="text-sm font-semibold">Clientes</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Catálogo usado para asociar actividades.
          </p>
        </div>
        <CustomerSheet />
      </header>
      <div className="pt-1">
        {customers.length ? (
          <div className="divide-y divide-border-subtle">
            {customers.map((customer) => (
              <div
                className="min-w-0 py-4"
                key={customer.id}
              >
                <div className="flex min-w-0 flex-col gap-2 md:flex-row md:items-start md:justify-between">
                  <div className="min-w-0">
                    <p className="wrap-break-word font-medium">
                      {normalizeCustomerDisplayName(customer.name)}
                    </p>
                    <div className="mt-1 flex min-w-0 flex-wrap items-center gap-2">
                      <span className="wrap-break-word text-xs text-muted-foreground">{customer.code || "Sin código"}</span>
                      <Badge variant="outline" className={customer.isActive ? "status-success" : undefined}>
                        {customer.isActive ? "Activo" : "Inactivo"}
                      </Badge>
                    </div>
                  </div>
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <CustomerSheet customer={customer} />
                    <Button
                      className="min-h-11 xl:min-h-0"
                      disabled={pendingId === customer.id}
                      onClick={() => {
                        setPendingId(customer.id);
                        void setCustomerStatus({
                          customerId: customer.id,
                          isActive: !customer.isActive,
                        })
                          .then((result) => {
                            setPendingId(null);
                            if (result.success) {
                              toast.success(
                                customer.isActive
                                  ? "Cliente desactivado"
                                  : "Cliente activado",
                              );
                              router.refresh();
                            } else
                              toast.error(
                                "No fue posible actualizar el cliente",
                              );
                          })
                          .catch(() => {
                            setPendingId(null);
                            toast.error("No fue posible actualizar el cliente");
                          });
                      }}
                      size="sm"
                      variant="ghost"
                    >
                      {customer.isActive ? "Desactivar" : "Activar"}
                    </Button>
                    <CustomerDeleteButton customer={customer} />
                  </div>
                </div>
                <CustomerLocationsEditor customer={customer} />
              </div>
            ))}
          </div>
        ) : (
          <Alert>
            <Building2Icon />
            <AlertTitle>No hay clientes</AlertTitle>
            <AlertDescription>
              Crea el primer cliente para asociarlo a nuevas actividades.
            </AlertDescription>
          </Alert>
        )}
      </div>
    </section>
  );
}

function CreateRoleSheet({ actorPriority }: { actorPriority: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState("");
  const [roleName, setRoleName] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState("");
  const [pending, startTransition] = useTransition();

  return (
    <>
      <Button
        className="min-h-11 w-full xl:min-h-0 md:w-auto"
        onClick={() => setOpen(true)}
      >
        <PlusIcon /> Nuevo rol
      </Button>
      <ResponsiveSheet
        description="Crea un rol adicional por debajo de tu nivel de privilegio."
        mobileMode="fullscreen"
        onOpenChange={setOpen}
        open={open}
        title="Nuevo rol"
      >
        <form
          className="mx-auto flex min-h-0 w-full min-w-0 max-w-2xl flex-1 flex-col gap-4 overflow-x-hidden overflow-y-auto px-4 py-4 md:px-6"
          onSubmit={(event) => {
            event.preventDefault();
            startTransition(async () => {
              const result = await createRole({
                key,
                name: roleName,
                description,
                priority: Number(priority ?? 0),
              });
              if (result.success) {
                toast.success("Rol creado y auditado");
                router.refresh();
                setKey("");
                setRoleName("");
                setDescription("");
                setPriority("");
                setOpen(false);
              } else
                toast.error(
                  result.errorCode === "FORBIDDEN"
                    ? "La prioridad excede tu nivel"
                    : "No fue posible crear el rol",
                );
            });
          }}
        >
          <FormSection
            density="compact"
            surface="plain"
            description="La clave es estable; el nombre y descripción se muestran en la interfaz."
            title="Identidad del rol"
          >
            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="role-key">Clave</Label>
                <Input
                  id="role-key"
                  name="key"
                  onChange={(event) => setKey(event.target.value)}
                  placeholder="Ej. SUPERVISOR_CAMPO"
                  required
                  value={key}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="role-name">Nombre</Label>
                <Input
                  id="role-name"
                  name="name"
                  onChange={(event) => setRoleName(event.target.value)}
                  placeholder="Ej. Supervisor de campo"
                  required
                  value={roleName}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="role-description">Descripción</Label>
              <Textarea
                id="role-description"
                name="description"
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Ej. Supervisa la ejecución regional sin administrar el catálogo."
                value={description}
              />
            </div>
          </FormSection>
          <FormSection density="compact" surface="plain" title="Nivel de acceso" description="La prioridad determina qué roles puede administrar este perfil.">
            <div className="max-w-xs space-y-2">
              <Label htmlFor="role-priority">Prioridad</Label>
              <Input
                id="role-priority"
                max={Math.max(actorPriority - 1, 1)}
                min={1}
                name="priority"
                onChange={(event) => setPriority(event.target.value)}
                placeholder={`Ej. ${Math.max(actorPriority - 50, 1)}`}
                required
                type="number"
                value={priority}
              />
              <p className="text-xs text-muted-foreground">
                Debe ser menor que {actorPriority}.
              </p>
            </div>
          </FormSection>
          <FormActions>
            <Button onClick={() => setOpen(false)} type="button" variant="outline">Cancelar</Button>
            <Button
              disabled={
                pending ||
                !key.trim() ||
                !roleName.trim() ||
                !priority ||
                Number(priority) < 1 ||
                Number(priority) >= actorPriority
              }
              type="submit"
            >
              {pending ? "Creando…" : "Crear rol"}
            </Button>
          </FormActions>
        </form>
      </ResponsiveSheet>
    </>
  );
}

function PermissionMatrix({ model }: { model: AdministrationModel }) {
  const router = useRouter();
  const permissions = useMemo(
    () => model.permissions ?? [],
    [model.permissions],
  );
  const [mobileRoleId, setMobileRoleId] = useState(model.roles[0]?.id ?? "");
  const [confirmation, setConfirmation] =
    useState<PermissionConfirmation | null>(null);
  const [savingChange, setSavingChange] =
    useState<PermissionConfirmation | null>(null);
  const [pending, startTransition] = useTransition();
  const grouped = useMemo(
    () =>
      permissions.reduce((groups, permission) => {
        const group = groups.get(permission.category) ?? [];
        group.push(permission);
        groups.set(permission.category, group);
        return groups;
      }, new Map<string, typeof permissions>()),
    [permissions],
  );
  const mobileRole =
    model.roles.find((role) => role.id === mobileRoleId) ?? model.roles[0];
  const canEditRole = (role: AdministrationModel["roles"][number]) =>
    !role.isSystem && (role.priority ?? 0) < (model.actorPriority ?? 0);

  function requestToggle(
    role: AdministrationModel["roles"][number],
    permission: NonNullable<AdministrationModel["permissions"]>[number],
    enabled: boolean,
  ) {
    setConfirmation({
      roleId: role.id,
      roleName: role.name ?? role.key,
      permissionId: permission.id,
      permissionLabel: permission.label,
      enabled,
    });
  }

  function commitToggle() {
    if (!confirmation) return;
    const input = confirmation;
    setSavingChange(input);
    setConfirmation(null);
    startTransition(async () => {
      const result: AuthorizationActionResult = await setRolePermission({
        roleId: input.roleId,
        permissionId: input.permissionId,
        enabled: input.enabled,
      });
      if (result.success) {
        toast.success("Matriz actualizada y auditada");
        router.refresh();
      } else
        toast.error(
          result.errorCode === "FORBIDDEN"
            ? "No puedes conceder un permiso que no posees"
            : "No fue posible actualizar la matriz",
        );
    });
  }

  if (!model.roles.length || !permissions.length) {
    return (
      <Alert>
        <ShieldCheckIcon />
        <AlertTitle>Matriz no disponible</AlertTitle>
        <AlertDescription>
          No hay roles o permisos disponibles. Revisa la configuración de acceso.
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <>
      <div className="max-w-4xl space-y-4">
        <div className="grid min-w-0 gap-3 border-b border-border pb-4 md:grid-cols-[minmax(0,20rem)_1fr] md:items-end">
          <div className="min-w-0 space-y-2">
            <Label htmlFor="matrix-role">Rol visible</Label>
            <Select
              onValueChange={(value) => setMobileRoleId(value ?? "")}
              value={mobileRole?.id}
            >
              <SelectTrigger id="matrix-role" className="min-h-11 w-full xl:min-h-9" aria-label="Rol de la matriz">
                <SelectValue>{mobileRole?.name ?? mobileRole?.key}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {model.roles.map((role) => (
                  <SelectItem key={role.id} value={role.id}>
                    {role.name ?? role.key}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {mobileRole ? (
            <div className="min-w-0 space-y-1 text-xs text-muted-foreground">
              <p>
                {canEditRole(mobileRole)
                  ? "Los cambios requieren confirmación."
                  : mobileRole.isSystem
                    ? "Rol de sistema · solo lectura"
                    : "Prioridad protegida · solo lectura"}
              </p>
              <p>{permissions.filter((permission) => mobileRole.permissionIds?.includes(permission.id)).length} de {permissions.length} permisos permitidos</p>
              {mobileRole.description ? <p className="wrap-break-word">{mobileRole.description}</p> : null}
            </div>
          ) : null}
        </div>
        {mobileRole
          ? [...grouped.entries()].map(([category, categoryPermissions]) => (
            <FormSection density="compact" surface="plain" key={category} title={category}>
              <div className="divide-y divide-border-subtle">
                {categoryPermissions.map((permission) => {
                  const enabled =
                    mobileRole.permissionIds?.includes(permission.id) ??
                    false;
                  const editable = canEditRole(mobileRole);
                  const change = confirmation ?? (pending ? savingChange : null);
                  const changing = change?.roleId === mobileRole.id && change.permissionId === permission.id;
                  const state = changing
                    ? `Cambio pendiente · ${change.enabled ? "Permitir" : "Retirar"}`
                    : `${enabled ? "Permitido" : "No permitido"}${editable ? "" : " · No editable"}`;
                  const controlId = `permission-${mobileRole.id}-${permission.id}`;
                  return (
                    <div
                      className="grid min-h-14 min-w-0 grid-cols-[minmax(0,1fr)_2.75rem] items-center gap-x-3 gap-y-1 py-2 md:grid-cols-[minmax(0,1fr)_auto_2.75rem] xl:min-h-11 xl:grid-cols-[minmax(0,1fr)_auto_2rem]"
                      key={permission.id}
                    >
                      <span className="min-w-0 flex-1 wrap-break-word text-sm font-medium">
                        {permission.label}
                      </span>
                      <span id={`${controlId}-state`} className="col-start-1 row-start-2 flex items-center gap-1.5 text-xs text-muted-foreground md:col-start-2 md:row-start-1">
                        {!editable ? <LockKeyholeIcon aria-hidden="true" className="size-3" /> : null}
                        {state}
                      </span>
                      <div className="col-start-2 row-span-2 row-start-1 grid size-11 place-items-center md:col-start-3 md:row-span-1 xl:size-8">
                        <Checkbox
                          aria-describedby={`${controlId}-state`}
                          aria-label={`${permission.label} para ${mobileRole.name ?? mobileRole.key}`}
                          checked={enabled}
                          className="size-4 after:-inset-3.5 xl:after:-inset-2"
                          disabled={pending || !editable}
                          id={controlId}
                          onCheckedChange={(checked) =>
                            requestToggle(
                              mobileRole,
                              permission,
                              Boolean(checked),
                            )
                          }
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </FormSection>
          ))
          : null}
      </div>

      <ConfirmActionDialog
        confirmLabel={
          confirmation?.enabled ? "Conceder permiso" : "Retirar permiso"
        }
        description={
          confirmation
            ? `${confirmation.enabled ? "Concederás" : "Retirarás"} “${confirmation.permissionLabel}” al rol ${confirmation.roleName}. El cambio afecta a todos sus usuarios.`
            : ""
        }
        destructive={confirmation ? !confirmation.enabled : false}
        onConfirm={commitToggle}
        onOpenChange={(open) => !open && setConfirmation(null)}
        open={Boolean(confirmation)}
        title="Confirmar cambio de permisos"
      />
    </>
  );
}

export function AdministrationPage({ model }: { model: AdministrationModel }) {
  const [section, setSection] = useState("catalog");

  return (
    <PageContainer>
      <PageHeader
        density="compact"
        description="Configura territorios y controla el acceso avanzado del equipo."
        title={administrationMessages.title}
      />

      <Tabs className="mt-5" onValueChange={setSection} value={section}>
        <OperationalToolbar
          context={
            <div className="w-full min-w-0">
              <div className="space-y-2 md:hidden">
                <Label htmlFor="administration-section">Sección</Label>
                <Select
                  onValueChange={(value) => setSection(value ?? "catalog")}
                  value={section}
                >
                  <SelectTrigger
                    aria-label="Sección de administración"
                    className="min-h-11 w-full"
                    id="administration-section"
                  >
                    <SelectValue>
                      {section === "catalog"
                        ? "Territorios"
                        : section === "customers"
                          ? "Clientes"
                          : "Roles y permisos"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="catalog">Territorios</SelectItem>
                    <SelectItem value="customers">Clientes</SelectItem>
                    <SelectItem value="permissions">Roles</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <TabsList
                className="hidden w-full md:flex md:w-fit"
                aria-label="Vistas de administración"
              >
                <TabsTrigger value="catalog">Territorios</TabsTrigger>
                <TabsTrigger value="customers">Clientes</TabsTrigger>
                <TabsTrigger aria-label="Roles y permisos" value="permissions">
                  Roles
                </TabsTrigger>
              </TabsList>
            </div>
          }
          label="Herramientas de administración"
        />

        <TabsContent className="mt-4 max-w-5xl space-y-4" value="catalog">
          <div className="flex w-full min-w-0 flex-col gap-2 md:flex-row md:flex-wrap md:items-center md:justify-end">
            <TeamSheet countries={model.countries} />
            <CountrySheet />
          </div>
          <section className="min-w-0">
            <header className="border-b border-border pb-4">
              <h2 className="text-sm font-semibold">{administrationMessages.countries.title}</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Territorios y equipos disponibles para la operación.
              </p>
            </header>
            <div className="pt-1">
              {model.countries.length ? (
                <div className="divide-y divide-border-subtle">
                  {model.countries.map((country) => (
                    <div
                      className="min-w-0 py-4"
                      key={country.id}
                    >
                      <div className="flex min-w-0 items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <Building2Icon
                            aria-hidden="true"
                            className="size-4 shrink-0 text-muted-foreground"
                          />
                          <div className="min-w-0">
                            <p className="wrap-break-word font-medium">
                              {country.name}
                            </p>
                            <p className="mono-code text-xs text-muted-foreground">
                              {country.code} · {country.teams.length} {country.teams.length === 1 ? "equipo" : "equipos"}
                            </p>
                          </div>
                        </div>
                        <CountryDeleteButton country={country} />
                      </div>
                      <div className="mt-3 divide-y divide-border-subtle border-t border-border-subtle md:ml-7">
                        {country.teams.length ? (
                          country.teams.map((team) => (
                            <div
                              className="flex min-w-0 flex-col gap-2 py-3 md:flex-row md:items-center md:justify-between"
                              key={team.id}
                            >
                              <p className="min-w-0 wrap-break-word text-sm">
                                {team.name}
                              </p>
                              <div className="flex min-w-0 flex-wrap items-center gap-2 md:shrink-0">
                                <TeamSheet
                                  countries={model.countries}
                                  team={{ ...team, countryId: country.id }}
                                />
                                <TeamDeleteButton team={team} />
                              </div>
                            </div>
                          ))
                        ) : (
                          <p className="py-2 text-xs text-muted-foreground">
                            Sin equipos
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <Alert>
                  <Building2Icon />
                  <AlertTitle>
                    {administrationMessages.countries.empty}
                  </AlertTitle>
                  <AlertDescription>
                    Crea el primer país para habilitar equipos y actividades.
                  </AlertDescription>
                </Alert>
              )}
            </div>
          </section>
        </TabsContent>

        <TabsContent className="mt-4 max-w-5xl" value="customers">
          <CustomerCatalog customers={model.customers ?? []} />
        </TabsContent>

        <TabsContent className="mt-4 max-w-4xl space-y-4" value="permissions">
          <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
            <div>
              <h2 className="font-display text-base font-semibold">
                Permisos por rol
              </h2>
              <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                Selecciona un rol y revisa sus capacidades. Cada cambio requiere
                confirmación porque afecta a todos sus usuarios.
              </p>
            </div>
            <CreateRoleSheet actorPriority={model.actorPriority ?? 0} />
          </div>
          <PermissionMatrix model={model} />
        </TabsContent>
      </Tabs>
    </PageContainer>
  );
}
