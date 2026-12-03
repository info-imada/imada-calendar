import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const viewport = vi.hoisted(() => ({ mobile: false }));
const mocks = vi.hoisted(() => ({
  createCountry: vi.fn(),
  createCustomer: vi.fn(),
  createCustomerLocation: vi.fn(),
  createTeam: vi.fn(),
  deleteCountry: vi.fn(),
  deleteCustomer: vi.fn(),
  deleteTeam: vi.fn(),
  refresh: vi.fn(),
  setRolePermission: vi.fn(),
  setCustomerLocationStatus: vi.fn(),
  updateCustomer: vi.fn(),
  updateCustomerLocation: vi.fn(),
  updateTeam: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => viewport.mobile }));
vi.mock("@/app/actions/administration", () => ({
  createCountry: mocks.createCountry,
  createCustomer: mocks.createCustomer,
  createCustomerLocation: mocks.createCustomerLocation,
  createTeam: mocks.createTeam,
  deleteCountry: mocks.deleteCountry,
  deleteCustomer: mocks.deleteCustomer,
  deleteTeam: mocks.deleteTeam,
  setCustomerStatus: vi.fn(),
  setCustomerLocationStatus: mocks.setCustomerLocationStatus,
  updateCustomer: mocks.updateCustomer,
  updateCustomerLocation: mocks.updateCustomerLocation,
  updateTeam: mocks.updateTeam,
}));
vi.mock("@/app/actions/authorization", () => ({
  createRole: vi.fn(),
  setRolePermission: mocks.setRolePermission,
}));

import { AdministrationPage } from "@/features/administration/administration-page";

describe("AdministrationPage", () => {
  afterEach(cleanup);

  beforeEach(() => {
    vi.clearAllMocks();
    viewport.mobile = false;
  });

  it("keeps invalid territory data in the form, explains the field error and focuses the correction", async () => {
    const user = userEvent.setup();
    render(<AdministrationPage model={{ countries: [], roles: [] }} />);
    await user.click(screen.getByRole("button", { name: "Agregar país" }));
    const code = screen.getByRole("textbox", { name: "Código" });
    await user.type(code, "1");
    await user.type(screen.getByRole("textbox", { name: "Nombre" }), "Panamá");
    await user.click(screen.getByRole("button", { name: "Guardar" }));
    expect(mocks.createCountry).not.toHaveBeenCalled();
    expect(code).toHaveFocus();
    expect(code).toHaveAttribute("aria-invalid", "true");
    expect(code).toHaveAccessibleDescription("Usa un código de 2 o 3 letras.");
    expect(code).toHaveValue("1");
    await user.clear(code);
    await user.type(code, "PA");
    expect(code).not.toHaveAttribute("aria-invalid", "true");
    mocks.createCountry.mockResolvedValue({ success: true });
    await user.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(mocks.createCountry).toHaveBeenCalledWith({ code: "PA", name: "Panamá" }));
  });

  it("finds customers by location and code, preserves status filtering and can clear an empty search", async () => {
    const user = userEvent.setup();
    render(<AdministrationPage model={{ countries: [], roles: [], customers: [
      { id: "a", name: "Cliente Norte", code: "CLI-001", isActive: true, locations: [{ id: "l", name: "Planta Bogotá", isActive: true }] },
      { id: "b", name: "Cliente Sur", code: "CLI-002", isActive: false },
    ] }} />);
    await user.click(screen.getByRole("tab", { name: "Clientes" }));
    const search = screen.getByRole("searchbox", { name: "Buscar clientes" });
    expect(screen.queryByRole("combobox", { name: "Estado de clientes" })).not.toBeInTheDocument();
    await user.type(search, "bogota");
    expect(screen.getByText("Cliente Norte")).toBeVisible();
    expect(screen.queryByText("Cliente Sur")).not.toBeInTheDocument();
    await user.clear(search);
    await user.click(screen.getByRole("button", { name: "Filtros" }));
    expect(screen.getByRole("combobox", { name: "Estado de clientes" })).toHaveTextContent("Todos los estados");
    await user.click(screen.getByRole("combobox", { name: "Estado de clientes" }));
    await user.click(await screen.findByRole("option", { name: "Inactivos" }));
    await user.keyboard("{Escape}");
    expect(screen.queryByText("Cliente Norte")).not.toBeInTheDocument();
    expect(screen.getByText("Cliente Sur")).toBeVisible();
    await user.type(search, "CLI-001");
    expect(screen.getByText("No hay clientes que coincidan con estos filtros.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Limpiar búsqueda y filtros" }));
    expect(screen.getByText("Cliente Norte")).toBeVisible();
    expect(screen.getByText("Cliente Sur")).toBeVisible();
  });

  it("lets mobile administrators reach customer and role sections with a compact section control", async () => {
    const user = userEvent.setup();
    viewport.mobile = true;
    render(<AdministrationPage model={{
      countries: [],
      customers: [{ id: "customer-1", name: "Cliente Uno", code: null, isActive: true }],
      roles: [],
      users: [],
    }} />);

    await user.click(screen.getByRole("tab", { name: "Clientes" }));
    expect(screen.getByText("Cliente Uno")).toBeVisible();
    expect(screen.getByRole("button", { name: "Nuevo cliente" })).toBeVisible();
  });

  it("keeps customer locations collapsed until requested", async () => {
    const user = userEvent.setup();
    render(<AdministrationPage model={{
      countries: [],
      customers: [{ id: "customer-1", name: "Cliente Uno", code: null, isActive: true, locations: [{ id: "location-1", name: "Planta Norte", isActive: true }] }],
      roles: [],
    }} />);
    await user.click(screen.getByRole("tab", { name: "Clientes" }));

    const locations = screen.getByRole("button", { name: "Ubicaciones (1)" });
    expect(locations).toHaveAttribute("aria-expanded", "false");
    await user.click(locations);
    expect(locations).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("textbox", { name: "Nombre de ubicación Planta Norte" })).toBeVisible();
  });

  it("keeps location rename, status and creation actions reachable within the expanded customer", async () => {
    const user = userEvent.setup();
    mocks.updateCustomerLocation.mockResolvedValue({ success: true });
    mocks.setCustomerLocationStatus.mockResolvedValue({ success: true });
    mocks.createCustomerLocation.mockResolvedValue({ success: true });
    render(<AdministrationPage model={{
      countries: [], roles: [],
      customers: [{ id: "customer-1", name: "Cliente Uno", code: null, isActive: true, locations: [{ id: "location-1", name: "Planta Norte", isActive: true }] }],
    }} />);
    await user.click(screen.getByRole("tab", { name: "Clientes" }));
    await user.click(screen.getByText("Ubicaciones (1)"));
    const location = screen.getByRole("textbox", { name: "Nombre de ubicación Planta Norte" });
    await user.clear(location);
    await user.type(location, "Planta Sur");
    await user.click(screen.getByRole("button", { name: "Guardar ubicación Planta Norte" }));
    await waitFor(() => expect(mocks.updateCustomerLocation).toHaveBeenCalledWith({ customerId: "customer-1", locationId: "location-1", name: "Planta Sur" }));
    await user.click(screen.getByRole("button", { name: "Desactivar ubicación Planta Norte" }));
    await waitFor(() => expect(mocks.setCustomerLocationStatus).toHaveBeenCalledWith({ locationId: "location-1", isActive: false }));
    await user.type(screen.getByRole("textbox", { name: "Nueva ubicación para Cliente Uno" }), "Almacén");
    await user.click(screen.getByRole("button", { name: "Añadir ubicación" }));
    await waitFor(() => expect(mocks.createCustomerLocation).toHaveBeenCalledWith({ customerId: "customer-1", name: "Almacén" }));
    expect(screen.getByRole("textbox", { name: "Nueva ubicación para Cliente Uno" })).toHaveValue("");
  });

  it("displays the legacy IMADA label compactly while editing and saving its stored name unchanged", async () => {
    const user = userEvent.setup();
    mocks.updateCustomer.mockResolvedValue({ success: true });
    render(<AdministrationPage model={{
      countries: [],
      customers: [{ id: "customer-imada", name: "IMADA — Control Horario", code: "IMADA", isActive: true }],
      roles: [],
    }} />);
    await user.click(screen.getByRole("tab", { name: "Clientes" }));

    expect(screen.getByText("IMADA", { selector: "p" })).toBeVisible();
    expect(screen.queryByText("IMADA — Control Horario")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Más acciones de IMADA" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Editar" }));
    expect(screen.getByRole("textbox", { name: "Nombre" })).toHaveValue("IMADA — Control Horario");
    await user.click(screen.getByRole("button", { name: "Guardar cliente" }));
    await waitFor(() => expect(mocks.updateCustomer).toHaveBeenCalledWith({
      customerId: "customer-imada",
      name: "IMADA — Control Horario",
      code: "IMADA",
    }));
  });

  it("shows system role permissions as read only", async () => {
    const user = userEvent.setup();
    render(<AdministrationPage model={{
      actorPriority: 500,
      countries: [],
      permissions: [{ category: "Actividades", id: "permission-1", key: "activity:read", label: "Consultar actividades" }],
      roles: [{ id: "role-system", isSystem: true, key: "TECNICO", name: "Técnico", permissionIds: ["permission-1"], priority: 200 }],
    }} />);
    await user.click(screen.getByRole("tab", { name: "Roles y permisos" }));

    expect(screen.getByText("Rol de sistema · solo lectura")).toBeVisible();
    expect(screen.getByRole("checkbox", { name: "Consultar actividades para Técnico" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("checkbox", { name: "Consultar actividades para Técnico" })).toHaveAccessibleDescription("Permitido · No editable");
  });

  it("explains a pending permission change and restores the current state when cancelled", async () => {
    const user = userEvent.setup();
    render(<AdministrationPage model={{
      actorPriority: 500,
      countries: [],
      permissions: [{ category: "Actividades", id: "permission-create", key: "activity:create", label: "Crear actividades" }],
      roles: [{ id: "role-custom", key: "CAMPO", name: "Campo", priority: 200, permissionIds: [] }],
    }} />);
    await user.click(screen.getByRole("tab", { name: "Roles y permisos" }));
    const control = screen.getByRole("checkbox", { name: "Crear actividades para Campo" });
    expect(control).toHaveAccessibleDescription("No permitido");
    await user.click(control);
    expect(control).not.toBeChecked();
    expect(control).toHaveAccessibleDescription("Cambio pendiente · Permitir");
    expect(mocks.setRolePermission).not.toHaveBeenCalled();
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Volver" }));
    expect(control).toHaveAccessibleDescription("No permitido");
    expect(mocks.setRolePermission).not.toHaveBeenCalled();
  });

  it("finds permissions directly without changing the selected role or granting access", async () => {
    const user = userEvent.setup();
    render(<AdministrationPage model={{
      actorPriority: 500, countries: [],
      permissions: [
        { category: "Actividades", id: "read", key: "activity:read", label: "Consultar actividades" },
        { category: "Actividades", id: "create", key: "activity:create", label: "Crear actividades" },
      ],
      roles: [{ id: "role-custom", key: "CAMPO", name: "Campo", priority: 200, permissionIds: ["read"] }],
    }} />);
    await user.click(screen.getByRole("tab", { name: "Roles y permisos" }));
    const search = screen.getByRole("searchbox", { name: "Buscar permisos" });
    await user.type(search, "crear");
    expect(screen.getByRole("checkbox", { name: "Crear actividades para Campo" })).toBeVisible();
    expect(screen.queryByRole("checkbox", { name: "Consultar actividades para Campo" })).not.toBeInTheDocument();
    expect(mocks.setRolePermission).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Limpiar" }));
    expect(screen.getByRole("checkbox", { name: "Consultar actividades para Campo" })).toBeVisible();
  });

  it("keeps permission categories open initially and lets administrators fold them without changing permissions", async () => {
    const user = userEvent.setup();
    render(<AdministrationPage model={{
      actorPriority: 500, countries: [],
      permissions: [
        { category: "Actividades", id: "read", key: "activity:read", label: "Consultar actividades" },
        { category: "Jornadas", id: "work", key: "work:create", label: "Crear jornadas" },
      ],
      roles: [{ id: "role-custom", key: "CAMPO", name: "Campo", priority: 200, permissionIds: ["read"] }],
    }} />);
    await user.click(screen.getByRole("tab", { name: "Roles y permisos" }));
    const category = screen.getByText("Actividades", { selector: "summary span" });
    expect(screen.getByRole("checkbox", { name: "Consultar actividades para Campo" })).toBeVisible();
    await user.click(category);
    expect(category.closest("details")).not.toHaveAttribute("open");
    await user.type(screen.getByRole("searchbox", { name: "Buscar permisos" }), "consultar");
    expect(screen.getByRole("checkbox", { name: "Consultar actividades para Campo" })).toBeVisible();
    expect(mocks.setRolePermission).not.toHaveBeenCalled();
  });

  it("keeps a confirmed removal pending and disabled until the protected action finishes", async () => {
    const user = userEvent.setup();
    let finish: ((result: { success: true }) => void) | undefined;
    mocks.setRolePermission.mockReturnValue(new Promise<{ success: true }>((resolve) => { finish = resolve; }));
    render(<AdministrationPage model={{
      actorPriority: 500, countries: [],
      permissions: [{ category: "Actividades", id: "permission-read", key: "activity:read", label: "Consultar actividades" }],
      roles: [{ id: "role-custom", key: "CAMPO", name: "Campo", priority: 200, permissionIds: ["permission-read"] }],
    }} />);
    await user.click(screen.getByRole("tab", { name: "Roles y permisos" }));
    const control = screen.getByRole("checkbox", { name: "Consultar actividades para Campo" });
    control.focus();
    await user.keyboard("[Space]");
    expect(mocks.setRolePermission).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Retirar permiso" }));
    expect(control).toBeChecked();
    expect(control).toHaveAttribute("aria-disabled", "true");
    expect(control).toHaveAccessibleDescription("Cambio pendiente · Retirar");
    expect(mocks.setRolePermission).toHaveBeenCalledWith({ roleId: "role-custom", permissionId: "permission-read", enabled: false });
    finish?.({ success: true });
    await waitFor(() => expect(control).not.toHaveAttribute("aria-disabled", "true"));
    expect(control).toHaveAccessibleDescription("Permitido");
  });

  it("guides an administrator to create the empty operational catalog", () => {
    render(<AdministrationPage model={{ countries: [], roles: [], users: [] }} />);

    expect(screen.getByRole("toolbar", { name: "Herramientas de administración" })).not.toHaveClass("card-enterprise");
    expect(screen.getByText("No hay países configurados")).toBeVisible();
    expect(screen.getByRole("button", { name: "Agregar país" })).toBeVisible();
  });

  it("resets the country form after an asynchronous successful creation", async () => {
    mocks.createCountry.mockResolvedValue({ success: true, countryId: "country-co" });
    render(<AdministrationPage model={{ countries: [], roles: [], users: [] }} />);

    fireEvent.click(screen.getByRole("button", { name: "Agregar país" }));
    const codeInput = screen.getByRole("textbox", { name: "Código" });
    const nameInput = screen.getByRole("textbox", { name: "Nombre" });
    fireEvent.change(codeInput, { target: { value: "CO" } });
    fireEvent.change(nameInput, { target: { value: "Colombia" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(codeInput).toHaveValue(""));
    expect(nameInput).toHaveValue("");
    expect(mocks.refresh).toHaveBeenCalledOnce();
  });

  it("disables catalog save actions until required fields are complete", () => {
    render(<AdministrationPage model={{ countries: [], roles: [], users: [] }} />);
    fireEvent.click(screen.getByRole("button", { name: "Agregar país" }));
    expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();
  });

  it("uses the ShadCN Select for a team's country", () => {
    render(<AdministrationPage model={{
      countries: [{ id: "country-pa", code: "PA", name: "Panamá", teams: [] }],
      roles: [],
      users: [],
    }} />);

    fireEvent.click(screen.getByRole("button", { name: "Agregar equipo en Panamá" }));
    expect(screen.getByRole("combobox", { name: "País" })).toHaveAttribute("data-slot", "select-trigger");
  });

  it("groups the role matrix and confirms a permission mutation", async () => {
    mocks.setRolePermission.mockResolvedValue({ success: true });
    render(<AdministrationPage model={{
      actorPriority: 500,
      countries: [],
      permissions: [{ category: "Actividades", id: "cmrl0x4sa001480o3h9q67aab", key: "activity:create", label: "Crear actividades" }],
      roles: [{ id: "cmrl0x4sa001480o3h9q67aaa", isSystem: false, key: "TECNICO", name: "Técnico", permissionIds: [], priority: 200 }],
      users: [],
    }} />);

    fireEvent.click(screen.getByRole("tab", { name: "Roles y permisos" }));
    expect(screen.getAllByText("Actividades").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("checkbox", { name: /Crear actividades.*Técnico/ }));
    expect(screen.getByText("Confirmar cambio de permisos")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Conceder permiso" }));

    await waitFor(() => expect(mocks.setRolePermission).toHaveBeenCalledWith({
      enabled: true,
      permissionId: "cmrl0x4sa001480o3h9q67aab",
      roleId: "cmrl0x4sa001480o3h9q67aaa",
    }));
  });

  it("keeps user management out of administration to avoid a duplicate flow", () => {
    render(<AdministrationPage model={{ countries: [], roles: [], users: [] }} />);
    expect(screen.queryByRole("tab", { name: "Usuarios" })).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Territorios" })).toBeVisible();
  });

  it("exposes team and customer edit/delete actions behind an explicit confirmation", async () => {
    mocks.deleteTeam.mockResolvedValue({ success: true, teamId: "team-pa" });
    mocks.deleteCustomer.mockResolvedValue({ success: true, customerId: "customer-1" });
    render(<AdministrationPage model={{
      countries: [{ id: "country-pa", code: "PA", name: "Panamá", teams: [{ id: "team-pa", name: "Soporte Panamá" }] }],
      customers: [{ id: "customer-1", name: "Cliente Uno", code: "CLI-1", isActive: true }],
      roles: [],
      users: [],
    }} />);

    expect(screen.getByRole("button", { name: "Editar equipo Soporte Panamá" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Editar equipo Soporte Panamá" }));
    expect(screen.getByText("Editar equipo")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    fireEvent.click(screen.getByRole("button", { name: "Eliminar equipo Soporte Panamá" }));
    expect(screen.getByRole("alertdialog", { name: "Eliminar equipo" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Eliminar equipo" }));

    await waitFor(() => expect(mocks.deleteTeam).toHaveBeenCalledWith({ teamId: "team-pa" }));

    fireEvent.click(screen.getByRole("tab", { name: "Clientes" }));
    expect(screen.getByRole("button", { name: "Editar" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Más acciones de Cliente Uno" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Eliminar cliente" }));
    expect(screen.getByRole("alertdialog", { name: "Eliminar cliente" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Eliminar cliente" }));

    await waitFor(() => expect(mocks.deleteCustomer).toHaveBeenCalledWith({ customerId: "customer-1" }));
  });

  it("confirms permanent deletion of a country before calling the protected action", async () => {
    mocks.deleteCountry.mockResolvedValue({ success: true, countryId: "country-pa" });
    render(<AdministrationPage model={{
      countries: [{ id: "country-pa", code: "PA", name: "Panamá", teams: [] }],
      roles: [],
      users: [],
    }} />);

    await userEvent.setup().click(screen.getByRole("button", { name: "Acciones de Panamá" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Eliminar país Panamá" }));
    expect(screen.getByRole("alertdialog", { name: "Eliminar país" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Eliminar país" }));

    await waitFor(() => expect(mocks.deleteCountry).toHaveBeenCalledWith({ countryId: "country-pa" }));
  });
});
