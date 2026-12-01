import { describe, expect, it } from "vitest";
import { journeyActivityInput } from "./journey-activity";

const data = {
  journeyId: "c1234567890abcdef",
  activityId: "c0987654321abcdef",
  title: "Inspección técnica",
  customerId: "c1234567890cliente",
  typeId: "activity_type_delivery_2026",
  priorityId: "priority_low_2026",
  partNumber: "SERIAL-123",
  description: "Trabajo ejecutado",
};

describe("journey activity input", () => {
  it("accepts the existing seeded catalog identifiers and never takes a territory or owner from the client", () => {
    expect(journeyActivityInput.parse({ ...data, countryId: "out-of-scope", assignedToId: "other" }))
      .toEqual({ ...data, edit: false });
  });

  it("requires a valid journey and activity identity and the required entry fields", () => {
    for (const input of [
      { ...data, journeyId: "123" }, { ...data, activityId: "123" },
      { ...data, customerId: "" }, { ...data, title: "  " }, { ...data, description: " " },
    ]) expect(journeyActivityInput.safeParse(input).success).toBe(false);
  });
});
