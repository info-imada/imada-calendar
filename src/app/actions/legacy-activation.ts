"use server";

import { AccessStatus } from "@prisma/client";
import { z } from "zod";

import { getLegacyActivationRole } from "@/lib/legacy-control-horario/activation";
import {
  CONTROL_HORARIO_SOURCE,
  LegacyUserEmailAmbiguousError,
  findLegacyUserByEmail,
} from "@/lib/legacy-control-horario/reader";
import { assertLoginAllowed, recordLoginAttempt } from "@/lib/login-attempts";
import { verifyLegacyPassword } from "@/lib/legacy-control-horario/credentials";
import { getPrisma } from "@/lib/prisma";

// A legacy password may predate Calendar's current password policy. It is
// used for linking here and checked again against Laravel at login.
const legacyActivationInputSchema = z.object({
  email: z.string().trim().email().max(320).transform((value) => value.toLowerCase()),
  password: z.string().min(1).max(128),
});

export type LegacyActivationResult =
  | { success: true }
  | { success: false; errorCode: "INVALID_CREDENTIALS" | "LOCKED" | "ALREADY_ACTIVATED" | "UNAVAILABLE" };

export async function activateLegacyAccount(input: {
  email: string;
  password: string;
}): Promise<LegacyActivationResult> {
  const parsed = legacyActivationInputSchema.safeParse(input);
  if (!parsed.success) return { success: false, errorCode: "INVALID_CREDENTIALS" };
  const { email, password } = parsed.data;
  const lockout = await assertLoginAllowed(email);
  if (lockout.locked) return { success: false, errorCode: "LOCKED" };

  try {
    const legacy = await findLegacyUserByEmail(email);
    const validPassword = Boolean(
      legacy?.isActive
      && legacy.passwordHash
      && await verifyLegacyPassword(legacy.passwordHash, password),
    );
    if (!legacy || !validPassword) {
      await recordLoginAttempt(email, false);
      return { success: false, errorCode: "INVALID_CREDENTIALS" };
    }

    const result = await getPrisma().$transaction(async (transaction) => {
      const [existingUser, existingIdentity] = await Promise.all([
        transaction.user.findUnique({
          where: { email },
          select: { id: true },
        }),
        transaction.legacyIdentity.findUnique({
          where: {
            source_legacyUserId: {
              source: CONTROL_HORARIO_SOURCE,
              legacyUserId: legacy.id,
            },
          },
        }),
      ]);
      if (existingUser || existingIdentity) return "ALREADY_ACTIVATED" as const;

      const role = getLegacyActivationRole(legacy.roles);
      const user = await transaction.user.create({
        data: {
          email: legacy.email,
          name: legacy.name,
          timezone: legacy.timezone,
          accessStatus: AccessStatus.PENDING,
          credentialAuthority: "CONTROL_HORARIO",
        },
      });

      await transaction.legacyIdentity.create({
        data: {
          userId: user.id,
          source: CONTROL_HORARIO_SOURCE,
          legacyUserId: legacy.id,
          legacyEmail: legacy.email,
          legacyRoleKey: role.legacyRoleKey,
          requestedRoleKey: role.requestedRoleKey,
        },
      });
      await transaction.auditLog.create({
        data: {
          actorId: user.id,
          entityType: "LegacyIdentity",
          entityId: user.id,
          action: "ACTIVATE_LEGACY_ACCOUNT",
          metadata: {
            source: CONTROL_HORARIO_SOURCE,
            legacyUserId: legacy.id,
            legacyRoleKey: role.legacyRoleKey,
            requestedRoleKey: role.requestedRoleKey,
            timezone: legacy.timezone,
          },
        },
      });
      return "ACTIVATED" as const;
    });

    if (result === "ALREADY_ACTIVATED") {
      return { success: false, errorCode: "ALREADY_ACTIVATED" };
    }
    await recordLoginAttempt(email, true);
    return { success: true };
  } catch (error) {
    if (error instanceof LegacyUserEmailAmbiguousError) {
      await recordLoginAttempt(email, false);
      return { success: false, errorCode: "INVALID_CREDENTIALS" };
    }
    console.error("Legacy account activation failed", {
      code: error instanceof Error ? error.name : "UNKNOWN",
    });
    return { success: false, errorCode: "UNAVAILABLE" };
  }
}
