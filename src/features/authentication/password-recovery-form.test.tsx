import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/app/actions/password-recovery", () => ({
  requestHistoricalPasswordRecovery: vi.fn(), resetHistoricalPassword: vi.fn(),
}));

import { resetHistoricalPassword } from "@/app/actions/password-recovery";
import { PasswordRecoveryForm } from "./password-recovery-form";

afterEach(() => { cleanup(); window.history.replaceState(null, "", "/recover-password"); });

it("removes the recovery token from browser history while keeping the form usable", async () => {
  window.history.replaceState(null, "", `/recover-password#${"a".repeat(43)}`);
  render(<PasswordRecoveryForm />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Cambiar contraseña" })).toBeVisible());
  expect(window.location.hash).toBe("");
});

it("offers a new request immediately when the link is malformed", async () => {
  window.history.replaceState(null, "", "/recover-password#invalid-link");
  render(<PasswordRecoveryForm />);
  expect(await screen.findByRole("alert")).toHaveTextContent("El enlace no es válido");
  expect(screen.queryByLabelText("Nueva contraseña")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Enviar enlace" })).toBeEnabled();
});

it("lets the user request a new link when the server rejects the reset", async () => {
  vi.mocked(resetHistoricalPassword).mockResolvedValueOnce({ success: false });
  window.history.replaceState(null, "", `/recover-password#${"a".repeat(43)}`);
  render(<PasswordRecoveryForm />);
  fireEvent.change(await screen.findByLabelText("Nueva contraseña"), { target: { value: "synthetic-password-123" } });
  fireEvent.change(screen.getByLabelText("Confirma la contraseña"), { target: { value: "synthetic-password-123" } });
  fireEvent.click(screen.getByRole("button", { name: "Cambiar contraseña" }));
  fireEvent.click(await screen.findByRole("button", { name: "Solicitar otro enlace" }));
  expect(screen.queryByLabelText("Nueva contraseña")).not.toBeInTheDocument();
  expect(screen.getByLabelText("Correo electrónico")).toHaveFocus();
});

it("reopens a token after completion instead of retaining the done screen", async () => {
  vi.mocked(resetHistoricalPassword).mockResolvedValue({ success: true });
  window.history.replaceState(null, "", `/recover-password#${"a".repeat(43)}`);
  render(<PasswordRecoveryForm />);
  await screen.findByLabelText("Nueva contraseña");
  expect(screen.queryByText("Introduce tu correo para recibir un enlace.")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Nueva contraseña"), { target: { value: "synthetic-password-123" } });
  fireEvent.change(screen.getByLabelText("Confirma la contraseña"), { target: { value: "synthetic-password-123" } });
  fireEvent.submit(screen.getByRole("button", { name: "Cambiar contraseña" }).closest("form")!);
  await screen.findByText("Contraseña actualizada. Ya puedes iniciar sesión.");
  window.history.replaceState(null, "", `/recover-password#${"b".repeat(43)}`);
  fireEvent(window, new HashChangeEvent("hashchange"));
  await screen.findByLabelText("Nueva contraseña");
  expect(screen.getByLabelText("Nueva contraseña")).toHaveValue("");
});
