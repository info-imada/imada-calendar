import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { WorkLogDetail } from "@/features/work-logs/work-log-detail";
import type { WorkLogPresentation } from "@/features/work-logs/work-log-types";

const workLog: WorkLogPresentation = {
  id: "work-log-1",
  historyId: "calendar:work-log-1",
  source: "CALENDAR",
  userId: "user-1",
  technician: { id: "user-1", name: "Ana", email: "ana@example.com" },
  activityId: "activity-1",
  activity: { id: "activity-1", title: "Revisión preventiva" },
  country: { id: "country-1", code: "PA", name: "Panamá" },
  team: null,
  customer: { id: "customer-1", name: "IMADA", code: null, isActive: true },
  customerLocation: null,
  workDate: "2026-09-10",
  timezone: "America/Panama",
  startedAt: "2026-09-10T10:00:00.000Z",
  endedAt: "2026-09-10T11:00:00.000Z",
  durationMinutes: 60,
  status: "COMPLETED",
  startResetUsedAt: null,
  completedAt: "2026-09-10T11:00:00.000Z",
  cancelledAt: null,
  draftNotifiedAt: null,
  machineReference: null,
  location: null,
  description: null,
  attachments: [],
  createdAt: "2026-09-10T10:00:00.000Z",
  updatedAt: "2026-09-10T11:00:00.000Z",
  capabilities: { canUpdate: false, canFinish: false, canComplete: false, canAdminUpdate: false, canCancel: false, canUnlink: false, canDelete: false },
};

afterEach(cleanup);

describe("WorkLogDetail", () => {
  it("renders the activity shortcut as a semantic link without a Base UI native-button warning", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);

    render(<WorkLogDetail workLog={workLog} />);

    expect(screen.getByTestId("work-log-detail-header")).toBeVisible();
    expect(screen.getByTestId("work-log-detail-metadata")).toBeVisible();
    expect(screen.getByRole("link", { name: /revisión preventiva/i })).toHaveAttribute("href", "/calendar?view=agenda&activityId=activity-1");
    expect(error).not.toHaveBeenCalledWith(expect.stringContaining("Base UI: A component that acts as a button expected a native <button>"));

    error.mockRestore();
  });

  it("identifies a video with an explicit secure open action", () => {
    render(
      <WorkLogDetail
        workLog={{
          ...workLog,
          attachments: [{
            id: "video-1",
            uploadUuid: "upload-1",
            originalName: "revision.mp4",
            mimeType: "video/mp4",
            sizeBytes: 1024,
            referenceUrl: null,
          }],
        }}
      />,
    );

    expect(screen.getByRole("link", { name: /abrir vídeo: revision\.mp4/i })).toHaveAttribute(
      "href",
      "/api/work-logs/work-log-1/attachments/video-1?source=CALENDAR",
    );
  });

  it("keeps a numeric shared ID source-qualified instead of treating it as Calendar data", () => {
    render(<WorkLogDetail workLog={{
      ...workLog,
      id: "71",
      historyId: "control_horario:71",
      source: "CONTROL_HORARIO",
      attachments: [{
        id: "712",
        uploadUuid: "legacy:712",
        originalName: "evidencia.jpg",
        mimeType: "image/jpeg",
        sizeBytes: 1024,
        referenceUrl: null,
      }],
    }} />);

    expect(screen.getByText(/solo para consulta/i)).toBeVisible();
    expect(screen.queryByText("Control Horario")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /evidencia\.jpg/i })).toHaveAttribute(
      "href",
      "/api/work-logs/71/attachments/712?source=CONTROL_HORARIO",
    );
  });
});
