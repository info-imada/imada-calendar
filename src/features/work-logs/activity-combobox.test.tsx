import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { ActivityCombobox } from "@/features/work-logs/activity-combobox";
import type { WorkLogActivityOption } from "@/features/work-logs/work-log-types";

vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);
  vi.stubGlobal("scrollIntoView", vi.fn());
  HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterAll(() => vi.unstubAllGlobals());
afterAll(() => {
  HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
});
afterEach(cleanup);

const activities: WorkLogActivityOption[] = [
  {
    id: "activity-1",
    title: "Revisión de montacargas",
    startsAt: "2026-09-03T10:00:00.000Z",
    endsAt: "2026-09-03T12:00:00.000Z",
    country: { id: "country-1", code: "PA", name: "Panamá" },
    team: { id: "team-1", name: "Taller" },
    customer: { id: "customer-1", name: "IMADA", code: null, isActive: true },
    assignedTo: { id: "technician-1", name: "Técnico", email: "tech@example.com" },
    status: { code: "PLANNED", name: "Planificada", color: "#2563eb" },
    priority: { code: "HIGH", name: "Alta", color: "#f59e0b", level: 3 },
    partNumber: "IMADA-12345",
  },
  {
    id: "activity-2",
    title: "Diagnóstico eléctrico",
    startsAt: "2026-09-04T10:00:00.000Z",
    endsAt: "2026-09-04T12:00:00.000Z",
    country: { id: "country-2", code: "ES", name: "España" },
    team: null,
    customer: null,
    assignedTo: { id: "technician-1", name: "Técnico", email: "tech@example.com" },
    status: { code: "IN_PROGRESS", name: "En progreso", color: "#d97706" },
    priority: { code: "MEDIUM", name: "Media", color: "#64748b", level: 2 },
    partNumber: null,
  },
];

describe("ActivityCombobox", () => {
  it("marks only the linked activity when the active keyboard option changes", () => {
    const onValueChange = vi.fn();
    render(<ActivityCombobox activities={activities} onValueChange={onValueChange} value="activity-2" />);
    fireEvent.click(screen.getByRole("combobox", { name: "Actividad para registrar" }));
    const first = screen.getByRole("option", { name: /Revisión de montacargas/ });
    const selected = screen.getByRole("option", { name: /Diagnóstico eléctrico/ });
    expect(first).toHaveAttribute("data-checked", "false");
    expect(selected).toHaveAttribute("data-checked", "true");
    fireEvent.pointerMove(first);
    expect(selected).toHaveAttribute("data-checked", "true");
    expect(onValueChange).not.toHaveBeenCalled();
  });
  it("filters rich assigned activity options through the accessible combobox", () => {
    const onValueChange = vi.fn();
    render(<ActivityCombobox activities={activities} onValueChange={onValueChange} value="" />);

    fireEvent.click(screen.getByRole("combobox", { name: "Actividad para registrar" }));
    fireEvent.change(screen.getByPlaceholderText("Buscar por actividad, cliente o país"), {
      target: { value: "eléctrico" },
    });
    expect(screen.getByText("Diagnóstico eléctrico")).toBeInTheDocument();
    expect(screen.queryByText("Revisión de montacargas")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Diagnóstico eléctrico"));

    expect(onValueChange).toHaveBeenCalledWith("activity-2");
  });

  it("shows a short customer name while still matching the raw customer name", () => {
    const activity = activities[0]!;
    render(<ActivityCombobox activities={[{ ...activity, customer: { id: "customer-1", name: "IMADA — Control Horario", code: null, isActive: true } }]} onValueChange={vi.fn()} value="activity-1" />);

    expect(screen.getByRole("combobox", { name: "Actividad para registrar" })).toHaveTextContent("IMADA");
    expect(screen.getByRole("combobox", { name: "Actividad para registrar" })).not.toHaveTextContent("Control Horario");
    fireEvent.click(screen.getByRole("combobox", { name: "Actividad para registrar" }));
    expect(screen.getByText(/IMADA · Panamá/)).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Buscar por actividad, cliente o país"), { target: { value: "Control Horario" } });
    expect(screen.getByText("Revisión de montacargas")).toBeInTheDocument();
  });
});
