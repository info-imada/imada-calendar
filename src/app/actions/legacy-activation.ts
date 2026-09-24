"use server";

import { AccessStatus, ScopeType } from "@prisma/client";
import { z } from "zod";

import { getLegacyActivationRole } from "@/lib/legacy-control-horario/activation";
import {
  CONTROL_HORARIO_SOURCE,
  findLegacyUserByEmail,
  normalizeLegacyPasswordHash,
} from "@/lib/legacy-control-horario/reader";
import { assertLoginAllowed, recordLoginAttempt } from "@/lib/login-attempts";
import { hashPassword, verifyPassword } from "@/lib/password";
import { getPrisma } from "@/lib/prisma";

// A legacy password may predate Calendar's current password policy. It is
// verified only once and never persisted in its legacy form.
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
      && await verifyPassword(normalizeLegacyPasswordHash(legacy.passwordHash), password),
    );
    if (!legacy || !validPassword) {
      await recordLoginAttempt(email, false);
      return { success: false, errorCode: "INVALID_CREDENTIALS" };
    }

    const result = await getPrisma().$transaction(async (transaction) => {
      const [existingUser, existingIdentity] = await Promise.all([
        transaction.user.findUnique({
          where: { email },
          include: { credential: true, legacyIdentity: true },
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
      if (existingUser?.credential) return "ALREADY_ACTIVATED" as const;
      if (existingIdentity && existingIdentity.userId !== existingUser?.id) {
        return "ALREADY_ACTIVATED" as const;
      }

      const role = getLegacyActivationRole(legacy.roles);
      const user = existingUser
        ? await transaction.user.update({
            where: { id: existingUser.id },
            data: {
              name: legacy.name,
              timezone: legacy.timezone,
              accessStatus: AccessStatus.ACTIVE,
            },
          })
        : await transaction.user.create({
            data: {
              email: legacy.email,
              name: legacy.name,
              timezone: legacy.timezone,
              accessStatus: AccessStatus.ACTIVE,
            },
          });

      await transaction.legacyIdentity.upsert({
        where: { source_legacyUserId: { source: CONTROL_HORARIO_SOURCE, legacyUserId: legacy.id } },
        create: {
          userId: user.id,
          source: CONTROL_HORARIO_SOURCE,
          legacyUserId: legacy.id,
          legacyEmail: legacy.email,
          legacyRoleKey: role.legacyRoleKey,
          requestedRoleKey: role.requestedRoleKey,
        },
        update: {
          userId: user.id,
          legacyEmail: legacy.email,
          legacyRoleKey: role.legacyRoleKey,
          requestedRoleKey: role.requestedRoleKey,
        },
      });
      await transaction.userCredential.create({
        data: { userId: user.id, passwordHash: await hashPassword(password), mustChangePassword: false },
      });

      if (role.grantsGlobalRole) {
        const adminRole = await transaction.role.findUnique({ where: { key: "ADMIN" }, select: { id: true } });
        if (!adminRole) throw new Error("LEGACY_ACTIVATION_ADMIN_ROLE_MISSING");
        await transaction.userRoleAssignment.upsert({
          where: {
            userId_roleId_scopeKey: { userId: user.id, roleId: adminRole.id, scopeKey: "GLOBAL" },
          },
          create: {
            userId: user.id,
            roleId: adminRole.id,
            scopeType: ScopeType.GLOBAL,
            scopeKey: "GLOBAL",
            createdById: user.id,
          },
          update: {},
        });
      }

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
            grantsGlobalRole: role.grantsGlobalRole,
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
    console.error("Legacy account activation failed", {
      code: error instanceof Error ? error.message : "UNKNOWN",
    });
    return { success: false, errorCode: "UNAVAILABLE" };
  }
}
