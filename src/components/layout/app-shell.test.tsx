import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AppShell } from "@/components/layout/app-shell";

const mockUsePathname = vi.fn(() => "/calendar");

vi.mock("next/navigation", () => ({
  usePathname: () => mockUsePathname(),
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));

const mockUseViewportMode = vi.fn<() => "mobile" | "tablet" | "desktop">(() => "mobile");

vi.mock("@/hooks/use-mobile", () => ({
  useIsMobile: () => false,
  useViewportMode: () => mockUseViewportMode(),
}));

vi.mock("next-auth/react", () => ({ signOut: vi.fn() }));

const user = { email: "ana@combilift.com", name: "Ana Torres" };

describe("AppShell", () => {
  beforeEach(() => {
    mockUsePathname.mockReturnValue("/calendar");
    mockUseViewportMode.mockReturnValue("mobile");
  });
  afterEach(() => cleanup());

  it("uses the ShadCN sidebar contract and marks the current route", () => {
    render(<AppShell canAccessAdministration={false} canAccessTeam user={user}><p>Contenido operativo</p></AppShell>);

    expect(screen.getAllByRole("link", { name: "Calendario" }).every((link) => link.getAttribute("aria-current") === "page")).toBe(true);
    expect(screen.getByText("Contenido operativo")).toBeVisible();
    expect(screen.getByTestId("mobile-brand")).toBeVisible();
    expect(screen.getByRole("button", { name: "Más" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Abrir notificaciones" })).not.toBeInTheDocument();
    expect(screen.queryByText("Equipo disponible")).not.toBeInTheDocument();
  });

  it("groups identity, appearance and session actions in the mobile account drawer", async () => {
    render(<AppShell canAccessAdministration={false} canAccessTeam user={user}><p>Contenido</p></AppShell>);

    fireEvent.click(screen.getByRole("button", { name: "Más" }));
    const account = within(await screen.findByRole("dialog", { name: "Mi cuenta" }));
    expect(account.getByText(user.email)).toBeVisible();
    expect(account.getByRole("link", { name: "Cambiar contraseña" })).toHaveAttribute("href", "/change-password");
    expect(account.getByRole("button", { name: "Cambiar tema" })).toHaveTextContent("Apariencia");
    expect(account.getByRole("button", { name: "Cerrar sesión" })).toBeVisible();
  });

  it("keeps management routes in the same navigation hierarchy", () => {
    mockUsePathname.mockReturnValue("/settings");
    render(<AppShell canAccessAdministration canAccessTeam user={user}><p>Administración</p></AppShell>);

    expect(screen.getAllByRole("link", { name: "Administración" }).every((link) => link.getAttribute("aria-current") === "page")).toBe(true);
    expect(screen.getByRole("navigation", { name: "Navegación principal" })).toBeVisible();
  });

  it("hides administration without effective access and removes the duplicate Activities route", () => {
    render(<AppShell canAccessAdministration={false} canAccessTeam user={user}><p>Calendario</p></AppShell>);

    expect(screen.queryByRole("link", { name: "Administración" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Actividades" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Agenda" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Calendario" })).not.toHaveLength(0);
  });

  it("provides the primary destinations in a mobile navigation landmark", () => {
    render(<AppShell canAccessAdministration canAccessTeam user={user}><p>Calendario</p></AppShell>);

    const mobileNavigation = screen.getByRole("navigation", { name: "Navegación móvil" });
    expect(mobileNavigation).toHaveTextContent("Agenda");
    expect(mobileNavigation).toHaveTextContent("Equipo");
    expect(mobileNavigation).toHaveTextContent("Más");
    expect(screen.getByTestId("app-shell")).toHaveAttribute("data-viewport-mode", "mobile");
  });

  it("keeps a compact rail contract for tablet and a full sidebar contract for desktop", () => {
    mockUseViewportMode.mockReturnValue("tablet");
    const { rerender } = render(<AppShell canAccessAdministration canAccessTeam user={user}><p>Calendario</p></AppShell>);
    expect(screen.getByTestId("app-shell")).toHaveAttribute("data-viewport-mode", "tablet");

    mockUseViewportMode.mockReturnValue("desktop");
    rerender(<AppShell canAccessAdministration canAccessTeam user={user}><p>Calendario</p></AppShell>);
    expect(screen.getByTestId("app-shell")).toHaveAttribute("data-viewport-mode", "desktop");
  });

  it("hides Team when effective permissions do not allow consultation", () => {
    render(<AppShell canAccessAdministration={false} canAccessTeam={false} user={user}><p>Calendario</p></AppShell>);
    expect(screen.queryByRole("link", { name: "Equipo" })).not.toBeInTheDocument();
  });

  it("marks the current module in the dock without duplicating its title", () => {
    mockUsePathname.mockReturnValue("/work-logs");
    render(<AppShell canAccessAdministration={false} canAccessTeam canAccessWorkLogs user={user}><p>Formulario</p></AppShell>);
    expect(screen.queryByTestId("app-module-title")).not.toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Navegación móvil" })).toHaveTextContent("Registro");
    expect(screen.getByRole("navigation", { name: "Navegación móvil" }).querySelector('a[aria-label="Registro de tarea"]')).toHaveAttribute("aria-current", "page");
  });

  it("uses IMADA branding rather than repeating the page heading in the mobile masthead", () => {
    render(<AppShell canAccessAdministration={false} canAccessTeam user={user}><p>Contenido</p></AppShell>);
    expect(screen.getByTestId("mobile-brand").querySelector('[role="img"]')).toHaveAccessibleName("IMADA");
    const sidebarLink = screen.getByRole("link", { name: "Ir al Calendario" });
    expect(sidebarLink.querySelectorAll('img[alt=""]')).toHaveLength(2);
    expect(sidebarLink.querySelector('[role="img"]')).toBeNull();
  });

  it("shares the authorized destinations in the required order", () => {
    render(<AppShell canAccessAdministration canAccessTeam canAccessWorkLogs user={user}><p>Inicio</p></AppShell>);
    for (const name of ["Navegación principal", "Navegación móvil"]) {
      const links = screen.getByRole("navigation", { name }).querySelectorAll("a");
      expect([...links].map((link) => link.getAttribute("href"))).toEqual([
        "/work-logs", "/calendar", "/team", "/settings",
      ]);
    }
  });
});


describe("Direction C navigation", () => {
  afterEach(() => { cleanup(); localStorage.clear(); });
  it("opens the tablet navigation as an accessible overlay and closes with Escape", async () => {
    mockUseViewportMode.mockReturnValue("tablet");
    render(<AppShell canAccessAdministration canAccessTeam user={user}><p>Contenido</p></AppShell>);
    fireEvent.click(screen.getByRole("button", { name: "Expandir navegación" }));
    expect(await screen.findByRole("dialog", { name: "Navegación" })).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("dialog", { name: "Navegación" }), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Navegación" })).not.toBeInTheDocument());
  });
  it("persists the desktop preference without remounting page content", () => {
    mockUseViewportMode.mockReturnValue("desktop");
    const { rerender } = render(<AppShell canAccessAdministration canAccessTeam user={user}><input aria-label="Borrador" defaultValue="Trabajo" /></AppShell>);
    const draft = screen.getByRole("textbox", { name: "Borrador" });
    fireEvent.click(screen.getByRole("button", { name: "Contraer navegación" }));
    expect(localStorage.getItem("imada:sidebar-collapsed")).toBe("true");
    mockUseViewportMode.mockReturnValue("tablet");
    rerender(<AppShell canAccessAdministration canAccessTeam user={user}><input aria-label="Borrador" defaultValue="Trabajo" /></AppShell>);
    expect(screen.getByRole("textbox", { name: "Borrador" })).toBe(draft);
  });
});
