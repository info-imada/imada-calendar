import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PriorityBadge, StatusBadge, UserAvatar } from "@/components/product/badges";
import { ResponsiveDataView } from "@/components/product/data-view";
import { DetailHeader, MetadataRow } from "@/components/product/detail-header";
import { FormActions, FormSection, StickyFormActions } from "@/components/product/forms";
import { MobileActionBar } from "@/components/product/mobile-action-bar";
import {
  FilterBar,
  OperationalToolbar,
  ResponsiveToolbar,
  PageContainer,
  PageHeader,
  StatSummary,
} from "@/components/product/page";
import { EmptyState, ErrorState, LoadingState } from "@/components/product/states";

vi.mock("@/hooks/use-mobile", () => ({
  useIsMobile: () => false,
}));

describe("product presentation components", () => {
  afterEach(() => cleanup());

  it("provides one semantic page hierarchy and compact operational metrics", () => {
    render(
      <PageContainer>
        <PageHeader
          description="Coordina el trabajo de campo."
          eyebrow="Operación"
          title="Agenda del equipo"
        />
        <StatSummary
          items={[
            { helper: "Programadas para hoy", label: "Actividades", value: 5 },
            { helper: "Requieren coordinación", label: "Sin asignar", value: 1 },
          ]}
        />
      </PageContainer>,
    );

    expect(screen.getByRole("heading", { level: 1, name: "Agenda del equipo" })).toBeVisible();
    expect(screen.getByText("Actividades")).toBeVisible();
    expect(screen.getByText("5")).toHaveClass("tabular-nums");
  });

  it("renders the compact header and KPI pill variants", () => {
    render(
      <>
        <PageHeader density="compact" description="Descripción" eyebrow="OPERACIÓN" title="Agenda" />
        <StatSummary items={[{ label: "Hoy", value: 3 }]} variant="pills" />
      </>,
    );

    expect(screen.getByRole("heading", { name: "Agenda" })).toHaveClass("page-heading-compact");
    expect(screen.getByRole("heading", { name: "Agenda" }).closest("header")).toHaveClass("page-header-compact");
    expect(screen.getByText("Hoy").closest("[data-slot=stat-pill]")).toHaveClass("stat-pill");
  });

  it("supports concise mobile copy and a semantic primary-action slot", () => {
    render(
      <PageHeader
        actions={<button type="button">Nueva actividad</button>}
        description="Coordina la carga operativa del equipo durante la semana."
        mobileDescription="Coordina la carga del equipo."
        title="Calendario operativo"
      />,
    );

    expect(screen.getByTestId("page-header-mobile-description")).toHaveTextContent("Coordina la carga del equipo.");
    expect(screen.getByTestId("page-header-actions")).toHaveAttribute("data-primary-action", "true");
  });

  it("keeps primary actions reachable without forcing every action onto a new row", () => {
    render(
      <PageHeader
        actions={<button type="button">Nueva actividad</button>}
        description="Coordina el trabajo de campo."
        title="Agenda"
      />,
    );

    expect(screen.getByTestId("page-header-actions")).toHaveClass("*:flex-1", "sm:*:flex-none");
  });

  it("separates toolbar context from controls without a card surface", () => {
    render(
      <OperationalToolbar
        context={<button type="button">Lista</button>}
        label="Herramientas de agenda"
        meta={<span>4 actividades</span>}
      >
        <input aria-label="Buscar agenda" />
      </OperationalToolbar>,
    );

    const toolbar = screen.getByRole("toolbar", {
      name: "Herramientas de agenda",
    });

    expect(toolbar).toHaveAttribute("data-slot", "operational-toolbar");
    expect(toolbar).not.toHaveClass("card-enterprise");
    expect(toolbar.querySelector('[data-slot="operational-toolbar-context"]')).toBeTruthy();
    expect(toolbar.querySelector('[data-slot="operational-toolbar-controls"]')).toBeTruthy();
  });

  it("supports a compact unboxed section and shared sticky actions", () => {
    render(<>
      <FormSection surface="plain" title="Datos"><p>Contenido</p></FormSection>
      <StickyFormActions><button type="button">Guardar</button></StickyFormActions>
      <ResponsiveToolbar label="Acciones"><button type="button">Buscar</button></ResponsiveToolbar>
    </>);
    expect(screen.getByRole("heading", { name: "Datos" }).closest("section")).not.toHaveClass("border");
    expect(screen.getByRole("button", { name: "Guardar" }).parentElement).toHaveClass("sticky");
    expect(screen.getByRole("toolbar", { name: "Acciones" })).toBeVisible();
  });

  it("does not reintroduce a card through the compact density on a plain section", () => {
    render(<FormSection density="compact" surface="plain" title="Identidad">Campo</FormSection>);
    expect(screen.getByRole("heading", { name: "Identidad" }).closest("section")).not.toHaveClass("form-section-compact");
  });

  it("keeps desktop filters transparent and padding-free", () => {
    render(
      <FilterBar title="Filtros de actividades">
        <input aria-label="Buscar actividades" />
      </FilterBar>,
    );

    const filters = screen.getByLabelText("Filtros de actividades");
    expect(filters).not.toHaveClass("card-enterprise");
    expect(filters).toHaveClass("bg-transparent", "p-0");
  });

  it("exposes progressive filter count and an accessible trigger", () => {
    render(
      <FilterBar activeCount={2} progressive label="Más filtros" title="Filtros de agenda">
        <input aria-label="Estado" />
      </FilterBar>,
    );

    expect(screen.getByRole("button", { name: "Más filtros (2)" })).toHaveAttribute("data-active-count", "2");
  });

  it("exposes explicit desktop and mobile data representations", () => {
    render(
      <ResponsiveDataView
        desktop={<div>Tabla operativa</div>}
        mobile={<div>Tarjetas operativas</div>}
      />,
    );

    expect(screen.getByTestId("desktop-data-view")).toHaveClass("hidden", "min-[1280px]:block");
    expect(screen.getByTestId("mobile-data-view")).toHaveClass("min-[1280px]:hidden");
  });

  it("renders source-neutral metadata and a mobile action bar", () => {
    render(
      <>
        <DetailHeader eyebrow="Registro" title="Jornada de mantenimiento" description="Trabajo realizado" />
        <MetadataRow items={[{ label: "Cliente", value: "IMADA" }, { label: "Estado", value: "Completada" }]} />
        <MobileActionBar label="Acciones de jornada" primary={<button type="button">Finalizar</button>} />
      </>,
    );

    expect(screen.getByRole("heading", { level: 2, name: "Jornada de mantenimiento" })).toBeVisible();
    expect(screen.getByText("Cliente").closest("dl")).toBeTruthy();
    expect(screen.getByRole("group", { name: "Acciones de jornada" })).toBeVisible();
  });

  it("centralizes semantic badges, avatars and form layout", () => {
    render(
      <>
        <StatusBadge label="En progreso" tone="warning" />
        <PriorityBadge label="Crítica" tone="critical" />
        <UserAvatar name="Camila Rojas" />
        <FormSection description="Datos principales" title="Detalles">
          <p>Campos</p>
        </FormSection>
        <FormActions><button type="button">Cancelar</button></FormActions>
      </>,
    );

    expect(screen.getByText("En progreso")).toHaveClass("status-warning");
    expect(screen.getByText("Crítica")).toHaveClass("status-critical");
    expect(screen.getByText("CR")).toBeVisible();
    expect(screen.getByRole("heading", { level: 2, name: "Detalles" })).toBeVisible();
  });

  it("uses designed empty, loading and error states", () => {
    render(
      <>
        <EmptyState description="Cambia los filtros." title="Sin resultados" />
        <LoadingState label="Cargando agenda" />
        <ErrorState description="Vuelve a intentarlo." title="No fue posible cargar" />
      </>,
    );

    expect(screen.getByRole("status", { name: "Cargando agenda" })).toBeVisible();
    expect(screen.getByRole("alert")).toHaveTextContent("No fue posible cargar");
  });
});
