import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ createManagedUser: vi.fn(), updateManagedUser: vi.fn() }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@/app/actions/authorization", () => ({ createManagedUser: mocks.createManagedUser, updateManagedUser: mocks.updateManagedUser }));

import { ManagedUserSheet } from "@/features/team/managed-user-sheet";

const model = {
  actorPriority: 500,
  countries: [{ id: "country-pa", name: "Panamá", teams: [{ id: "team-pa", name: "Soporte Panamá" }] }],
  roles: [{ id: "role-tech", key: "TECNICO", name: "Técnico", priority: 200 }],
};

describe("ManagedUserSheet", () => {
  afterEach(cleanup);
  beforeEach(() => vi.clearAllMocks());

  it("keeps identity, access and initial role in one compact form", () => {
    render(<ManagedUserSheet model={model} onOpenChange={vi.fn()} onSaved={vi.fn()} open />);

    expect(screen.queryByText(/Paso 1 de 3/)).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Identidad" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Acceso inicial" })).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Estado inicial" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Crear usuario" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Siguiente" })).not.toBeInTheDocument();
  });

  it("protects an edited draft when cancelling and allows returning to it", async () => {
    const user = userEvent.setup();
    const close = vi.fn();
    render(<ManagedUserSheet model={model} onOpenChange={close} onSaved={vi.fn()} open />);
    await user.type(screen.getByLabelText("Nombre completo"), "Borrador sintético");
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(close).not.toHaveBeenCalled();
    const confirm = screen.getByRole("alertdialog");
    await user.click(within(confirm).getByRole("button", { name: "Volver" }));
    expect(screen.getByLabelText("Nombre completo")).toHaveValue("Borrador sintético");
  });

  it("does not create a user on an implicit submit", () => {
    render(<ManagedUserSheet model={model} onOpenChange={vi.fn()} onSaved={vi.fn()} open />);
    const form = screen.getByRole("button", { name: "Crear usuario" }).closest("form");
    fireEvent.change(screen.getByLabelText("Nombre completo"), { target: { value: "Ana Torres" } });
    fireEvent.change(screen.getByLabelText("Correo electrónico"), { target: { value: "ana@example.com" } });
    fireEvent.submit(form!);
    expect(mocks.createManagedUser).not.toHaveBeenCalled();
  });

  it("lets a global administrator choose an administrator role", async () => {
    const user = userEvent.setup();
    render(<ManagedUserSheet model={{ ...model, isGlobalAdmin: true, roles: [{ id: "role-admin", key: "ADMIN", name: "Administrador", priority: 500 }, ...model.roles] }} onOpenChange={vi.fn()} onSaved={vi.fn()} open />);
    await user.click(screen.getByRole("combobox", { name: "Rol inicial" }));
    expect(await screen.findByRole("option", { name: "Administrador" })).toBeVisible();
  });

  it("creates a local user and keeps the one-time password visible", async () => {
    const user = userEvent.setup();
    mocks.createManagedUser.mockResolvedValue({ success: true, entityId: "user-1", temporaryPassword: "Temporal9!" });
    render(<ManagedUserSheet model={model} onOpenChange={vi.fn()} onSaved={vi.fn()} open />);
    await user.type(screen.getByLabelText("Nombre completo"), "Ana Torres");
    await user.type(screen.getByLabelText("Correo electrónico"), "ana@example.com");
    await user.click(screen.getByRole("combobox", { name: "Alcance del acceso" }));
    await user.click(await screen.findByRole("option", { name: "Global" }));
    await user.click(screen.getByRole("button", { name: "Crear usuario" }));
    await waitFor(() => expect(mocks.createManagedUser).toHaveBeenCalledWith({ timezone: "America/Panama", accessStatus: "ACTIVE", email: "ana@example.com", name: "Ana Torres", roleId: "role-tech", scopeType: "GLOBAL" }));
    expect(await screen.findByText("Temporal9!")).toBeVisible();
  });

  it.each([
    { label: "País", scope: { scopeType: "COUNTRY", countryId: "country-pa" } },
    { label: "Equipo", scope: { scopeType: "TEAM", teamId: "team-pa" } },
  ])("keeps the $label scope payload when creating from the grouped access form", async ({ label, scope }) => {
    const user = userEvent.setup();
    mocks.createManagedUser.mockResolvedValue({ success: true, entityId: "user-1" });
    render(<ManagedUserSheet model={model} onOpenChange={vi.fn()} onSaved={vi.fn()} open />);
    await user.type(screen.getByLabelText("Nombre completo"), "Ana Torres");
    await user.type(screen.getByLabelText("Correo electrónico"), "ana@example.com");
    await user.click(screen.getByRole("combobox", { name: "Alcance del acceso" }));
    await user.click(await screen.findByRole("option", { name: label }));
    await user.click(screen.getByRole("combobox", { name: "País inicial" }));
    await user.click(await screen.findByRole("option", { name: "Panamá" }));
    if (label === "Equipo") {
      await user.click(screen.getByRole("combobox", { name: "Equipo inicial" }));
      await user.click(await screen.findByRole("option", { name: "Soporte Panamá" }));
    }
    await user.click(screen.getByRole("button", { name: "Crear usuario" }));
    await waitFor(() => expect(mocks.createManagedUser).toHaveBeenCalledWith({
      timezone: "America/Panama",      accessStatus: "ACTIVE", email: "ana@example.com", name: "Ana Torres", roleId: "role-tech", ...scope,
    }));
  });

  it("allows an administrator to edit identity, role and scope together", async () => {
    const user = userEvent.setup();
    mocks.updateManagedUser.mockResolvedValue({ success: true, entityId: "user-1" });
    render(<ManagedUserSheet member={{ assignments: [{ countryId: null, id: "assignment-1", roleId: "role-tech", roleKey: "TECNICO", roleName: "Técnico", rolePriority: 200, scopeType: "GLOBAL", teamId: null }], email: "ana@example.com", id: "user-1", name: "Ana Torres" }} model={{ ...model, isGlobalAdmin: true, roles: [{ id: "role-admin", key: "ADMIN", name: "Administrador", priority: 500 }, ...model.roles] }} onOpenChange={vi.fn()} onSaved={vi.fn()} open />);
    await user.click(screen.getByRole("combobox", { name: "Rol" }));
    await user.click(await screen.findByRole("option", { name: "Administrador" }));
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(mocks.updateManagedUser).toHaveBeenCalledWith(expect.objectContaining({ roleId: "role-admin", userId: "user-1" })));
  });
});
