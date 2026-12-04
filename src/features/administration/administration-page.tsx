"use client";

import { useIsMobile } from "@/hooks/use-mobile";

import { useClientReady } from "@/hooks/use-client-ready";

import { PagedCollection } from "@/components/product/paged-collection";
import {
  collectionHref,
  useCollectionSearch,
} from "@/hooks/use-collection-search";
import { CollectionPagination } from "@/components/product/collection-pagination";
import {
  useMemo,
  useState,
  useTransition,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  Building2Icon,
  EllipsisIcon,
  ChevronDownIcon,
  LockKeyholeIcon,
  LoaderCircleIcon,
  PencilIcon,
  PlusIcon,
  ShieldCheckIcon,
  Trash2Icon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";

import {
  createCustomer,
  createCustomerLocation,
  deleteCustomer,
  listCustomerLocations,
  setCustomerStatus,
  setCustomerLocationStatus,
  updateCustomer,
  updateCustomerLocation,
} from "@/app/actions/administration";
import {
  createRole,
  updateRole,
  setRolePermission,
  type AuthorizationActionResult,
} from "@/app/actions/authorization";
import {
  ConfirmActionDialog,
  FormActions,
  ResponsiveSheet,
} from "@/components/product/forms";
import { FilterBar, PageContainer } from "@/components/product/page";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SearchInput } from "@/components/product/search-input";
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
import {
  customerInputSchema,
  roleCreateInputSchema,
} from "@/lib/validations/administration";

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
    userCount?: number;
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
      return {
        "aria-invalid": Boolean(errors[field]),
        "aria-describedby": errors[field] ? `${id}-error` : undefined,
      };
    },
    validate(
      result:
        | { success: true }
        | { success: false; error: { issues: { path: PropertyKey[] }[] } },
      fields: Record<string, { id: string; message: string }>,
    ) {
      if (result.success) {
        setErrors({});
        return true;
      }
      const invalid = result.error.issues.map((issue) => String(issue.path[0]));
      setErrors(
        Object.fromEntries(
          invalid.map((field) => [
            field,
            fields[field]?.message ?? "Revisa este dato.",
          ]),
        ),
      );
      const first = fields[invalid[0]];
      if (first) document.getElementById(first.id)?.focus();
      return false;
    },
  };
}

function CatalogFieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <p id={`${id}-error`} className="text-xs text-destructive" role="alert">
      {message}
    </p>
  ) : null;
}

function CustomerSheet({
  customer,
  onSaved,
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
    if (
      !validation.validate(customerInputSchema.safeParse({ name, code }), {
        name: {
          id: `customer-name-${customer?.id ?? "new"}`,
          message: "El nombre debe tener entre 2 y 160 caracteres.",
        },
        code: {
          id: `customer-code-${customer?.id ?? "new"}`,
          message: "El código admite hasta 40 caracteres.",
        },
      })
    )
      return;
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
          customer ? "min-h-11 xl:min-h-0" : "min-h-11 shrink-0 px-3 xl:min-h-9"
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
        description="Los clientes activos aparecen al agendar una tarea."
        presentation="compact"
        onOpenChange={setOpen}
        open={open}
        title={customer ? "Editar cliente" : "Nuevo cliente"}
      >
        <form
          className="mx-auto flex min-h-0 w-full min-w-0 max-w-2xl flex-1 flex-col gap-4 overflow-x-hidden overflow-y-auto px-4 py-4 md:px-6"
          onSubmit={save}
        >
          <div className="grid min-w-0 gap-3 min-[420px]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <div className="space-y-2">
              <Label htmlFor={`customer-name-${customer?.id ?? "new"}`}>
                Nombre
              </Label>
              <Input
                {...validation.attributes(
                  "name",
                  `customer-name-${customer?.id ?? "new"}`,
                )}
                id={`customer-name-${customer?.id ?? "new"}`}
                onChange={(event) => {
                  setName(event.target.value);
                  validation.clear("name");
                }}
                placeholder="Ej. Cliente industrial"
                required
                value={name}
              />
              <CatalogFieldError
                id={`customer-name-${customer?.id ?? "new"}`}
                message={validation.errors.name}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`customer-code-${customer?.id ?? "new"}`}>
                Código (opcional)
              </Label>
              <Input
                {...validation.attributes(
                  "code",
                  `customer-code-${customer?.id ?? "new"}`,
                )}
                id={`customer-code-${customer?.id ?? "new"}`}
                onChange={(event) => {
                  setCode(event.target.value);
                  validation.clear("code");
                }}
                placeholder="Ej. CLI-001"
                value={code}
              />
              <CatalogFieldError
                id={`customer-code-${customer?.id ?? "new"}`}
                message={validation.errors.code}
              />
            </div>
          </div>
          <FormActions>
            <Button
              onClick={() => setOpen(false)}
              type="button"
              variant="outline"
            >
              Cancelar
            </Button>
            <Button disabled={pending || !name.trim()} type="submit">
              {pending ? (
                <>
                  <LoaderCircleIcon
                    aria-hidden="true"
                    className="animate-spin"
                  />{" "}
                  Guardando…
                </>
              ) : (
                "Guardar cliente"
              )}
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
      const result = await setCustomerStatus({
        customerId: customer.id,
        isActive: !customer.isActive,
      });
      if (result.success) {
        toast.success(
          customer.isActive ? "Cliente desactivado" : "Cliente activado",
        );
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
      {mobile ? (
        <>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="min-h-11 gap-1.5"
            disabled={pending || statusPending}
            onClick={() => setActionsOpen(true)}
            aria-label={`Más acciones de ${normalizeCustomerDisplayName(customer.name)}`}
          >
            {statusPending ? (
              <LoaderCircleIcon
                aria-hidden="true"
                className="size-4 animate-spin"
              />
            ) : (
              <EllipsisIcon aria-hidden="true" className="size-4" />
            )}{" "}
            Más
          </Button>
          <ResponsiveSheet
            presentation="compact"
            title={`Acciones de ${normalizeCustomerDisplayName(customer.name)}`}
            open={actionsOpen}
            onOpenChange={setActionsOpen}
          >
            <div className="grid gap-2 p-4">
              <Button
                variant="outline"
                onClick={() => {
                  setActionsOpen(false);
                  void toggleStatus();
                }}
              >
                {customer.isActive ? "Desactivar cliente" : "Activar cliente"}
              </Button>
              <Button
                variant="destructive"
                onClick={() => {
                  setActionsOpen(false);
                  setOpen(true);
                }}
              >
                <Trash2Icon aria-hidden="true" />
                Eliminar cliente
              </Button>
            </div>
          </ResponsiveSheet>
        </>
      ) : (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="min-h-11 gap-1.5"
                disabled={pending || statusPending}
                aria-label={`Más acciones de ${normalizeCustomerDisplayName(customer.name)}`}
              />
            }
          >
            {statusPending ? (
              <LoaderCircleIcon
                aria-hidden="true"
                className="size-4 animate-spin"
              />
            ) : (
              <EllipsisIcon aria-hidden="true" className="size-4" />
            )}
            <span>Más</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-44">
            <DropdownMenuItem
              onClick={() => void toggleStatus()}
              className="min-h-11"
            >
              {customer.isActive ? "Desactivar cliente" : "Activar cliente"}
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => setOpen(true)}
              variant="destructive"
              className="min-h-11"
            >
              <Trash2Icon aria-hidden="true" />
              Eliminar cliente
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <ConfirmActionDialog
        confirmLabel="Eliminar cliente"
        description={`Se eliminará “${normalizeCustomerDisplayName(customer.name)}” y se quitará su referencia de las tareas existentes. Esta acción no se puede deshacer.`}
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
  actions,
  identity,
}: {
  customer: NonNullable<AdministrationModel["customers"]>[number];
  actions: ReactNode;
  identity: ReactNode;
}) {
  const router = useRouter();
  const [expanded, setExpanded] = useState(false);
  const [name, setName] = useState("");
  const [pending, startTransition] = useTransition();
  const [locationPage, setLocationPage] = useState<Extract<
    Awaited<ReturnType<typeof listCustomerLocations>>,
    { success: true }
  > | null>(null);
  const [locationError, setLocationError] = useState(false);
  const serverPaged = customer.locationCount !== undefined;
  const locations = locationPage?.locations ?? customer.locations ?? [];
  const total =
    locationPage?.total ?? customer.locationCount ?? locations.length;
  const page = locationPage?.page ?? 1;
  const pageSize = locationPage?.pageSize ?? 20;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));

  async function loadPage(next: number) {
    setLocationError(false);
    try {
      const result = await listCustomerLocations(customer.id, next);
      if (result.success) {
        setLocationPage(result);
        return;
      }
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

  const pagination =
    serverPaged && pageCount > 1 ? (
      <CollectionPagination
        label="Páginas de ubicaciones"
        page={page}
        pageCount={pageCount}
        pageSize={pageSize}
        total={total}
        noun="ubicaciones"
        pending={pending}
        canNext={page < pageCount}
        onPrevious={() => requestPage(page - 1)}
        onNext={() => requestPage(page + 1)}
        onPage={requestPage}
      />
    ) : null;

  function renderLocations(visible: readonly (typeof locations)[number][]) {
    return (
      <div className="space-y-2 pb-1">
        {visible.map((location) => (
          <CustomerLocationRow
            customerId={customer.id}
            key={location.id}
            location={location}
            onChanged={refreshPage}
          />
        ))}
        {!visible.length && (
          <p className="text-xs text-muted-foreground">
            Sin ubicaciones registradas.
          </p>
        )}
      </div>
    );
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
    <div className="grid min-w-0 items-center gap-x-3 gap-y-1 py-2.5 lg:grid-cols-[minmax(0,1fr)_auto]">
      {identity}
      <div className="flex min-w-0 items-center justify-between gap-2">
        <Button
          aria-controls={`locations-${customer.id}`}
          aria-expanded={expanded}
          className="min-w-0 px-2 text-muted-foreground xl:min-h-9"
          onClick={() => setExpanded(!expanded)}
          type="button"
          variant="ghost"
        >
          <span className="min-w-0 whitespace-normal text-left">
            Ubicaciones ({total})
          </span>
          <ChevronDownIcon
            aria-hidden="true"
            className={expanded ? "rotate-180" : undefined}
          />
        </Button>
        {actions}
      </div>
      <div
        className="min-w-0 border-t border-border-subtle px-2 pt-2 lg:col-span-2"
        hidden={!expanded}
        id={`locations-${customer.id}`}
      >
        {locationError && (
          <p role="alert" className="text-sm text-destructive">
            No se pudieron cargar las ubicaciones.{" "}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => requestPage(page)}
            >
              Reintentar
            </Button>
          </p>
        )}
        {serverPaged ? (
          <div aria-busy={pending}>
            {pagination}
            {renderLocations(locations)}
            {pagination}
          </div>
        ) : (
          <PagedCollection
            items={locations}
            label="Páginas de ubicaciones"
            pageSize={20}
          >
            {renderLocations}
          </PagedCollection>
        )}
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
          <Button
            className="min-h-11 xl:min-h-8"
            disabled={pending || !name.trim()}
            size="sm"
            type="submit"
          >
            <PlusIcon aria-hidden="true" /> Añadir ubicación
          </Button>
        </form>
      </div>
    </div>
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
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(location.name);
  const [pending, startTransition] = useTransition();
  const dirty = name.trim() !== location.name;

  function save() {
    startTransition(async () => {
      const result = await updateCustomerLocation({
        locationId: location.id,
        customerId,
        name,
      });
      if (!result.success) {
        toast.error("No fue posible actualizar la ubicación");
        return;
      }
      setEditing(false);
      onChanged();
      toast.success("Ubicación actualizada");
    });
  }

  function changeStatus() {
    startTransition(async () => {
      const result = await setCustomerLocationStatus({
        locationId: location.id,
        isActive: !location.isActive,
      });
      if (!result.success) {
        toast.error("No fue posible actualizar la ubicación");
        return;
      }
      onChanged();
      toast.success(
        location.isActive ? "Ubicación desactivada" : "Ubicación activada",
      );
    });
  }

  return (
    <div className="grid min-w-0 gap-1.5 border-b border-border-subtle py-2 last:border-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
      {editing ? (
        <Input
          autoFocus
          aria-label={`Nombre de ubicación ${location.name}`}
          disabled={pending}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              setEditing(false);
            }
            if (event.key === "Enter" && dirty && name.trim() && !pending) {
              event.preventDefault();
              save();
            }
          }}
          value={name}
        />
      ) : (
        <span className="wrap-anywhere text-sm font-medium">
          {location.name}
        </span>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant={location.isActive ? "secondary" : "outline"}>
          {location.isActive ? "Activa" : "Inactiva"}
        </Badge>
        {editing ? (
          <>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={pending}
              onClick={() => setEditing(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={pending || !dirty || !name.trim()}
              aria-label={`Guardar ubicación ${location.name}`}
              onClick={save}
            >
              {pending ? "Guardando…" : "Guardar"}
            </Button>
          </>
        ) : (
          <>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={`Editar ubicación ${location.name}`}
              onClick={() => {
                setName(location.name);
                setEditing(true);
              }}
            >
              Editar
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={pending}
              aria-label={`${location.isActive ? "Desactivar" : "Activar"} ubicación ${location.name}`}
              onClick={changeStatus}
            >
              {location.isActive ? "Desactivar" : "Activar"}
            </Button>
          </>
        )}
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
    collectionHref("/settings", {
      tab: "customers",
      q: query.trim(),
      status: status === "all" ? undefined : status,
      page: page > 1 ? page : undefined,
    });
  const search = useCollectionSearch(directory?.query, (query) =>
    href(query, status),
  );
  const { query, setQuery, pending } = search;
  const ready = useClientReady();
  const normalize = (value: string) =>
    value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLocaleLowerCase("es");
  const matches = directory
    ? customers
    : customers.filter(
        (customer) =>
          (status === "all" || customer.isActive === (status === "active")) &&
          normalize(
            [
              customer.name,
              customer.code,
              ...(customer.locations ?? []).map((location) => location.name),
            ].join(" "),
          ).includes(normalize(query.trim())),
      );
  const total = directory?.total ?? matches.length;
  const overallTotal = directory?.overallTotal ?? customers.length;
  const pageSize = directory?.pageSize ?? 20;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = directory?.page ?? Math.min(page, pageCount);
  const visibleCustomers = directory
    ? matches
    : matches.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  function goToPage(page: number) {
    if (directory) search.navigate(href(query, status, page));
    else setPage(page);
  }

  function updateFilters(query: string, status: CustomerDirectory["status"]) {
    setQuery(query);
    if (directory) search.navigate(href(query, status));
    else {
      setStatus(status);
      setPage(1);
    }
  }

  const pagination =
    pageCount > 1 ? (
      <CollectionPagination
        compact
        label="Páginas de clientes"
        page={currentPage}
        pageCount={pageCount}
        total={total}
        pageSize={pageSize}
        noun="clientes"
        pending={pending}
        canNext={currentPage < pageCount}
        onPrevious={() => goToPage(currentPage - 1)}
        onNext={() => goToPage(currentPage + 1)}
        onPage={goToPage}
      />
    ) : null;
  return (
    <section aria-busy={pending} className="min-w-0">
      <header className="flex min-w-0 items-center justify-between gap-2 border-b border-border pb-2">
        <div>
          <h2 className="text-base font-semibold">Clientes</h2>
          <p className="text-xs tabular-nums text-muted-foreground">
            {new Intl.NumberFormat("es-ES", { useGrouping: true }).format(
              overallTotal,
            )}{" "}
            en el catálogo
          </p>
        </div>
        <CustomerSheet onSaved={(name) => updateFilters(name, "all")} />
      </header>
      <div className="flex min-w-0 flex-wrap items-center gap-2 py-2">
        <SearchInput
          className="flex-1 basis-40 md:max-w-md"
          disabled={!ready}
          aria-label="Buscar clientes"
          type="search"
          placeholder="Nombre, código o ubicación"
          maxLength={160}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setPage(1);
          }}
        />
        <FilterBar
          activeCount={Number(status !== "all")}
          label="Filtros"
          title="Filtrar clientes"
          onReset={() => updateFilters(query, "all")}
          progressive
          triggerClassName="w-auto"
        >
          <div className="grid gap-1.5">
            <Label htmlFor="customer-active-filter">Estado</Label>
            <Select
              items={{
                all: "Todos los estados",
                active: "Activos",
                inactive: "Inactivos",
              }}
              value={status}
              onValueChange={(value) =>
                updateFilters(
                  query,
                  value === "active" || value === "inactive" ? value : "all",
                )
              }
            >
              <SelectTrigger
                aria-label="Estado de clientes"
                id="customer-active-filter"
                className="w-full"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos los estados</SelectItem>
                <SelectItem value="active">Activos</SelectItem>
                <SelectItem value="inactive">Inactivos</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </FilterBar>
        {query || status !== "all" ? (
          <Button
            variant="ghost"
            onClick={() => updateFilters("", "all")}
            aria-label="Limpiar búsqueda y filtros"
          >
            Limpiar
          </Button>
        ) : null}
      </div>
      {!pagination && (query || status !== "all") && (
        <p
          className="pb-2 text-sm tabular-nums text-muted-foreground"
          role="status"
        >
          {total} de {overallTotal} clientes
        </p>
      )}
      {pagination}
      <div className="pt-1">
        {visibleCustomers.length ? (
          <div className="divide-y divide-border-subtle">
            {visibleCustomers.map((customer) => (
              <CustomerLocationsEditor
                actions={
                  <div className="flex shrink-0 items-center gap-1">
                    <CustomerSheet
                      customer={customer}
                      onSaved={(name) => updateFilters(name, "all")}
                    />
                    <CustomerActions customer={customer} />
                  </div>
                }
                customer={customer}
                identity={
                  <div className="min-w-0">
                    <p className="wrap-break-word font-medium">
                      {normalizeCustomerDisplayName(customer.name)}
                    </p>
                    <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-2">
                      {customer.code ? (
                        <span className="wrap-break-word text-xs text-muted-foreground">
                          {customer.code}
                        </span>
                      ) : null}
                      <Badge
                        variant="outline"
                        className={
                          customer.isActive ? "status-success" : undefined
                        }
                      >
                        {customer.isActive ? "Activo" : "Inactivo"}
                      </Badge>
                    </div>
                  </div>
                }
                key={customer.id}
              />
            ))}
          </div>
        ) : overallTotal ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            No hay clientes que coincidan con estos filtros.
          </p>
        ) : (
          <Alert>
            <Building2Icon />
            <AlertTitle>No hay clientes</AlertTitle>
            <AlertDescription>
              Crea el primer cliente para asociarlo a tareas agendadas.
            </AlertDescription>
          </Alert>
        )}
      </div>
      {pagination}
    </section>
  );
}

function RoleEditor({
  actorPriority,
  role,
}: {
  actorPriority: number;
  role?: AdministrationModel["roles"][number];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const initialPriority = role?.priority?.toString() ?? "";
  const [name, setName] = useState(role?.name ?? "");
  const [description, setDescription] = useState(role?.description ?? "");
  const [priority, setPriority] = useState(initialPriority);
  const [pending, startTransition] = useTransition();
  const title = role ? "Editar rol" : "Nuevo rol";
  const validation = useCatalogValidation();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const level = priority ? Number(priority) : undefined;
    const input = { name, description, priority: level };
    const valid = validation.validate(roleCreateInputSchema.safeParse(input), {
      name: { id: "role-name", message: "Introduce entre 2 y 80 caracteres." },
      description: {
        id: "role-description",
        message: "Utiliza hasta 240 caracteres.",
      },
      priority: {
        id: "role-priority",
        message: "Introduce un nivel inferior al tuyo.",
      },
    });
    if (
      !valid ||
      (level !== undefined && level >= actorPriority) ||
      (role && level === undefined) ||
      pending
    )
      return;
    startTransition(async () => {
      const result =
        role && level !== undefined
          ? await updateRole({
              ...input,
              priority: level,
              roleId: role.id,
              key: role.key,
            })
          : await createRole(input);
      if (!result.success) {
        toast.error("No se pudo guardar el rol");
        return;
      }
      toast.success(
        role ? "Rol actualizado" : "Rol creado. Ya puedes asignarle permisos.",
      );
      setOpen(false);
      if (!role) {
        setName("");
        setDescription("");
        setPriority(initialPriority);
      }
      router.refresh();
    });
  }

  return (
    <>
      <Button
        type="button"
        className="min-h-11 xl:min-h-9"
        variant={role ? "outline" : "default"}
        onClick={() => setOpen(true)}
      >
        {role ? (
          <PencilIcon aria-hidden="true" />
        ) : (
          <PlusIcon aria-hidden="true" />
        )}{" "}
        {title}
      </Button>
      <ResponsiveSheet
        presentation="compact"
        onOpenChange={(next) => {
          if (!pending) setOpen(next);
        }}
        open={open}
        title={title}
      >
        <form
          className="min-h-0 space-y-3 overflow-y-auto px-4 pb-4"
          onSubmit={submit}
        >
          <div className="space-y-1.5">
            <Label htmlFor="role-name">Nombre</Label>
            <Input
              id="role-name"
              {...validation.attributes("name", "role-name")}
              placeholder="Ej. Supervisor de campo"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                validation.clear("name");
              }}
              required
            />
            <CatalogFieldError
              id="role-name"
              message={validation.errors.name}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="role-description">Descripción (opcional)</Label>
            <Textarea
              id="role-description"
              {...validation.attributes("description", "role-description")}
              rows={2}
              placeholder="Ej. Coordina las tareas de servicio."
              value={description}
              onChange={(event) => {
                setDescription(event.target.value);
                validation.clear("description");
              }}
            />
            <CatalogFieldError
              id="role-description"
              message={validation.errors.description}
            />
          </div>
          <details className="space-y-2 border-t border-border-subtle pt-3 text-sm">
            <summary className="cursor-pointer">
              Nivel de administración
            </summary>
            <Label htmlFor="role-priority">Nivel</Label>
            <Input
              id="role-priority"
              {...validation.attributes("priority", "role-priority")}
              inputMode="numeric"
              type="number"
              className="max-w-32"
              min={1}
              max={actorPriority - 1}
              placeholder="Automático"
              value={priority}
              onChange={(event) => {
                setPriority(event.target.value);
                validation.clear("priority");
              }}
            />
            <p className="text-xs text-muted-foreground">
              Puede administrar roles de nivel inferior, dentro de sus permisos.
            </p>
            <CatalogFieldError
              id="role-priority"
              message={validation.errors.priority}
            />
          </details>
          <FormActions>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => setOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={
                pending ||
                name.trim().length < 2 ||
                (Boolean(role) && !priority) ||
                (Boolean(priority) &&
                  (Number(priority) < 1 || Number(priority) >= actorPriority))
              }
            >
              {pending ? "Guardando…" : role ? "Guardar rol" : "Crear rol"}
            </Button>
          </FormActions>
        </form>
      </ResponsiveSheet>
    </>
  );
}

function PermissionMatrix({
  model,
  canManageUsers,
}: {
  model: AdministrationModel;
  canManageUsers: boolean;
}) {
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
        const category =
          permission.category === "Actividades"
            ? "Calendario"
            : permission.category;
        const group = groups.get(category) ?? [];
        group.push(permission);
        groups.set(category, group);
        return groups;
      }, new Map<string, typeof permissions>()),
    [permissions],
  );
  const mobileRole =
    model.roles.find((role) => role.id === mobileRoleId) ?? model.roles[0];
  const visibleGroups = [...grouped.entries()]
    .map(
      ([category, items]) =>
        [
          category,
          items.filter(
            ({ id, label }) =>
              (permissionView === "all" ||
                Boolean(mobileRole?.permissionIds?.includes(id)) ===
                  (permissionView === "allowed")) &&
              label
                .toLocaleLowerCase("es")
                .includes(permissionQuery.trim().toLocaleLowerCase("es")),
          ),
        ] as const,
    )
    .filter(([, items]) => items.length);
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
          No hay roles o permisos disponibles. Revisa la configuración de
          acceso.
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <>
      <div className="space-y-4">
        <div className="grid min-w-0 gap-3 border-b border-border-subtle pb-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,20rem)_minmax(0,14rem)_1fr] lg:items-end">
          <div className="min-w-0 space-y-2">
            <Label htmlFor="matrix-role">Rol</Label>
            <Select
              onValueChange={(value) => setMobileRoleId(value ?? "")}
              value={mobileRole?.id}
            >
              <SelectTrigger
                id="matrix-role"
                className="min-h-11 w-full xl:min-h-9"
                aria-label="Rol de la matriz"
              >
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
            <Select
              value={permissionView}
              onValueChange={(value) => setPermissionView(value ?? "all")}
              items={{
                all: "Todos",
                allowed: "Permitidos",
                denied: "No permitidos",
              }}
            >
              <SelectTrigger
                id="matrix-permission-view"
                className="min-h-11 w-full xl:min-h-9"
              >
                <SelectValue />
              </SelectTrigger>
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
                {!canEditRole(mobileRole) ? (
                  <LockKeyholeIcon aria-hidden="true" className="size-3" />
                ) : null}
                {canEditRole(mobileRole)
                  ? "Los cambios requieren confirmación."
                  : mobileRole.isSystem
                    ? "Rol de sistema · solo lectura"
                    : "Prioridad protegida · solo lectura"}
              </p>
              <p>
                {
                  permissions.filter((permission) =>
                    mobileRole.permissionIds?.includes(permission.id),
                  ).length
                }{" "}
                de {permissions.length} permisos permitidos
              </p>
              {mobileRole.userCount !== undefined && (
                <p>
                  {canManageUsers && mobileRole.userCount > 0 ? (
                    <Link
                      className="font-medium text-foreground underline underline-offset-4"
                      href={`/settings?tab=users&role=${encodeURIComponent(mobileRole.id)}`}
                    >
                      {mobileRole.userCount}{" "}
                      {mobileRole.userCount === 1
                        ? "usuario con este rol"
                        : "usuarios con este rol"}
                    </Link>
                  ) : (
                    `${mobileRole.userCount} usuarios con este rol`
                  )}
                </p>
              )}
              {canEditRole(mobileRole) && (
                <RoleEditor
                  key={mobileRole.id}
                  role={mobileRole}
                  actorPriority={model.actorPriority ?? 0}
                />
              )}
              {mobileRole.description ? (
                <p className="wrap-break-word">{mobileRole.description}</p>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 sm:max-w-sm">
            <SearchInput
              aria-label="Buscar permisos"
              onChange={(event) => setPermissionQuery(event.target.value)}
              placeholder="Buscar permiso"
              type="search"
              value={permissionQuery}
            />
          </div>
          {permissionQuery ? (
            <Button onClick={() => setPermissionQuery("")} variant="ghost">
              Limpiar
            </Button>
          ) : null}
        </div>
        {!visibleGroups.length && (
          <p className="py-5 text-sm text-muted-foreground" role="status">
            No hay permisos en este estado para el rol seleccionado.
          </p>
        )}
        <div className="grid min-w-0 items-start gap-x-10 gap-y-5 xl:grid-cols-2">
          {mobileRole
            ? visibleGroups.map(([category, categoryPermissions]) => (
                <details
                  className="group/permission min-w-0 border-b border-border-subtle pb-1"
                  key={`${mobileRole.id}:${category}:${permissionQuery}:${permissionView}`}
                  open
                >
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-md py-2 text-left text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
                    <span>
                      {category}{" "}
                      <span className="ml-1 font-normal tabular-nums text-muted-foreground">
                        {categoryPermissions.length}
                      </span>
                    </span>
                    <ChevronDownIcon
                      aria-hidden="true"
                      className="size-4 shrink-0 text-muted-foreground transition-transform group-open/permission:rotate-180"
                    />
                  </summary>
                  <div className="divide-y divide-border-subtle">
                    {categoryPermissions.map((permission) => {
                      const enabled =
                        mobileRole.permissionIds?.includes(permission.id) ??
                        false;
                      const editable = canEditRole(mobileRole);
                      const change =
                        confirmation ?? (pending ? savingChange : null);
                      const changing =
                        change?.roleId === mobileRole.id &&
                        change.permissionId === permission.id;
                      const state = changing
                        ? `Cambio pendiente · ${change.enabled ? "Permitir" : "Retirar"}`
                        : enabled
                          ? "Permitido"
                          : "No permitido";
                      const controlId = `permission-${mobileRole.id}-${permission.id}`;
                      return (
                        <div
                          className="grid min-w-0 grid-cols-[minmax(0,1fr)_2.75rem] items-center gap-3 py-3"
                          key={permission.id}
                        >
                          <div className="min-w-0 space-y-0.5">
                            <p className="wrap-break-word text-sm font-medium">
                              {permission.label}
                            </p>
                            <p
                              id={`${controlId}-state`}
                              className="wrap-break-word text-xs text-muted-foreground"
                            >
                              {state}
                              {!editable ? (
                                <>
                                  {" "}
                                  <span className="sr-only">· No editable</span>
                                </>
                              ) : null}
                            </p>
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

type AdministrationSection = "users" | "customers" | "permissions";

export function AdministrationPage({
  model,
  initialSection = "customers",
  canManageUsers = false,
  users,
}: {
  model?: AdministrationModel;
  initialSection?: AdministrationSection;
  canManageUsers?: boolean;
  users?: ReactNode;
}) {
  const router = useRouter();
  const tabClass =
    "min-h-11 rounded-none px-2.5 data-active:border-transparent after:bg-brand md:px-5 md:whitespace-nowrap";

  return (
    <PageContainer className="workspace-page w-full">
      <h1 className="page-heading-compact">Administración</h1>
      <Tabs
        className="min-w-0 gap-3"
        onValueChange={(value) =>
          router.push(`/settings?tab=${value}`, { scroll: false })
        }
        value={initialSection}
      >
        <TabsList
          variant="line"
          className="w-full justify-start border-b p-0"
          aria-label="Vistas de administración"
        >
          {canManageUsers && (
            <TabsTrigger className={tabClass} value="users">
              Usuarios
            </TabsTrigger>
          )}
          {model && (
            <TabsTrigger className={tabClass} value="customers">
              Clientes
            </TabsTrigger>
          )}
          {model && (
            <TabsTrigger className={tabClass} value="permissions">
              Roles y permisos
            </TabsTrigger>
          )}
        </TabsList>
        {canManageUsers && <TabsContent value="users">{users}</TabsContent>}
        {model && (
          <>
            <TabsContent value="customers">
              <CustomerCatalog
                customers={model.customers}
                customerDirectory={model.customerDirectory}
              />
            </TabsContent>
            <TabsContent className="space-y-3" value="permissions">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-base font-semibold">
                  Permisos por rol
                </h2>
                <RoleEditor actorPriority={model.actorPriority ?? 0} />
              </div>
              <PermissionMatrix model={model} canManageUsers={canManageUsers} />
            </TabsContent>
          </>
        )}
      </Tabs>
    </PageContainer>
  );
}
