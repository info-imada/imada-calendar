import { waitFor, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { WorkLogEvidence } from "./work-log-evidence";

const attachments = [
  { id: "712", uploadUuid: "a", originalName: "retrato.jpg", mimeType: "image/jpeg", sizeBytes: 1024, referenceUrl: "https://private.example/never-use" },
  { id: "713", uploadUuid: "b", originalName: "revision.mp4", mimeType: "video/mp4", sizeBytes: 2048, referenceUrl: null },
  { id: "714", uploadUuid: "c", originalName: "informe.pdf", mimeType: "application/pdf", sizeBytes: 3072, referenceUrl: null },
];
afterEach(cleanup);

describe("WorkLogEvidence", () => {
  it("opens an enlarged image, announces loading and recovers after an image error", async () => {
    const user = userEvent.setup();
    render(<WorkLogEvidence attachments={attachments} source="CONTROL_HORARIO" workLogId="71" />);
    const trigger = screen.getByRole("button", { name: "Ampliar retrato.jpg" });
    await user.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "retrato.jpg" });
    expect(within(dialog).getByRole("status")).toHaveTextContent("Cargando imagen");
    const image = within(dialog).getByRole("img", { name: "retrato.jpg" });
    expect(image).toHaveAttribute("src", "/api/work-logs/71/attachments/712?source=CONTROL_HORARIO");
    fireEvent.error(image);
    expect(within(dialog).getByRole("alert")).toHaveTextContent("No fue posible cargar la imagen");
    await user.click(within(dialog).getByRole("button", { name: "Reintentar" }));
    fireEvent.load(within(dialog).getByRole("img", { name: "retrato.jpg" }));
    expect(within(dialog).queryByRole("alert")).not.toBeInTheDocument();
    expect(within(dialog).queryByText("Cargando imagen…")).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("navigates evidence with keyboard and keeps video and file downloads authenticated", async () => {
    const user = userEvent.setup();
    render(<WorkLogEvidence attachments={attachments} source="CONTROL_HORARIO" workLogId="71" />);
    await user.click(screen.getByRole("button", { name: "Ampliar retrato.jpg" }));
    await waitFor(() => expect(within(screen.getByRole("dialog")).getByRole("button", { name: "Cerrar" })).toHaveFocus());
    await user.keyboard("{ArrowRight}");
    let dialog = screen.getByRole("dialog", { name: "revision.mp4" });
    expect(dialog.querySelector("video")).toHaveAttribute("controls");
    const video = dialog.querySelector("video")!;
    expect(video).toHaveAttribute("src", "/api/work-logs/71/attachments/713?source=CONTROL_HORARIO");
    video.focus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("dialog", { name: "revision.mp4" })).toBeVisible();
    fireEvent.error(video);
    expect(within(dialog).getByRole("alert")).toHaveTextContent("No fue posible reproducir el vídeo");
    await user.click(within(dialog).getByRole("button", { name: "Siguiente evidencia" }));
    dialog = screen.getByRole("dialog", { name: "informe.pdf" });
    expect(within(dialog).getByRole("link", { name: /abrir archivo/i })).toHaveAttribute("href", "/api/work-logs/71/attachments/714?source=CONTROL_HORARIO");
    expect(document.body.innerHTML).not.toContain("private.example");
    expect(within(dialog).getByRole("button", { name: "Siguiente evidencia" })).toBeDisabled();
  });
});
