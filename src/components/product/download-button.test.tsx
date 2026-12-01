import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DownloadButton } from "./download-button";
const mocks = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast: mocks }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.clearAllMocks(); });
it("downloads a PDF without replacing the current document", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("pdf", { headers: { "content-type": "application/pdf" } })));
  const create = vi.fn().mockReturnValue("blob:synthetic");
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() }));
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  render(<DownloadButton href="/api/work-logs/1/pdf" filename="registro.pdf" />);
  fireEvent.click(screen.getByRole("button", { name: "Descargar PDF" }));
  await waitFor(() => expect(click).toHaveBeenCalledOnce());
  expect(mocks.success).toHaveBeenCalledWith("Descarga iniciada.");
  expect(screen.getByRole("button", { name: "Descargar PDF" })).toBeEnabled();
});
it("explains expired sessions without downloading login HTML", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ redirected: true, status: 200 }));
  render(<DownloadButton href="/api/work-logs/1/pdf" filename="registro.pdf" />);
  fireEvent.click(screen.getByRole("button", { name: "Descargar PDF" }));
  await waitFor(() => expect(mocks.error).toHaveBeenCalledWith(expect.stringContaining("sesión expiró")));
  expect(mocks.success).not.toHaveBeenCalled();
});
