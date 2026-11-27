import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { WorkLogFilters } from "@/features/work-logs/work-log-filters";

describe("WorkLogFilters", () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
  beforeEach(() => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: !query.includes("max-width: 1279px"),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      onchange: null,
      dispatchEvent: vi.fn(),
    }));
  });

  it("keeps secondary filters progressive on desktop", async () => {
    const user = userEvent.setup();
    render(
      <WorkLogFilters
        onChange={vi.fn()}
        value={{ dateFrom: "", dateTo: "", reference: "", status: "" }}
      />,
    );

    expect(document.querySelectorAll("select")).toHaveLength(0);
    expect(screen.queryByRole("combobox", { name: /estado/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /desde/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: /origen/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /mostrar filtros/i }));
    expect(screen.getByRole("combobox", { name: /estado/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /desde/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /hasta/i })).toBeInTheDocument();
  });

  it.each([767, 768, 1279])("keeps secondary filters in a drawer at %i px", async (width) => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("max-width: 1279px") && width < 1280, media: query,
      addEventListener: vi.fn(), removeEventListener: vi.fn(),
      addListener: vi.fn(), removeListener: vi.fn(),
    }));
    const user = userEvent.setup();
    render(<WorkLogFilters onChange={vi.fn()} value={{ dateFrom: "", dateTo: "", reference: "", status: "" }} />);

    expect(screen.getByRole("textbox", { name: /Modelo o serie/ })).toBeVisible();
    expect(screen.getByRole("button", { name: /abrir filtros/i })).toBeVisible();
    expect(screen.queryByRole("combobox", { name: "Estado" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Desde" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /abrir filtros/i }));
    expect(screen.getByRole("combobox", { name: "Estado" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Desde" })).toBeVisible();
  });
});
