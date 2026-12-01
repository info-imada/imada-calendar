import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ changePassword: vi.fn(), signOut: vi.fn() }));
vi.mock("@/app/actions/authentication", () => ({ changePassword: mocks.changePassword }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock("next-auth/react", () => ({ signOut: mocks.signOut }));

import { ChangePasswordForm } from "@/features/authentication/change-password-form";

describe("ChangePasswordForm", () => {
  afterEach(cleanup);
  beforeEach(() => vi.clearAllMocks());

  it("uses new-password autofill and reveals both matching fields", () => {
    render(<ChangePasswordForm />);
    const password = screen.getByLabelText("Nueva contraseña");
    const confirmation = screen.getByLabelText("Confirmar contraseña");
    expect(password).toHaveAttribute("autocomplete", "new-password");
    expect(confirmation).toHaveAttribute("autocomplete", "new-password");
    fireEvent.click(screen.getByRole("button", { name: "Mostrar contraseñas" }));
    expect(password).toHaveAttribute("type", "text");
    expect(confirmation).toHaveAttribute("type", "text");
  });

  it("keeps submit disabled for a mismatch and associates the message with confirmation", () => {
    render(<ChangePasswordForm />);
    fireEvent.change(screen.getByLabelText("Nueva contraseña"), { target: { value: "long-password-123" } });
    fireEvent.change(screen.getByLabelText("Confirmar contraseña"), { target: { value: "different-password" } });
    expect(screen.getByRole("button", { name: "Guardar y continuar" })).toBeDisabled();
    expect(screen.getByLabelText("Confirmar contraseña")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("Las contraseñas todavía no coinciden.")).toHaveAttribute("id", "password-match");
  });

  it("keeps values after a server rejection and signs out after success", async () => {
    mocks.changePassword.mockResolvedValueOnce({ success: false, errorCode: "VALIDATION" }).mockResolvedValueOnce({ success: true });
    render(<ChangePasswordForm />);
    fireEvent.change(screen.getByLabelText("Nueva contraseña"), { target: { value: "long-password-123" } });
    fireEvent.change(screen.getByLabelText("Confirmar contraseña"), { target: { value: "long-password-123" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar y continuar" }));
    await waitFor(() => expect(screen.getByRole("alert")).toBeVisible());
    expect(screen.getByLabelText("Nueva contraseña")).toHaveValue("long-password-123");
    fireEvent.click(screen.getByRole("button", { name: "Guardar y continuar" }));
    await waitFor(() => expect(mocks.signOut).toHaveBeenCalledWith({ redirect: false }));
  });

  it("explains why a linked account cannot change only its Calendar password", async () => {
    mocks.changePassword.mockResolvedValue({
      success: false,
      errorCode: "LEGACY_PASSWORD_MANAGED_EXTERNALLY",
    });
    render(<ChangePasswordForm />);
    fireEvent.change(screen.getByLabelText("Nueva contraseña"), { target: { value: "long-password-123" } });
    fireEvent.change(screen.getByLabelText("Confirmar contraseña"), { target: { value: "long-password-123" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar y continuar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "El cambio de contraseña está temporalmente bloqueado para evitar desincronizar tus accesos. Contacta con un administrador.",
    );
  });
});
