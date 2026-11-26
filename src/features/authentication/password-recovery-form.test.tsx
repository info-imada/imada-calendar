import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/app/actions/password-recovery", () => ({
  requestHistoricalPasswordRecovery: vi.fn(), resetHistoricalPassword: vi.fn(),
}));

import { PasswordRecoveryForm } from "./password-recovery-form";

afterEach(() => { cleanup(); window.history.replaceState(null, "", "/recover-password"); });

it("removes the recovery token from browser history while keeping the form usable", async () => {
  window.history.replaceState(null, "", `/recover-password#${"a".repeat(43)}`);
  render(<PasswordRecoveryForm />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Cambiar contraseña" })).toBeVisible());
  expect(window.location.hash).toBe("");
});
