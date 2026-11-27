import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import NotFound from "./not-found";

afterEach(cleanup);
it("provides a named recovery path without relying on browser history", () => {
  render(<NotFound />);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("No encontramos esta página");
  expect(screen.getByRole("link", { name: "Ir al calendario" })).toHaveAttribute("href", "/calendar");
  expect(screen.getByRole("link", { name: "Registro de tarea" })).toHaveAttribute("href", "/work-logs");
});
