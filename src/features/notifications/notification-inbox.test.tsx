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
    expect(screen.getAllByRole("button", { name: "Notificaciones" })).toHaveLength(2);
  });
});
