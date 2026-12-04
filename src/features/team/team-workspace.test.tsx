import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const viewport = vi.hoisted(() => ({ mobile: false, toastError: vi.fn() }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => viewport.mobile }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { error: viewport.toastError, success: vi.fn() } }));
vi.mock("@/app/actions/authorization", () => ({
  assignUserRole: vi.fn(),
  createManagedUser: vi.fn(),
  deleteUserPermissionOverride: vi.fn(),
  resetTemporaryPassword: vi.fn(),
  revokeUserRole: vi.fn(),
  setManagedUserStatus: vi.fn(),
  setUserPermissionOverride: vi.fn(),
  updateManagedUser: vi.fn(),
}));

import { TeamWorkspace, type TeamWorkspaceModel } from "@/features/team/team-workspace";
import { resetTemporaryPassword } from "@/app/actions/authorization";

const members = [
  {
    activities: 3,
    email: "ana@example.com",
    id: "ana",
    name: "Ana Torres",
    nextAbsence: null,
    scope: "Panamá · Soporte técnico",
  },
  {
    activities: 1,
    email: "luis@example.com",
    id: "luis",
    name: "Luis Mora",
    nextAbsence: "18 jul",
    scope: "México · Campo",
  },
];

describe("TeamWorkspace", () => {
  afterEach(cleanup);
  beforeEach(() => { viewport.mobile = false; vi.clearAllMocks(); });

  it("keeps search visible and includes access and availability in each mobile person row", () => {
    viewport.mobile = true;
    render(<TeamWorkspace members={members} />);

    expect(screen.getByRole("textbox", { name: "Buscar personas" })).toBeVisible();
    const ana = screen.getByRole("button", { name: /Ana Torres/ });
    expect(ana.closest("tr")).not.toHaveTextContent("Panamá · Soporte técnico");
    expect(ana.closest("tr")).toHaveTextContent("3 tareas");
    const luis = screen.getByRole("button", { name: /Luis Mora/ });
    expect(luis.closest("tr")).toHaveTextContent("Ausencia 18 jul");

    fireEvent.change(screen.getByRole("textbox", { name: "Buscar personas" }), {
      target: { value: "México" },
    });
    expect(screen.queryByRole("button", { name: /Ana Torres/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Luis Mora/ })).toBeVisible();
  });

  it("paginates the authorized directory and searches beyond the visible page", () => {
    const directory = Array.from({ length: 25 }, (_, index) => ({
      ...members[0], id: String(index), name: `Persona ${index}`, email: `qa-${index}@example.invalid`,
    }));
    render(<TeamWorkspace members={directory} />);
    expect(screen.queryByText("Persona 24")).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Página siguiente" })[0]);
    expect(screen.getByText("Persona 24")).toBeVisible();
    fireEvent.change(screen.getByRole("textbox", { name: "Buscar personas" }), { target: { value: "Persona 0" } });
    expect(screen.getByText("Persona 0")).toBeVisible();
    expect(screen.queryByRole("navigation", { name: "Páginas del equipo" })).not.toBeInTheDocument();
  });

  it("uses a surface-free operational toolbar and filters technicians", () => {
    render(<TeamWorkspace members={members} />);

    const toolbar = screen.getByRole("toolbar", {
      name: "Herramientas de usuarios",
    });
    expect(toolbar).not.toHaveClass("card-enterprise");

    fireEvent.change(screen.getByRole("textbox", { name: "Buscar personas" }), {
      target: { value: "Ana" },
    });

    expect(screen.getByText("Ana Torres")).toBeVisible();
    expect(screen.queryByText("Luis Mora")).not.toBeInTheDocument();
    expect(screen.getByText("1 de 2 personas")).toBeVisible();
    expect(screen.queryByLabelText("Resumen operativo")).not.toBeInTheDocument();
  });

  it("deduplicates Global only in presentation while preserving individual role assignments", () => {
    const model: TeamWorkspaceModel = {
      actorPriority: 500, canManageUsers: true, countries: [], currentUserId: "admin", isGlobalAdmin: true,
      permissions: [], roles: [], members: [{ ...members[0], assignments: [
        { id: "assignment-1", roleId: "tech", roleKey: "TECNICO", roleName: "Técnico", rolePriority: 200, scopeType: "GLOBAL", scopeLabel: "Global · Global", countryId: null, teamId: null },
        { id: "assignment-2", roleId: "audit", roleKey: "AUDITOR", roleName: "Auditor", rolePriority: 100, scopeType: "GLOBAL", scopeLabel: "Global", countryId: null, teamId: null },
      ] }],
    };
    render(<TeamWorkspace model={model} />);
    const person = screen.getByRole("button", { name: /Ana Torres/ });
    expect(person.closest("tr")).toHaveTextContent("Técnico, Auditor");
    expect(person.closest("tr")).not.toHaveTextContent("Global · Global");
    fireEvent.click(person);
    fireEvent.click(screen.getByText("Ver asignaciones de acceso"));
    expect(screen.getByRole("button", { name: "Revocar Técnico" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Revocar Auditor" })).toBeVisible();
    expect(model.members[0].assignments?.[0].scopeLabel).toBe("Global · Global");
  });

  it("shows status, scoped roles and effective permissions in the user detail", () => {
    render(
      <TeamWorkspace
        model={{
          actorPriority: 500,
          canManageUsers: true,
          countries: [],
          currentUserId: "admin",
          isGlobalAdmin: true,
          members: [
            {
              accessStatus: "ACTIVE",
              activities: 2,
              assignments: [{ countryId: "country-pa", id: "assignment", roleId: "role-tech", roleKey: "TECNICO", roleName: "Técnico", rolePriority: 200, scopeLabel: "Panamá · Soporte técnico", scopeType: "TEAM", teamId: "team-pa" }],
              email: "ana@example.com",
              hasLocalCredential: true,
              id: "ana",
              name: "Ana Torres",
              nextAbsence: null,
              overrides: [],
              permissionScopes: [{ key: "TEAM:team-pa", label: "Panamá · Soporte técnico", permissions: [{ category: "Actividades", key: "activity:read", label: "Consultar actividades", source: "role" }] }],
            },
          ],
          permissions: [],
          roles: [],
        }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Ana Torres/ }));
    expect(screen.getByText("Detalle de usuario")).toBeVisible();
    expect(screen.getAllByText("Activo").length).toBeGreaterThan(0);
    expect(screen.getByRole("combobox", { name: "Sección del usuario" })).toBeVisible();
    fireEvent.click(screen.getByRole("tab", { name: "Acceso" }));
    expect(screen.getByText("Consultar actividades")).toBeVisible();
  });

  it("exposes create and edit identity flows only to a global administrator", () => {
    render(
      <TeamWorkspace
        model={{
          actorPriority: 500,
          canManageUsers: true,
          countries: [],
          currentUserId: "admin",
          isGlobalAdmin: true,
          members: [{
            accessStatus: "ACTIVE",
            activities: 0,
            assignments: [],
            email: "ana@example.com",
            hasLocalCredential: false,
            id: "ana",
            name: "Ana Torres",
            nextAbsence: null,
            overrides: [],
            permissionScopes: [],
          }],
          permissions: [],
          roles: [{ id: "role-tech", key: "TECNICO", name: "Técnico", priority: 200 }],
        }}
      />,
    );

    expect(screen.getByRole("button", { name: "Nuevo usuario" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /Ana Torres/ }));
    expect(screen.getByRole("button", { name: "Editar usuario" })).toBeVisible();
  });

  it("shows the administrator role when a global administrator edits access", async () => {
    render(
      <TeamWorkspace
        model={{
          actorPriority: 500,
          canManageUsers: true,
          countries: [],
          currentUserId: "admin",
          isGlobalAdmin: true,
          members: [{
            accessStatus: "ACTIVE",
            activities: 0,
            assignments: [{ countryId: null, id: "assignment", roleId: "role-tech", roleKey: "TECNICO", roleName: "Técnico", rolePriority: 200, scopeLabel: "Global", scopeType: "GLOBAL", teamId: null }],
            email: "ana@example.com",
            hasLocalCredential: false,
            id: "ana",
            name: "Ana Torres",
            nextAbsence: null,
            overrides: [],
            permissionScopes: [],
          }],
          permissions: [],
          roles: [
            { id: "role-admin", key: "ADMIN", name: "Administrador", priority: 500 },
            { id: "role-tech", key: "TECNICO", name: "Técnico", priority: 200 },
          ],
        }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Ana Torres/ }));
    fireEvent.click(screen.getByRole("tab", { name: "Configuración" }));
    fireEvent.click(screen.getByRole("combobox", { name: "Rol a asignar" }));

    expect(await screen.findByRole("option", { name: "Administrador" })).toBeVisible();
  });

  it("explains when a linked account cannot receive a Calendar-only password reset", async () => {
    vi.mocked(resetTemporaryPassword).mockResolvedValue({
      success: false,
      errorCode: "LEGACY_PASSWORD_MANAGED_EXTERNALLY",
    });
    render(
      <TeamWorkspace
        model={{
          actorPriority: 500,
          canManageUsers: true,
          countries: [],
          currentUserId: "admin",
          isGlobalAdmin: true,
          members: [{
            accessStatus: "ACTIVE",
            activities: 0,
            assignments: [],
            email: "ana@example.com",
            hasLocalCredential: true,
            id: "ana",
            name: "Ana Torres",
            nextAbsence: null,
            overrides: [],
            permissionScopes: [],
          }],
          permissions: [],
          roles: [],
        }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Ana Torres/ }));
    fireEvent.click(await screen.findByRole("tab", { name: "Configuración" }));
    fireEvent.click(await screen.findByRole("button", { name: "Contraseña temporal" }));
    fireEvent.click(screen.getByRole("button", { name: "Generar contraseña" }));

    await waitFor(() => expect(viewport.toastError).toHaveBeenCalledWith(
      "El restablecimiento de esta cuenta está temporalmente bloqueado para evitar desincronizar sus accesos.",
    ));
  });
});
