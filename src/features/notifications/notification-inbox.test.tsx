import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  markAllNotificationsRead: vi.fn().mockResolvedValue({ success: true }),
  markNotificationRead: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock("@/app/actions/notifications", () => ({
  markAllNotificationsRead: mocks.markAllNotificationsRead,
  markNotificationRead: mocks.markNotificationRead,
}));

import { NotificationInbox } from "@/features/notifications/notification-inbox";

const initialData = {
  unreadCount: 1,
  items: [{
    id: "cmrl0x4sa000980o3h9q67awx",
    title: "Actividad actualizada",
    body: "Se actualizó la actividad Visita técnica.",
    href: "/activities/cmrl0x4sa000980o3h9q67awx",
    readAt: null,
    createdAt: "2026-09-24T12:00:00.000Z",
  }],
};

describe("NotificationInbox", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => initialData }));
  });

  it("shows the unread badge and opens an item with its contextual navigation", async () => {
    render(<NotificationInbox initialData={initialData} />);

    expect(screen.getAllByRole("button", { name: /notificaciones, 1 sin leer/i })).toHaveLength(2);
    fireEvent.click(screen.getAllByRole("button", { name: /notificaciones, 1 sin leer/i })[0]);

    const item = await screen.findByRole("link", { name: /actividad actualizada/i });
    expect(item).toHaveAttribute("href", initialData.items[0].href);
    fireEvent.click(item);
    await waitFor(() => expect(mocks.markNotificationRead).toHaveBeenCalledWith({ notificationId: initialData.items[0].id }));
  });

  it("marks every visible unread notification as read", async () => {
    render(<NotificationInbox initialData={initialData} />);
    fireEvent.click(screen.getAllByRole("button", { name: /notificaciones, 1 sin leer/i })[0]);

    fireEvent.click(await screen.findByRole("button", { name: /marcar todas como leídas/i }));
    await waitFor(() => expect(mocks.markAllNotificationsRead).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole("link", { name: /actividad actualizada/i })).not.toHaveTextContent("No leída"));
    fireEvent.click(screen.getByRole("button", { name: "Cerrar notificaciones" }));
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Notificaciones" })).toHaveLength(2));
  });

  it("keeps unread items on a failed mutation and allows the operation to be retried", async () => {
    mocks.markAllNotificationsRead.mockRejectedValueOnce(new Error("offline"));
    render(<NotificationInbox initialData={initialData} />);
    fireEvent.click(screen.getAllByRole("button", { name: /notificaciones, 1 sin leer/i })[0]);
    const action = await screen.findByRole("button", { name: /marcar todas como leídas/i });
    fireEvent.click(action);
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(screen.getByRole("link", { name: /actividad actualizada/i })).toHaveTextContent("No leída");
    await waitFor(() => expect(action).toBeEnabled());
    fireEvent.click(action);
    await waitFor(() => expect(screen.getByRole("link", { name: /actividad actualizada/i })).not.toHaveTextContent("No leída"));
    fireEvent.click(screen.getByRole("button", { name: "Cerrar notificaciones" }));
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Notificaciones" })).toHaveLength(2));
  });

  it("shows unread items first with readable time and complete titles", async () => {
    vi.spyOn(Date, "now").mockReturnValue(new Date("2026-09-24T13:00:00.000Z").getTime());
    const data = {
      unreadCount: 1,
      items: [
        { ...initialData.items[0], id: "read-item", title: "Leída", readAt: "2026-09-24T12:05:00.000Z" },
        { ...initialData.items[0], id: "unread-item", title: "Actividad actualizada con una referencia muy extensa", readAt: null },
      ],
    };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => data }));
    render(<NotificationInbox initialData={data} />);
    fireEvent.click(screen.getAllByRole("button", { name: /notificaciones, 1 sin leer/i })[0]);
    const unread = await screen.findByRole("link", { name: /actividad actualizada con una referencia muy extensa/i });
    expect(unread).toHaveTextContent("No leída");
    expect(unread.querySelector("time")).toHaveAttribute("datetime", initialData.items[0].createdAt);
    await waitFor(() => expect(unread.querySelector("time")).toHaveTextContent("hace 1 h"));
    expect(unread.compareDocumentPosition(screen.getByRole("link", { name: /^leída/i })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("does not navigate to an unsafe href", async () => {
    const unsafe = { unreadCount: 1, items: [{ ...initialData.items[0], href: "javascript:alert(1)" }] };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => unsafe }));
    render(<NotificationInbox initialData={unsafe} />);
    fireEvent.click(screen.getAllByRole("button", { name: /notificaciones, 1 sin leer/i })[0]);
    expect(await screen.findByRole("button", { name: /actividad actualizada/i })).toBeVisible();
    expect(screen.queryByRole("link", { name: /actividad actualizada/i })).not.toBeInTheDocument();
  });

  it("shows empty and recoverable error states", async () => {
    const empty = { unreadCount: 0, items: [] };
    vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ ok: true, json: async () => empty }));
    render(<NotificationInbox initialData={empty} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Notificaciones" })[0]);
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudieron actualizar las notificaciones");
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("No tienes notificaciones recientes.")).toBeVisible();
  });

  it("opens and closes the mobile drawer with a named control", async () => {
    render(<NotificationInbox initialData={initialData} />);
    fireEvent.click(screen.getAllByRole("button", { name: /notificaciones, 1 sin leer/i })[1]);
    expect(await screen.findByRole("dialog")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar notificaciones" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});
