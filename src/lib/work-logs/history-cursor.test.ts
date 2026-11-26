import { describe, expect, it } from "vitest";
import { compareHistoryRows, decodeHistoryCursor, encodeHistoryCursor, type HistoryCursor } from "./history-cursor";

describe("shared and Calendar history ordering", () => {
  const key: HistoryCursor = {
    source: "CONTROL_HORARIO", id: "18446744073709551615", day: "2026-11-26", start: "2026-11-26T12:00:00.000Z",
  };

  it("uses explicit source and preserves an unsigned identifier above JS safe precision", () => {
    expect(decodeHistoryCursor(encodeHistoryCursor(key))).toEqual(key);
    expect(decodeHistoryCursor(encodeHistoryCursor({ ...key, id: "18446744073709551616" }))).toBeNull();
    expect(decodeHistoryCursor("invalid?query")).toBeNull();
  });

  it("sorts source then unsigned numeric ID on equal timestamps", () => {
    const calendar = { ...key, source: "CALENDAR", id: "cfixture7" } as const;
    const lower = { ...key, id: "99999" };
    expect([lower, key, calendar].sort(compareHistoryRows)).toEqual([calendar, key, lower]);
  });
});
