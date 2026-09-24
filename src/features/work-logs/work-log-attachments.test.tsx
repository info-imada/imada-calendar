import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { WorkLogAttachments } from "@/features/work-logs/work-log-attachments";

describe("WorkLogAttachments", () => {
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

    expect(screen.getByRole("button", { name: "Abrir cámara" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Adjuntar archivos" })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Abrir cámara" }));

    expect(screen.getByRole("button", { name: "Tomar foto" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Grabar vídeo" })).toBeVisible();
    expect(document.querySelector('input[data-capture="photo"]')).toHaveAttribute("capture", "environment");
    expect(document.querySelector('input[data-capture="video"]')).toHaveAttribute("accept", expect.stringContaining("video/mp4"));
  });
});
