import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  updateMany: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({ notification: { updateMany: mocks.updateMany } }),
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

import {
  markAllNotificationsRead,
  markNotificationRead,
} from "@/app/actions/notifications";

describe("notification inbox actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCurrentUser.mockResolvedValue({ id: "calendar-user-1" });
    mocks.updateMany.mockResolvedValue({ count: 1 });
  });

  it("marks a single item read only when it belongs to the session user", async () => {
    await expect(markNotificationRead({ notificationId: "cmrl0x4sa000980o3h9q67awx" }))
      .resolves.toEqual({ success: true });

    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: {
        id: "cmrl0x4sa000980o3h9q67awx",
        userId: "calendar-user-1",
        readAt: null,
      },
      data: { readAt: expect.any(Date) },
    });
  });

  it("marks all unread items read using the authenticated user only", async () => {
    await expect(markAllNotificationsRead()).resolves.toEqual({ success: true });

    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: { userId: "calendar-user-1", readAt: null },
      data: { readAt: expect.any(Date) },
    });
  });

  it("does not mutate notifications without a session", async () => {
    mocks.getCurrentUser.mockResolvedValue(null);

    await expect(markAllNotificationsRead()).resolves.toEqual({ success: false, errorCode: "UNAUTHORIZED" });
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });
});
