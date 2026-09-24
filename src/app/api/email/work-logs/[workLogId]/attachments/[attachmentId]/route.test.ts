import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  headR2Object: vi.fn(),
  getWorkLogAttachmentDownloadUrl: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({ workLogAttachment: { findFirst: vi.fn() } }),
}));
vi.mock("@/lib/storage/r2", () => ({
  headR2Object: mocks.headR2Object,
  getWorkLogAttachmentDownloadUrl: mocks.getWorkLogAttachmentDownloadUrl,
}));

import { GET } from "@/app/api/email/work-logs/[workLogId]/attachments/[attachmentId]/route";

describe("email work-log attachment capability", () => {
  it("rejects an expired shared capability before any R2 or Prisma lookup", async () => {
    const response = await GET(
      new Request("https://calendar.example.com/api/email/work-logs/71/712/attachments?source=CONTROL_HORARIO&expires=1&token=invalid"),
      { params: Promise.resolve({ workLogId: "71", attachmentId: "712" }) },
    );

    expect(response.status).toBe(403);
    expect(mocks.headR2Object).not.toHaveBeenCalled();
  });
});
