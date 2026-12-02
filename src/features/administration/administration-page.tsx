"use client";

import { useIsMobile } from "@/hooks/use-mobile";

import { useClientReady } from "@/hooks/use-client-ready";

import { PagedCollection } from "@/components/product/paged-collection";
import { collectionHref, useCollectionSearch } from "@/hooks/use-collection-search";
import { CollectionPagination } from "@/components/product/collection-pagination";
import { useMemo, useState, useTransition, type FormEvent } from "react";
import {
  Building2Icon,
  EllipsisIcon,
  ChevronDownIcon,
  LockKeyholeIcon,
  LoaderCircleIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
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
  listCustomerLocations,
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
  FilterBar,
  PageContainer,
} from "@/components/product/page";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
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
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Textarea } from "@/components/ui/textarea";
import { normalizeCustomerDisplayName } from "@/lib/presentation/formatters";
import { administrationMessages } from "@/messages/common";
import { countryInputSchema, customerInputSchema, roleCreateInputSchema, teamInputSchema } from "@/lib/validations/administration";

type CustomerDirectory = {
  page: number;
  pageSize: number;
  query: string;
  status: "active" | "inactive" | "all";
  total: number;
  overallTotal: number;
};

export type AdministrationModel = {
  customerDirectory?: CustomerDirectory;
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
    locationCount?: number;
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

function useCatalogValidation() {
  const [errors, setErrors] = useState<Record<string, string>>({});
  return {
    errors,
    clear(field: string) {
      setErrors((current) => ({ ...current, [field]: "" }));
    },
    attributes(field: string, id: string) {
      return { "aria-invalid": Boolean(errors[field]), "aria-describedby": errors[field] ? `${id}-error` : undefined };
    },
    validate(
      result: { success: true } | { success: false; error: { issues: { path: PropertyKey[] }[] } },
      fields: Record<string, { id: string; message: string }>,
    ) {
      if (result.success) { setErrors({}); return true; }
      const invalid = result.error.issues.map((issue) => String(issue.path[0]));
      setErrors(Object.fromEntries(invalid.map((field) => [field, fields[field]?.message ?? "Revisa este dato."])));
      const first = fields[invalid[0]];
      if (first) document.getElementById(first.id)?.focus();
      return false;
    },
  };
}

function CatalogFieldError({ id, message }: { id: string; message?: string }) {
  return message ? <p id={`${id}-error`} className="text-xs text-destructive" role="alert">{message}</p> : null;
}

function CountrySheet() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [pending, startTransition] = useTransition();
  const validation = useCatalogValidation();

  return (
    <>
      <Button className="min-h-11 px-3" onClick={() => setOpen(true)}>
        <PlusIcon /> {administrationMessages.countries.add}
      </Button>
      <ResponsiveSheet
        description="Añade un territorio disponible para equipos y actividades."
        presentation="compact"
        onOpenChange={setOpen}
        open={open}
        title={administrationMessages.forms.createCountry}
      >
        <form
          className="mx-auto flex min-h-0 w-full min-w-0 max-w-2xl flex-1 flex-col gap-4 overflow-x-hidden overflow-y-auto px-4 py-4 md:px-6"
          onSubmit={(event) => {
            event.preventDefault();
            if (!validation.validate(countryInputSchema.safeParse({ code, name }), {
              code: { id: "country-code", message: "Usa un código de 2 o 3 letras." },
              name: { id: "country-name", message: "El nombre debe tener entre 2 y 80 caracteres." },
            })) return;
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
            <div className="grid min-w-0 gap-4 sm:grid-cols-[6rem_minmax(0,1fr)]">
              <div className="space-y-2">
                <Label htmlFor="country-code">
                  {administrationMessages.forms.code}
                </Label>
                <Input
                  {...validation.attributes("code", "country-code")}
                  id="country-code"
                  maxLength={3}
                  name="code"
                  onChange={(event) => { setCode(event.target.value); validation.clear("code"); }}
                  autoCapitalize="characters"
                  placeholder="Ej. PA"
                  required
                  value={code}
                />
                <CatalogFieldError id="country-code" message={validation.errors.code} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="country-name">
                  {administrationMessages.forms.name}
                </Label>
                <Input
                  {...validation.attributes("name", "country-name")}
                  id="country-name"
                  name="name"
                  onChange={(event) => { setName(event.target.value); validation.clear("name"); }}
                  placeholder="Ej. Panamá"
                  required
                  value={name}
                />
                <CatalogFieldError id="country-name" message={validation.errors.name} />
              </div>
            </div>
          </FormSection>
          <FormActions>
            <Button onClick={() => setOpen(false)} type="button" variant="outline">Cancelar</Button>
            <Button
              disabled={pending || !code.trim() || !name.trim()}
              type="submit"
            >
              {pending ? <><LoaderCircleIcon aria-hidden="true" className="animate-spin" /> Guardando…</> : administrationMessages.forms.save}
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
  countryContext,
}: Pick<AdministrationModel, "countries"> & {
  team?: { id: string; name: string; countryId: string };
  countryContext?: { id: string; name: string };
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(team?.name ?? "");
  const [countryId, setCountryId] = useState(
    team?.countryId ?? countryContext?.id ?? countries[0]?.id ?? "",
  );
  const [pending, startTransition] = useTransition();
  const validation = useCatalogValidation();
  if (!countries.length) return null;

  const isEditing = Boolean(team);
  const formKey = team?.id ?? countryContext?.id ?? "new";

  return (
    <>
      <Button
        aria-label={
          isEditing
            ? `Editar equipo ${team?.name}`
            : countryContext ? `Agregar equipo en ${countryContext.name}` : administrationMessages.countries.addTeam
        }
        className={isEditing ? "size-11 md:size-9" : "min-h-11 px-2 md:min-h-9"}
        onClick={() => setOpen(true)}
        size={isEditing ? "icon-sm" : "sm"}
        variant="ghost"
      >
        {isEditing ? <PencilIcon /> : <PlusIcon />}
        {isEditing ? null : countryContext ? "Agregar equipo" : administrationMessages.countries.addTeam}
      </Button>
      <ResponsiveSheet
        presentation="compact"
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
            if (!validation.validate(teamInputSchema.safeParse({ countryId, name }), {
                countryId: { id: `team-country-${formKey}`, message: "Selecciona un país." },
                name: { id: `team-name-${formKey}`, message: "El nombre debe tener entre 2 y 120 caracteres." }
            })) return;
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
                  onValueChange={(value) => { setCountryId(value ?? ""); validation.clear("countryId"); }}
                  value={countryId}
                >
                  <SelectTrigger
                    aria-label={administrationMessages.forms.country}
                    className="w-full"
                    {...validation.attributes("countryId", `team-country-${formKey}`)}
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
                <CatalogFieldError id={`team-country-${formKey}`} message={validation.errors.countryId} />
              </div>
              <div className="space-y-2">
                <Label htmlFor={`team-name-${formKey}`}>
                  {administrationMessages.forms.team}
                </Label>
                <Input
                  {...validation.attributes("name", `team-name-${formKey}`)}
                  id={`team-name-${formKey}`}
                  name="name"
                  onChange={(event) => { setName(event.target.value); validation.clear("name"); }}
                  placeholder="Ej. Soporte Técnico Panamá"
                  required
                  value={name}
                />
                <CatalogFieldError id={`team-name-${formKey}`} message={validation.errors.name} />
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
                ? <><LoaderCircleIcon aria-hidden="true" className="animate-spin" /> Guardando…</>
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
      <Tooltip>
        <TooltipTrigger render={<Button
        aria-label={`Eliminar equipo ${team.name}`}
        className="size-11 md:size-9"
        disabled={pending}
        onClick={() => setOpen(true)}
        size="sm"
        variant="ghost" />}><Trash2Icon aria-hidden="true" /></TooltipTrigger>
        <TooltipContent>Eliminar equipo</TooltipContent>
      </Tooltip>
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
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button aria-label={`Acciones de ${country.name}`} disabled={pending} size="icon-sm" variant="ghost" />}>
          <EllipsisIcon aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem aria-label={`Eliminar país ${country.name}`} className="min-h-11 text-destructive" onClick={() => setOpen(true)}>
            <Trash2Icon aria-hidden="true" /> Eliminar país
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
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
  customer, onSaved,
}: {
  customer?: NonNullable<AdministrationModel["customers"]>[number];
  onSaved?: (name: string) => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(customer?.name ?? "");
  const [code, setCode] = useState(customer?.code ?? "");
  const [pending, startTransition] = useTransition();
  const validation = useCatalogValidation();

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validation.validate(customerInputSchema.safeParse({ name, code }), {
      name: { id: `customer-name-${customer?.id ?? "new"}`, message: "El nombre debe tener entre 2 y 160 caracteres." },
      code: { id: `customer-code-${customer?.id ?? "new"}`, message: "El código admite hasta 40 caracteres." }
    })) return;
    startTransition(async () => {
      const result = customer
        ? await updateCustomer({ customerId: customer.id, name, code })
        : await createCustomer({ name, code });
      if (result.success) {
        toast.success(customer ? "Cliente actualizado" : "Cliente creado");
        onSaved?.(name.trim());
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
            : "min-h-11 shrink-0 px-3 xl:min-h-9"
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
        presentation="compact"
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
                  {...validation.attributes("name", `customer-name-${customer?.id ?? "new"}`)}
                  id={`customer-name-${customer?.id ?? "new"}`}
                  onChange={(event) => { setName(event.target.value); validation.clear("name"); }}
                  placeholder="Ej. Cliente industrial"
                  required
                  value={name}
                />
                <CatalogFieldError id={`customer-name-${customer?.id ?? "new"}`} message={validation.errors.name} />
              </div>
              <div className="space-y-2">
                <Label htmlFor={`customer-code-${customer?.id ?? "new"}`}>
                  Código (opcional)
                </Label>
                <Input
                  {...validation.attributes("code", `customer-code-${customer?.id ?? "new"}`)}
                  id={`customer-code-${customer?.id ?? "new"}`}
                  onChange={(event) => { setCode(event.target.value); validation.clear("code"); }}
                  placeholder="Ej. CLI-001"
                  value={code}
                />
                <CatalogFieldError id={`customer-code-${customer?.id ?? "new"}`} message={validation.errors.code} />
              </div>
            </div>
          </FormSection>
          <FormActions>
            <Button onClick={() => setOpen(false)} type="button" variant="outline">Cancelar</Button>
            <Button disabled={pending || !name.trim()} type="submit">
              {pending ? <><LoaderCircleIcon aria-hidden="true" className="animate-spin" /> Guardando…</> : "Guardar cliente"}
            </Button>
          </FormActions>
        </form>
      </ResponsiveSheet>
    </>
  );
}

function CustomerActions({
  customer,
}: {
  customer: NonNullable<AdministrationModel["customers"]>[number];
}) {
  const router = useRouter();
  const mobile = useIsMobile();
  const [actionsOpen, setActionsOpen] = useState(false);
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [statusPending, setStatusPending] = useState(false);

  async function toggleStatus() {
    setStatusPending(true);
    try {
      const result = await setCustomerStatus({ customerId: customer.id, isActive: !customer.isActive });
      if (result.success) {
        toast.success(customer.isActive ? "Cliente desactivado" : "Cliente activado");
        router.refresh();
      } else toast.error("No fue posible actualizar el cliente");
    } catch {
      toast.error("No fue posible actualizar el cliente");
    } finally {
      setStatusPending(false);
    }
  }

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
      {mobile ? <>
        <Button type="button" size="sm" variant="ghost" className="min-h-11 gap-1.5" disabled={pending || statusPending} onClick={() => setActionsOpen(true)} aria-label={`Más acciones de ${normalizeCustomerDisplayName(customer.name)}`}>
          {statusPending ? <LoaderCircleIcon aria-hidden="true" className="size-4 animate-spin" /> : <EllipsisIcon aria-hidden="true" className="size-4" />} Más
        </Button>
        <ResponsiveSheet presentation="compact" title={`Acciones de ${normalizeCustomerDisplayName(customer.name)}`} open={actionsOpen} onOpenChange={setActionsOpen}>
          <div className="grid gap-2 p-4">
            <Button variant="outline" onClick={() => { setActionsOpen(false); void toggleStatus(); }}>{customer.isActive ? "Desactivar cliente" : "Activar cliente"}</Button>
            <Button variant="destructive" onClick={() => { setActionsOpen(false); setOpen(true); }}><Trash2Icon aria-hidden="true" />Eliminar cliente</Button>
          </div>
        </ResponsiveSheet>
      </> : <DropdownMenu>
        <DropdownMenuTrigger render={<Button type="button" size="sm" variant="ghost" className="min-h-11 gap-1.5" disabled={pending || statusPending} aria-label={`Más acciones de ${normalizeCustomerDisplayName(customer.name)}`} />}>
          {statusPending ? <LoaderCircleIcon aria-hidden="true" className="size-4 animate-spin" /> : <EllipsisIcon aria-hidden="true" className="size-4" />}
          <span>Más</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44">
          <DropdownMenuItem onClick={() => void toggleStatus()} className="min-h-11">
            {customer.isActive ? "Desactivar cliente" : "Activar cliente"}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setOpen(true)} variant="destructive" className="min-h-11">
            <Trash2Icon aria-hidden="true" />Eliminar cliente
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>}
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
  const [locationPage, setLocationPage] = useState<Extract<Awaited<ReturnType<typeof listCustomerLocations>>, { success: true }> | null>(null);
  const [locationError, setLocationError] = useState(false);
  const serverPaged = customer.locationCount !== undefined;
  const locations = locationPage?.locations ?? customer.locations ?? [];
  const total = locationPage?.total ?? customer.locationCount ?? locations.length;
  const page = locationPage?.page ?? 1;
  const pageSize = locationPage?.pageSize ?? 20;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));

  async function loadPage(next: number) {
    setLocationError(false);
    try {
      const result = await listCustomerLocations(customer.id, next);
      if (result.success) { setLocationPage(result); return; }
    } catch {
      // The user can retry without losing the current page.
    }
    setLocationError(true);
  }

  function requestPage(next: number) {
    startTransition(() => loadPage(next));
  }

  function refreshPage() {
    if (serverPaged) requestPage(page);
    router.refresh();
  }

  const pagination = serverPaged && pageCount > 1 ? <CollectionPagination
    label="Páginas de ubicaciones" page={page} pageCount={pageCount} pageSize={pageSize} total={total}
    noun="ubicaciones" pending={pending} canNext={page < pageCount} onPrevious={() => requestPage(page - 1)}
    onNext={() => requestPage(page + 1)} onPage={requestPage} /> : null;

  function renderLocations(visible: readonly typeof locations[number][]) {
    return <div className="space-y-2 pb-1">
      {visible.map((location) => <CustomerLocationRow customerId={customer.id} key={location.id} location={location} onChanged={refreshPage} />)}
      {!visible.length && <p className="text-xs text-muted-foreground">Sin ubicaciones registradas.</p>}
    </div>;
  }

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
        if (serverPaged) await loadPage(page);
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
    <details className="group/locations mt-1 min-w-0 border-t border-border-subtle pt-1 lg:mt-0 lg:border-t-0 lg:pt-0">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium text-muted-foreground focus-visible:rounded-md focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        Ubicaciones ({total})
        <ChevronDownIcon aria-hidden="true" className="size-4 shrink-0 transition-transform group-open/locations:rotate-180" />
      </summary>
      {locationError && <p role="alert" className="text-sm text-destructive">
        No se pudieron cargar las ubicaciones. <Button type="button" variant="ghost" size="sm" onClick={() => requestPage(page)}>Reintentar</Button>
      </p>}
      {serverPaged ? <div aria-busy={pending}>{pagination}{renderLocations(locations)}{pagination}</div> :
        <PagedCollection items={locations} label="Páginas de ubicaciones" pageSize={20}>{renderLocations}</PagedCollection>}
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
  onChanged,
}: {
  customerId: string;
  onChanged: () => void;
  location: { id: string; name: string; isActive: boolean };
}) {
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
                  onChanged();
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
                onChanged();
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
  customerDirectory: directory,
}: Pick<AdministrationModel, "customers" | "customerDirectory">) {
  const [page, setPage] = useState(1);
  const [localStatus, setStatus] = useState<CustomerDirectory["status"]>("all");
  const status = directory?.status ?? localStatus;
  const href = (query: string, status: CustomerDirectory["status"], page = 1) =>
    collectionHref("/settings", { tab: "customers", q: query.trim(), status: status === "all" ? undefined : status, page: page > 1 ? page : undefined });
  const search = useCollectionSearch(directory?.query, (query) => href(query, status));
  const { query, setQuery, pending } = search;
  const ready = useClientReady();
  const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es");
  const matches = directory ? customers : customers.filter((customer) =>
    (status === "all" || customer.isActive === (status === "active")) &&
    normalize([customer.name, customer.code, ...(customer.locations ?? []).map((location) => location.name)].join(" ")).includes(normalize(query.trim())),
  );
  const total = directory?.total ?? matches.length;
  const overallTotal = directory?.overallTotal ?? customers.length;
  const pageSize = directory?.pageSize ?? 20;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = directory?.page ?? Math.min(page, pageCount);
  const visibleCustomers = directory ? matches : matches.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  function goToPage(page: number) {
    if (directory) search.navigate(href(query, status, page));
    else setPage(page);
  }

  function updateFilters(query: string, status: CustomerDirectory["status"]) {
    setQuery(query);
    if (directory) search.navigate(href(query, status));
    else { setStatus(status); setPage(1); }
  }

  const pagination = pageCount > 1 ? <CollectionPagination compact label="Páginas de clientes" page={currentPage} pageCount={pageCount} total={total} pageSize={pageSize} noun="clientes" pending={pending}
    canNext={currentPage < pageCount} onPrevious={() => goToPage(currentPage - 1)} onNext={() => goToPage(currentPage + 1)} onPage={goToPage} /> : null;
  return (
    <section aria-busy={pending} className="min-w-0">
      <header className="flex min-w-0 items-center justify-between gap-2 border-b border-border pb-2">
        <div>
          <h2 className="text-base font-semibold">Clientes</h2>
          <p className="text-xs tabular-nums text-muted-foreground">{new Intl.NumberFormat("es-ES", { useGrouping: true }).format(overallTotal)} en el catálogo</p>
        </div>
        <CustomerSheet onSaved={name => updateFilters(name, "all")} />
      </header>
      <div className="flex min-w-0 flex-wrap items-center gap-2 py-2">
        <div className="relative min-w-0 flex-1 basis-48">
          <SearchIcon aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input disabled={!ready} aria-label="Buscar clientes" type="search" className="pl-9" placeholder="Nombre, código o ubicación" maxLength={160} value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} />
        </div>
        <FilterBar activeCount={Number(status !== "all")} label="Filtros" title="Filtrar clientes" onReset={() => updateFilters(query, "all")} progressive triggerClassName="w-auto">
          <div className="grid gap-1.5">
            <Label htmlFor="customer-active-filter">Estado</Label>
            <Select items={{ all: "Todos los estados", active: "Activos", inactive: "Inactivos" }} value={status} onValueChange={(value) => updateFilters(query, value === "active" || value === "inactive" ? value : "all")}>
              <SelectTrigger aria-label="Estado de clientes" id="customer-active-filter" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos los estados</SelectItem>
                <SelectItem value="active">Activos</SelectItem>
                <SelectItem value="inactive">Inactivos</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </FilterBar>
        {query || status !== "all" ? <Button variant="ghost" onClick={() => updateFilters("", "all")} aria-label="Limpiar búsqueda y filtros">Limpiar</Button> : null}
      </div>
      {!pagination && (query || status !== "all") && <p className="pb-2 text-sm tabular-nums text-muted-foreground" role="status">{total} de {overallTotal} clientes</p>}
      {pagination}
      <div className="pt-1">
        {visibleCustomers.length ? (
          <div className="divide-y divide-border-subtle">
            {visibleCustomers.map((customer) => (
              <div
                className="min-w-0 space-y-1 py-2.5 lg:grid lg:grid-cols-[minmax(0,3fr)_minmax(13rem,2fr)] lg:items-start lg:gap-x-8 lg:space-y-0"
                key={customer.id}
              >
                <div className="flex min-w-0 items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="wrap-break-word font-medium">
                      {normalizeCustomerDisplayName(customer.name)}
                    </p>
                    <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-2">
                      {customer.code ? <span className="wrap-break-word text-xs text-muted-foreground">{customer.code}</span> : null}
                      <Badge variant="outline" className={customer.isActive ? "status-success" : undefined}>
                        {customer.isActive ? "Activo" : "Inactivo"}
                      </Badge>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <CustomerSheet customer={customer} onSaved={name => updateFilters(name, "all")} />
                    <CustomerActions customer={customer} />
                  </div>
                </div>
                <CustomerLocationsEditor customer={customer} />
              </div>
            ))}
          </div>
        ) : overallTotal ? (
          <p className="py-8 text-center text-sm text-muted-foreground">No hay clientes que coincidan con estos filtros.</p>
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
      {pagination}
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
  const validation = useCatalogValidation();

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
            if (!validation.validate(roleCreateInputSchema.safeParse({ key, name: roleName, description, priority: Number(priority) }), {
                key: { id: "role-key", message: "Usa entre 3 y 40 letras, números o guiones bajos; empieza con una letra." },
                name: { id: "role-name", message: "El nombre debe tener entre 2 y 80 caracteres." },
                description: { id: "role-description", message: "La descripción admite hasta 240 caracteres." },
                priority: { id: "role-priority", message: "Introduce un nivel entero entre 1 y 999, inferior al tuyo." }
            })) return;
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
                  {...validation.attributes("key", "role-key")}
                  id="role-key"
                  name="key"
                  onChange={(event) => { setKey(event.target.value); validation.clear("key"); }}
                  placeholder="Ej. SUPERVISOR_CAMPO"
                  required
                  value={key}
                />
                <CatalogFieldError id="role-key" message={validation.errors.key} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="role-name">Nombre</Label>
                <Input
                  {...validation.attributes("name", "role-name")}
                  id="role-name"
                  name="name"
                  onChange={(event) => { setRoleName(event.target.value); validation.clear("name"); }}
                  placeholder="Ej. Supervisor de campo"
                  required
                  value={roleName}
                />
                <CatalogFieldError id="role-name" message={validation.errors.name} />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="role-description">Descripción</Label>
              <Textarea
                {...validation.attributes("description", "role-description")}
                id="role-description"
                name="description"
                onChange={(event) => { setDescription(event.target.value); validation.clear("description"); }}
                placeholder="Ej. Supervisa la ejecución regional sin administrar el catálogo."
                value={description}
              />
              <CatalogFieldError id="role-description" message={validation.errors.description} />
            </div>
          </FormSection>
          <FormSection density="compact" surface="plain" title="Nivel de acceso" description="La prioridad determina qué roles puede administrar este perfil.">
            <div className="max-w-xs space-y-2">
              <Label htmlFor="role-priority">Prioridad</Label>
              <Input
                {...validation.attributes("priority", "role-priority")}
                id="role-priority"
                max={Math.max(actorPriority - 1, 1)}
                min={1}
                name="priority"
                onChange={(event) => { setPriority(event.target.value); validation.clear("priority"); }}
                placeholder={`Ej. ${Math.max(actorPriority - 50, 1)}`}
                required
                type="number"
                value={priority}
              />
              <CatalogFieldError id="role-priority" message={validation.errors.priority} />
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
              {pending ? <><LoaderCircleIcon aria-hidden="true" className="animate-spin" /> Creando…</> : "Crear rol"}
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
  const [permissionView, setPermissionView] = useState("all");
  const [permissionQuery, setPermissionQuery] = useState("");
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
  const visibleGroups = [...grouped.entries()].map(([category, items]) => [category,
    items.filter(({ id, label }) =>
      (permissionView === "all" || Boolean(mobileRole?.permissionIds?.includes(id)) === (permissionView === "allowed")) &&
      label.toLocaleLowerCase("es").includes(permissionQuery.trim().toLocaleLowerCase("es")),
    ),
  ] as const).filter(([, items]) => items.length);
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
      <div className="space-y-4">
        <div className="grid min-w-0 gap-3 border-b border-border-subtle pb-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,20rem)_minmax(0,14rem)_1fr] lg:items-end">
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
          <div className="min-w-0 space-y-2">
            <Label htmlFor="matrix-permission-view">Mostrar permisos</Label>
            <Select value={permissionView} onValueChange={(value) => setPermissionView(value ?? "all")} items={{ all: "Todos", allowed: "Permitidos", denied: "No permitidos" }}>
              <SelectTrigger id="matrix-permission-view" className="min-h-11 w-full xl:min-h-9"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos</SelectItem>
                <SelectItem value="allowed">Permitidos</SelectItem>
                <SelectItem value="denied">No permitidos</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {mobileRole ? (
            <div className="min-w-0 space-y-1 text-xs text-muted-foreground sm:col-span-2 lg:col-span-1">
              <p className="flex items-center gap-1.5">
                {!canEditRole(mobileRole) ? <LockKeyholeIcon aria-hidden="true" className="size-3" /> : null}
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
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 sm:max-w-sm">
            <SearchIcon aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input aria-label="Buscar permisos" className="min-h-11 pl-9 lg:min-h-9" onChange={(event) => setPermissionQuery(event.target.value)} placeholder="Buscar permiso" type="search" value={permissionQuery} />
          </div>
          {permissionQuery ? <Button onClick={() => setPermissionQuery("")} variant="ghost">Limpiar</Button> : null}
        </div>
        {!visibleGroups.length && <p className="py-5 text-sm text-muted-foreground" role="status">No hay permisos en este estado para el rol seleccionado.</p>}
        <div className="grid min-w-0 items-start gap-x-10 gap-y-5 xl:grid-cols-2">
        {mobileRole
          ? visibleGroups.map(([category, categoryPermissions]) => (
            <details className="group/permission min-w-0 border-b border-border-subtle pb-1" key={`${mobileRole.id}:${category}:${permissionQuery}:${permissionView}`} open>
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-md py-2 text-left text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
                <span>{category} <span className="ml-1 font-normal tabular-nums text-muted-foreground">{categoryPermissions.length}</span></span>
                <ChevronDownIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-open/permission:rotate-180" />
              </summary>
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
                    : enabled ? "Permitido" : "No permitido";
                  const controlId = `permission-${mobileRole.id}-${permission.id}`;
                  return (
                    <div
                      className="grid min-w-0 grid-cols-[minmax(0,1fr)_2.75rem] items-center gap-3 py-3"
                      key={permission.id}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="wrap-break-word text-sm font-medium">{permission.label}</p>
                        <p id={`${controlId}-state`} className="wrap-break-word text-xs text-muted-foreground">{state}{!editable ? <> <span className="sr-only">· No editable</span></> : null}</p>
                      </div>
                      <div className="grid size-11 place-items-center">
                        <Checkbox
                          aria-describedby={`${controlId}-state`}
                          aria-label={`${permission.label} para ${mobileRole.name ?? mobileRole.key}`}
                          checked={enabled}
                          className="size-4 after:-inset-3.5"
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
            </details>
          ))
          : null}
        </div>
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

export function AdministrationPage({ model, initialSection = "catalog" }: { model: AdministrationModel; initialSection?: string }) {
  const [section, setSection] = useState(initialSection);
  const [expandedCountry, setExpandedCountry] = useState<string | null>(model.countries[0]?.id ?? null);

  return (
    <PageContainer className="workspace-page w-full">
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <h1 className="page-heading-compact">Administración</h1>
        {section === "catalog" ? <CountrySheet /> : null}
      </header>

      <Tabs className="min-w-0 gap-3" onValueChange={setSection} value={section}>
        <div aria-label="Herramientas de administración" role="toolbar">
          <TabsList variant="line" className="w-full justify-start border-b p-0 md:justify-start" aria-label="Vistas de administración">
            <TabsTrigger className="min-h-11 rounded-none px-3 data-active:border-transparent after:bg-brand md:flex-none md:px-5" value="catalog">Territorios</TabsTrigger>
            <TabsTrigger className="min-h-11 rounded-none px-3 data-active:border-transparent after:bg-brand md:flex-none md:px-5" value="customers">Clientes</TabsTrigger>
            <TabsTrigger aria-label="Roles y permisos" className="min-h-11 rounded-none px-3 data-active:border-transparent after:bg-brand md:flex-none md:px-5" value="permissions">Roles</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent className="space-y-3" value="catalog">
          <h2 className="flex items-baseline justify-between pt-2 text-base font-semibold">
            Países y equipos
            <span className="text-xs font-normal text-muted-foreground">{model.countries.length} {model.countries.length === 1 ? "país" : "países"}</span>
          </h2>
          {model.countries.length ? (
            <PagedCollection items={model.countries} label="Páginas de países" pageSize={20}>{countries => <div className="grid min-w-0 items-start gap-x-8 xl:grid-cols-2">
              {countries.map((country) => (
                <section className="min-w-0 border-t border-border" aria-label={country.name} key={country.id}>
                  <div className="flex items-center gap-1">
                  <h3 className="min-w-0 flex-1">
                    <Button type="button" variant="ghost" className="h-auto min-h-16 w-full items-center justify-start gap-3 rounded-sm px-1 text-left whitespace-normal aria-expanded:bg-transparent hover:bg-muted/40" aria-expanded={expandedCountry === country.id} aria-controls={`teams-${country.id}`} onClick={() => setExpandedCountry(expandedCountry === country.id ? null : country.id)}>
                      <span className="grid size-9 shrink-0 place-items-center rounded-md bg-muted font-mono text-xs font-semibold">{country.code}</span>
                      <span className="min-w-0 flex-1 wrap-anywhere font-semibold">{country.name}</span>
                      <span className="text-xs font-normal text-muted-foreground">{country.teams.length} {country.teams.length === 1 ? "equipo" : "equipos"}</span>
                      <ChevronDownIcon aria-hidden="true" className={expandedCountry === country.id ? "size-4 rotate-180" : "size-4"} />
                    </Button>
                  </h3>
                  <CountryDeleteButton country={country} />
                  </div>
                  <div id={`teams-${country.id}`} hidden={expandedCountry !== country.id} className="mb-3 ml-5 border-l border-border pl-4">
                  {country.teams.length ? (
                    <PagedCollection items={country.teams} label={`Páginas de equipos de ${country.name}`} pageSize={20}>{teams => <ul className="divide-y divide-border-subtle">
                      {teams.map((team) => (
                        <li className="flex min-w-0 items-center gap-2 py-1.5" key={team.id}>
                          <p className="min-w-0 flex-1 wrap-anywhere text-sm">{team.name}</p>
                          <TeamSheet countries={model.countries} team={{ ...team, countryId: country.id }} />
                          <TeamDeleteButton team={team} />
                        </li>
                      ))}
                    </ul>}</PagedCollection>
                  ) : <p className="py-3 text-xs text-muted-foreground">Sin equipos</p>}
                  <TeamSheet countries={model.countries} countryContext={country} />
                  </div>
                </section>
              ))}
            </div>}</PagedCollection>
          ) : (
            <Alert>
              <Building2Icon aria-hidden="true" />
              <AlertTitle>{administrationMessages.countries.empty}</AlertTitle>
              <AlertDescription>Crea el primer país para habilitar equipos y actividades.</AlertDescription>
            </Alert>
          )}
        </TabsContent>

        <TabsContent className="mt-4" value="customers">
          <CustomerCatalog customers={model.customers} customerDirectory={model.customerDirectory} />
        </TabsContent>

        <TabsContent className="mt-4 space-y-4" value="permissions">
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
