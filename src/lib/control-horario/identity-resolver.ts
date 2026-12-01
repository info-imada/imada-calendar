import "server-only";

import { selectControlHorario } from "@/lib/control-horario/connection";
import { ControlHorarioDomainError } from "@/lib/control-horario/errors";
import { CONTROL_HORARIO_SOURCE, type ControlHorarioQueryable } from "@/lib/control-horario/types";
import { getPrisma } from "@/lib/prisma";

type LegacyIdentityRecord = {
  source: string;
  legacyUserId: string;
  legacyEmail: string;
};

type LegacyUserRow = {
  id: string | number | bigint;
  isActive: boolean | number | null;
};

export type ControlHorarioIdentityStore = {
  findByCalendarUserId(calendarUserId: string): Promise<LegacyIdentityRecord | null>;
};

export type ControlHorarioUserIdentity = {
  legacyUserId: bigint;
  legacyEmail: string;
};

const prismaIdentityStore: ControlHorarioIdentityStore = {
  async findByCalendarUserId(calendarUserId) {
    return getPrisma().legacyIdentity.findUnique({
      where: { userId: calendarUserId },
      select: { source: true, legacyUserId: true, legacyEmail: true },
    });
  },
};

function parseLegacyUserId(value: string) {
  if (!/^\d+$/.test(value)) return null;
  const id = BigInt(value);
  return id > 0n ? id : null;
}

export function linkedControlHorarioUserId(identity: Pick<LegacyIdentityRecord, "source" | "legacyUserId"> | null) {
  return identity?.source === CONTROL_HORARIO_SOURCE ? parseLegacyUserId(identity.legacyUserId) : null;
}

/**
 * The Calendar session only identifies a Calendar user. This resolver is the
 * sole boundary that maps it to `users.id`; browser input never participates.
 */
export async function resolveControlHorarioIdentity(
  calendarUserId: string,
  dependencies: {
    identityStore?: ControlHorarioIdentityStore;
    queryable?: ControlHorarioQueryable;
  } = {},
): Promise<ControlHorarioUserIdentity> {
  const identity = await (dependencies.identityStore ?? prismaIdentityStore)
    .findByCalendarUserId(calendarUserId);
  const legacyUserId = linkedControlHorarioUserId(identity);

  if (!identity || !legacyUserId) {
    throw new ControlHorarioDomainError(
      "LEGACY_IDENTITY_REQUIRED",
      "Tu usuario todavía no está vinculado con el sistema de jornadas. Contacta con un administrador.",
    );
  }

  const users = await selectControlHorario<LegacyUserRow>(
    "SELECT id, is_active AS isActive FROM users WHERE id = ? LIMIT 1",
    [legacyUserId.toString()],
    dependencies.queryable,
  );
  const legacyUser = users[0];
  if (!legacyUser || !Boolean(legacyUser.isActive)) {
    throw new ControlHorarioDomainError(
      "LEGACY_USER_NOT_FOUND",
      "Tu usuario de jornada no está disponible. Contacta con un administrador.",
    );
  }

  return { legacyUserId, legacyEmail: identity.legacyEmail.toLowerCase() };
}
