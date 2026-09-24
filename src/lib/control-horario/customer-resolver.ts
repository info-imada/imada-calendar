import "server-only";

import { ControlHorarioDomainError } from "@/lib/control-horario/errors";
import { CONTROL_HORARIO_SOURCE } from "@/lib/control-horario/types";
import { getPrisma } from "@/lib/prisma";

type CalendarLegacyMapping = {
  legacySource: string | null;
  legacyId: string | null;
};

export type ControlHorarioCustomerStore = {
  findCustomerById(customerId: string): Promise<CalendarLegacyMapping | null>;
  findLocationById(locationId: string): Promise<CalendarLegacyMapping | null>;
};

export type ControlHorarioCustomerReference = { legacyCustomerId: bigint };
export type ControlHorarioLocationReference = { legacyLocationId: bigint };

const prismaCustomerStore: ControlHorarioCustomerStore = {
  async findCustomerById(customerId) {
    return getPrisma().customer.findUnique({
      where: { id: customerId },
      select: { legacySource: true, legacyId: true },
    });
  },
  async findLocationById(locationId) {
    return getPrisma().customerLocation.findUnique({
      where: { id: locationId },
      select: { legacySource: true, legacyId: true },
    });
  },
};

function mappedLegacyId(mapping: CalendarLegacyMapping | null) {
  if (!mapping || mapping.legacySource !== CONTROL_HORARIO_SOURCE || !mapping.legacyId) {
    return null;
  }
  if (!/^\d+$/.test(mapping.legacyId)) return null;
  const id = BigInt(mapping.legacyId);
  return id > 0n ? id : null;
}

/** Existing `legacySource`/`legacyId` fields are the explicit bridge; no duplicate mapping table is needed. */
export async function resolveControlHorarioCustomer(
  customerId: string,
  dependencies: Pick<ControlHorarioCustomerStore, "findCustomerById"> = prismaCustomerStore,
): Promise<ControlHorarioCustomerReference> {
  const legacyCustomerId = mappedLegacyId(await dependencies.findCustomerById(customerId));
  if (!legacyCustomerId) {
    throw new ControlHorarioDomainError(
      "CUSTOMER_MAPPING_REQUIRED",
      "Este cliente todavía no está vinculado con el sistema de jornadas.",
    );
  }
  return { legacyCustomerId };
}

export async function resolveControlHorarioLocation(
  locationId: string,
  dependencies: Pick<ControlHorarioCustomerStore, "findLocationById"> = prismaCustomerStore,
): Promise<ControlHorarioLocationReference> {
  const legacyLocationId = mappedLegacyId(await dependencies.findLocationById(locationId));
  if (!legacyLocationId) {
    throw new ControlHorarioDomainError(
      "LOCATION_MAPPING_REQUIRED",
      "Esta ubicación todavía no está vinculada con el sistema de jornadas.",
    );
  }
  return { legacyLocationId };
}
