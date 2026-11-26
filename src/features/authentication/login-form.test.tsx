import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getCsrfToken: vi.fn(), signIn: vi.fn(), activateLegacyAccount: vi.fn() }));

vi.mock("next-auth/react", () => ({
  getCsrfToken: mocks.getCsrfToken,
  signIn: mocks.signIn,
}));
vi.mock("@/app/actions/legacy-activation", () => ({ activateLegacyAccount: mocks.activateLegacyAccount }));

import { LoginForm } from "@/features/authentication/login-form";

describe("LoginForm", () => {
  afterEach(cleanup);
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState({}, "", "/login");
    mocks.getCsrfToken.mockResolvedValue("test-csrf-token");
  });

  it("shows local credentials immediately", () => {
    render(<LoginForm />);

    expect(screen.getByLabelText("Correo electrónico")).toBeVisible();
    expect(screen.getByLabelText("Contraseña")).toBeVisible();
    expect(screen.getByPlaceholderText("nombre@empresa.com")).toBeVisible();
    expect(screen.getByPlaceholderText("Ingresa tu contraseña")).toBeVisible();
  });

  it("posts credentials through the CSRF-protected NextAuth callback", async () => {
    render(<LoginForm />);

    const submit = screen.getByRole("button", { name: "Iniciar sesión" });
    await waitFor(() => expect(submit).toBeEnabled());
    const form = submit.closest("form");
    expect(form).toHaveAttribute("method", "post");
    expect(form).toHaveAttribute("action", "/api/auth/callback/credentials");
    expect(form?.querySelector<HTMLInputElement>('input[name="csrfToken"]')).toHaveValue("test-csrf-token");
    expect(form?.querySelector<HTMLInputElement>('input[name="callbackUrl"]')).toHaveValue("/");
  });

  it("preserves a local activity deep link after sign-in", async () => {
    render(<LoginForm callbackUrl="/activities/activity-123" />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Iniciar sesión" })).toBeEnabled());
    expect(screen.getByDisplayValue("/activities/activity-123")).toHaveAttribute("name", "callbackUrl");
  });

  it.each([
    "https://outside.example/activities/1",
    "javascript:alert(1)",
    "//outside.example/path",
    "/%2foutside.example/path",
    "/%252foutside.example/path",
    "/%252525252foutside.example/path",
    "/%5coutside.example/path",
    "/calendar%0d%0aLocation: https://outside.example",
    "/calendar\\outside.example",
    "/calendar#fragment",
  ])("rejects an unsafe login return path: %s", async (callbackUrl) => {
    render(<LoginForm callbackUrl={callbackUrl} />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Iniciar sesión" })).toBeEnabled());
    expect(screen.getByDisplayValue("/")).toHaveAttribute("name", "callbackUrl");
  });

  it("shows an accessible Alert after NextAuth rejects local credentials", async () => {
    window.history.replaceState({}, "", "/login?error=CredentialsSignin");
    render(<LoginForm authenticationError />);

    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("El correo o la contraseña no son válidos."));
    expect(screen.getByRole("alert")).toHaveAttribute("data-slot", "alert");
  });

  it("toggles password visibility without submitting and keeps autofill hints", () => {
    render(<LoginForm />);
    const password = screen.getByLabelText("Contraseña");
    expect(screen.getByLabelText("Correo electrónico")).toHaveAttribute("autocomplete", "username");
    expect(password).toHaveAttribute("autocomplete", "current-password");
    fireEvent.change(password, { target: { value: "a-secret-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Mostrar contraseña" }));
    expect(password).toHaveAttribute("type", "text");
    expect(password).toHaveValue("a-secret-password");
    fireEvent.click(screen.getByRole("button", { name: "Ocultar contraseña" }));
    expect(password).toHaveAttribute("type", "password");
  });

  it("keeps the login action unavailable and explains a CSRF failure", async () => {
    mocks.getCsrfToken.mockRejectedValue(new Error("network"));
    render(<LoginForm />);
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("No fue posible completar la operación"));
    expect(screen.getByRole("button", { name: "Iniciar sesión" })).toBeDisabled();
  });

  it("shows activation failure without discarding entered credentials", async () => {
    mocks.activateLegacyAccount.mockResolvedValue({ success: false, errorCode: "ALREADY_ACTIVATED" });
    render(<LoginForm />);
    fireEvent.change(screen.getByLabelText("Correo electrónico"), { target: { value: "tecnico@example.com" } });
    fireEvent.change(screen.getByLabelText("Contraseña"), { target: { value: "a-secret-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Activar mi cuenta" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Esta cuenta ya fue activada"));
    expect(screen.getByLabelText("Correo electrónico")).toHaveValue("tecnico@example.com");
  });
});
