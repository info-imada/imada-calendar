import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getAuthenticationState: vi.fn(), getCsrfToken: vi.fn(), signOut: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getAuthenticationState: mocks.getAuthenticationState }));
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(`REDIRECT:${path}`); } }));
vi.mock("next-auth/react", () => ({ getCsrfToken: mocks.getCsrfToken, signOut: mocks.signOut }));
vi.mock("@/app/actions/legacy-activation", () => ({ activateLegacyAccount: vi.fn() }));

import AccessPendingPage from "@/app/(auth)/access-pending/page";
import ChangePasswordPage from "@/app/(auth)/change-password/page";
import LoginPage from "@/app/(auth)/login/page";

describe("auth pages", () => {
  afterEach(cleanup);
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCsrfToken.mockResolvedValue("csrf");
  });

  it("uses the same IMADA identity on all three pages", async () => {
    mocks.getAuthenticationState.mockResolvedValueOnce({ accessDecision: "PENDING" }).mockResolvedValueOnce({ accessDecision: "ACTIVE", mustChangePassword: true });
    for (const page of [
      await LoginPage({ searchParams: Promise.resolve({}) }),
      await AccessPendingPage(),
      await ChangePasswordPage(),
    ]) {
      const view = render(page);
      expect(screen.getByRole("img", { name: "IMADA" })).toBeVisible();
      expect(screen.getByRole("heading", { level: 1 })).toBeVisible();
      view.unmount();
    }
  });

  it("keeps pending access on its status page and redirects active users", async () => {
    mocks.getAuthenticationState.mockResolvedValueOnce({ accessDecision: "PENDING" }).mockResolvedValueOnce({ accessDecision: "ACTIVE", mustChangePassword: true });
    render(await AccessPendingPage());
    expect(screen.getByRole("heading", { name: "Tu acceso está pendiente" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Cerrar sesión" })).toBeVisible();
    await expect(AccessPendingPage()).rejects.toThrow("REDIRECT:/change-password");
  });

  it("keeps suspended users outside the password change page", async () => {
    mocks.getAuthenticationState.mockResolvedValue({ accessDecision: "DENIED" });
    await expect(ChangePasswordPage()).rejects.toThrow("REDIRECT:/login");
  });
});
