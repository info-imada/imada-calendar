import { describe, expect, it } from "vitest";

import { getWorkLogHistoryModel } from "@/lib/work-logs/read-model";

const calendarUserId = process.env.CONTROL_HORARIO_TEST_CALENDAR_USER_ID;
const workLogId = process.env.CONTROL_HORARIO_TEST_WORK_LOG_ID;
const isConfigured = Boolean(
  process.env.CONTROL_HORARIO_TEST_DATABASE_URL &&
    calendarUserId &&
    workLogId,
);

/**
 * This is deliberately opt-in: CI and the Calendar-only development database
 * do not contain Laravel tables. The test is read-only and can only run when
 * a separately supplied shared-schema URL and an approved fixture ID exist.
 */
describe.skipIf(!isConfigured)("shared Control Horario history integration", () => {
  it("exposes the approved legacy row through Calendar's unified history model", async () => {
    const history = await getWorkLogHistoryModel(calendarUserId!, {}, {
      page: 1,
      pageSize: 100,
    });
    const item = history.items.find(
      (candidate) =>
        candidate.source === "CONTROL_HORARIO" && candidate.id === workLogId,
    );

    expect(item).toMatchObject({
      id: workLogId,
      source: "CONTROL_HORARIO",
      status: "COMPLETED",
      capabilities: {
        canUpdate: false,
        canFinish: false,
        canComplete: false,
      },
    });
  }, 20_000);
});
