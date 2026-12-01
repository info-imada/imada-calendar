import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CollectionPagination } from "./collection-pagination";
afterEach(cleanup);
it.each([0, 1, 20, 100, 501])("supports %i results and bounded numeric navigation", total => {
  const onPage = vi.fn();
  render(<CollectionPagination label="Resultados" page={1} pageCount={Math.max(1, Math.ceil(total / 12))} total={total} canNext={total > 12} onNext={vi.fn()} onPrevious={vi.fn()} onPage={onPage} />);
  expect(screen.getByRole("button", { name: "Página anterior" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Página 1" })).toHaveAttribute("aria-current", "page");
  if (total > 12) { fireEvent.click(screen.getByRole("button", { name: "Página 2" })); expect(onPage).toHaveBeenCalledWith(2); }
  expect(within(screen.getByRole("navigation")).getAllByRole("button").length).toBeLessThanOrEqual(7);
});
it("does not invent arbitrary pages for cursor collections", () => {
  render(<CollectionPagination label="Historial" page={3} canNext={false} canPrevious onNext={vi.fn()} onPrevious={vi.fn()} />);
  expect(screen.queryByRole("button", { name: "Página 1" })).not.toBeInTheDocument();
  expect(screen.getByText("Página 3")).toBeVisible();
  expect(screen.getByRole("button", { name: "Página siguiente" })).toBeDisabled();
});
