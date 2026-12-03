import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";

import { assertNotLastGlobalAdministrator } from "@/lib/authorization/global-administrator";
import { AuthorizationError } from "@/lib/authorization/administration-policy";
import { getPrisma } from "@/lib/prisma";

const enabled = process.env.IMADA_ISOLATED_QA === "1" && process.env.IMADA_RELEASE_ADMIN_QA === "1";

describe.skipIf(!enabled)("last global administrator on MariaDB", () => {
  it("blocks revoking the last eligible assignment, then permits it with another active administrator", async () => {
    const url = "mysql://fixture:fixture@127.0.0.1:33317/imada_qa_disposable";
    if (process.env.DATABASE_URL !== url || process.env.DIRECT_DATABASE_URL !== url) {
      throw new Error("Last-administrator checks require the disposable database");
    }
    const db = getPrisma();
    expect(await db.$queryRaw`SELECT marker FROM imada_isolated_fixture WHERE marker = 'calendar-isolated-qa-v1'`).toHaveLength(1);
    const rollback = new Error("Rollback synthetic last-administrator fixture");
    await expect(db.$transaction(async tx => {
      const admin = await tx.role.findUniqueOrThrow({
        where: { key: "ADMIN" }, include: { permissions: { include: { permission: true } } },
      });
      // Only the transaction sees this catalogue. The sentinel rolls it all back.
      await tx.userRoleAssignment.deleteMany({ where: { scopeType: "GLOBAL" } });
      const first = await tx.user.create({ data: {
        name: "Primera cuenta sintética", email: `last-admin-${randomUUID()}@example.invalid`, accessStatus: "ACTIVE",
      } });
      const assignment = await tx.userRoleAssignment.create({ data: {
        roleId: admin.id, userId: first.id, createdById: first.id, scopeType: "GLOBAL", scopeKey: "GLOBAL",
      } });
      const removal = {
        kind: "REVOKE_ASSIGNMENT" as const,
        assignment: { ...assignment, user: first, role: admin },
      };
      await expect(assertNotLastGlobalAdministrator(tx, removal)).rejects.toBeInstanceOf(AuthorizationError);
      await expect(assertNotLastGlobalAdministrator(tx, {
        kind: "DISABLE_ROLE_PERMISSION", role: admin, permissionKey: "catalog:manage",
      })).rejects.toBeInstanceOf(AuthorizationError);

      const second = await tx.user.create({ data: {
        name: "Segunda cuenta sintética", email: `delegate-${randomUUID()}@example.invalid`, accessStatus: "ACTIVE",
      } });
      await tx.userRoleAssignment.create({ data: {
        roleId: admin.id, userId: second.id, createdById: first.id, scopeType: "GLOBAL", scopeKey: "GLOBAL",
      } });
      await expect(assertNotLastGlobalAdministrator(tx, removal)).resolves.toBeUndefined();
      throw rollback;
    }, { timeout: 15_000 })).rejects.toBe(rollback);
  }, 20_000);
});
