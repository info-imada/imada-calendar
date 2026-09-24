import { describe, expect, it } from "vitest";

import {
  resolveControlHorarioCustomer,
  resolveControlHorarioLocation,
} from "@/lib/control-horario/customer-resolver";

describe("Control Horario customer resolver", () => {
  it("uses the existing Calendar mapping fields and never reuses CUIDs as legacy ids", async () => {
    await expect(resolveControlHorarioCustomer("calendar-customer", {
      findCustomerById: async () => ({ legacySource: "control_horario", legacyId: "71" }),
    })).resolves.toEqual({ legacyCustomerId: 71n });

    await expect(resolveControlHorarioLocation("calendar-location", {
      findLocationById: async () => ({ legacySource: "control_horario", legacyId: "72" }),
    })).resolves.toEqual({ legacyLocationId: 72n });
  });

  it("blocks unmapped records rather than inserting an incorrect foreign key", async () => {
    await expect(resolveControlHorarioCustomer("calendar-customer", {
      findCustomerById: async () => ({ legacySource: null, legacyId: null }),
    })).rejects.toMatchObject({ code: "CUSTOMER_MAPPING_REQUIRED" });

    await expect(resolveControlHorarioLocation("calendar-location", {
      findLocationById: async () => ({ legacySource: "control_horario", legacyId: "invalid" }),
    })).rejects.toMatchObject({ code: "LOCATION_MAPPING_REQUIRED" });
  });
});
