import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { WorkLogAttachments } from "@/features/work-logs/work-log-attachments";

describe("WorkLogAttachments", () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
  beforeEach(() => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("max-width"),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    }));
    vi.stubGlobal("ResizeObserver", class {
      disconnect() {}
      observe() {}
      unobserve() {}
    });
  });

  it("offers accessible camera actions for a photo and a video while preserving the file picker", () => {
    render(<WorkLogAttachments attachments={[]} onChange={vi.fn()} workLogId="work-log-1" />);

    expect(screen.getByRole("button", { name: "Cámara" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Archivos" })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Cámara" }));

    expect(screen.getByRole("button", { name: "Tomar foto" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Grabar vídeo" })).toBeVisible();
    expect(document.querySelector('input[data-capture="photo"]')).toHaveAttribute("capture", "environment");
    expect(document.querySelector('input[data-capture="video"]')).toHaveAttribute("accept", expect.stringContaining("video/mp4"));
  });

  it("renders image previews and a direct video link using the explicit work-log source", () => {
    render(<WorkLogAttachments attachments={[
      { id: "712", uploadUuid: "upload-712", originalName: "evidence.jpg", mimeType: "image/jpeg", sizeBytes: 1024, referenceUrl: null },
      { id: "713", uploadUuid: "upload-713", originalName: "walkthrough.mp4", mimeType: "video/mp4", sizeBytes: 2048, referenceUrl: null },
    ]} onChange={vi.fn()} source="CONTROL_HORARIO" workLogId="71" />);

    expect(screen.getByRole("img", { name: /vista previa de evidence\.jpg/i })).toHaveAttribute("src", "/api/work-logs/71/attachments/712?source=CONTROL_HORARIO");
    expect(screen.getByRole("link", { name: /abrir vídeo: walkthrough\.mp4/i })).toHaveAttribute("href", "/api/work-logs/71/attachments/713?source=CONTROL_HORARIO");
  });

  it("keeps evidence available to inspect while upload controls are read-only", () => {
    render(<WorkLogAttachments attachments={[
      { id: "712", uploadUuid: "upload-712", originalName: "evidence.jpg", mimeType: "image/jpeg", sizeBytes: 1024, referenceUrl: null },
    ]} onChange={vi.fn()} readOnly source="CONTROL_HORARIO" workLogId="71" />);

    expect(screen.getByRole("button", { name: "Cámara" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Archivos" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Ampliar evidence.jpg" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Ampliar evidence.jpg" }));
    expect(screen.getByRole("dialog", { name: "evidence.jpg" })).toBeVisible();
  });

  it("announces upload progress and keeps the source-qualified attachment IDs", async () => {
    let finishUpload: ((response: { ok: boolean }) => void) | undefined;
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ attachmentId: "712", uploadUrl: "https://upload.example/712", requiresConfirmation: true }) })
      .mockImplementationOnce(() => new Promise((resolve) => { finishUpload = resolve; }))
      .mockResolvedValueOnce({ ok: true });
    vi.stubGlobal("fetch", fetchMock);
    const onChange = vi.fn();
    render(<WorkLogAttachments attachments={[]} onChange={onChange} source="CONTROL_HORARIO" workLogId="71" />);

    fireEvent.change(document.querySelector('input[id="work-log-files-71"]')!, { target: { files: [new File(["image"], "evidence.jpg", { type: "image/jpeg" })] } });
    await waitFor(() => expect(screen.getByRole("status", { name: "Estado de carga de adjuntos" })).toHaveTextContent("Subiendo 1 de 1"));
    finishUpload?.({ ok: true });
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(["712"]));
    expect(screen.getByRole("status", { name: "Estado de carga de adjuntos" })).toHaveTextContent("1 archivo añadido");
    expect(fetchMock).toHaveBeenNthCalledWith(3, "/api/work-logs/attachments/presign", expect.objectContaining({ body: expect.stringContaining('"action":"confirm"') }));
  });
});
