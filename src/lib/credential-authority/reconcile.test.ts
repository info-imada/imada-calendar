import { describe, expect, it, vi } from "vitest";

import { classifyVerifiedNativeAccount } from "./reconcile";

function transaction() {
  return {
    $queryRaw: vi.fn().mockResolvedValue([{ id: "target" }]),
    user: {
      findUnique: vi.fn().mockResolvedValue({
        id: "target", email: "native@example.test", accessStatus: "SUSPENDED",
        credentialAuthority: "UNCLASSIFIED", credential: { userId: "target" }, legacyIdentity: null,
        roleAssignments: [],
      }),
      update: vi.fn().mockResolvedValue({}),
    },
    auditLog: {
      findMany: vi.fn().mockResolvedValue([{ id: "creation-audit", action: "CREATE_MANAGED_USER" }]),
      create: vi.fn().mockResolvedValue({}),
    },
  };
}

describe("verified native classification", () => {
  it("classifies a suspended account only with its Calendar creation audit", async () => {
    const tx = transaction();
    await classifyVerifiedNativeAccount(tx as never, {
      userId: "target", expectedEmail: "native@example.test", actorId: "admin",
      evidence: { kind: "CALENDAR_CREATION_AUDIT", auditId: "creation-audit" },
    });
    expect(tx.user.update).toHaveBeenCalledWith({ where: { id: "target" }, data: { credentialAuthority: "NATIVE" } });
    expect(tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      actorId: "admin", action: "CLASSIFY_NATIVE_CREDENTIAL_AUTHORITY",
    }) }));
  });

  it("rejects a removed historical bridge even when a Calendar credential and creation audit remain", async () => {
    const tx = transaction();
    tx.auditLog.findMany.mockResolvedValue([
      { id: "creation-audit", action: "CREATE_MANAGED_USER" },
      { id: "historical-audit", action: "ACTIVATE_LEGACY_ACCOUNT" },
    ]);
    await expect(classifyVerifiedNativeAccount(tx as never, {
      userId: "target", expectedEmail: "native@example.test", actorId: "admin",
      evidence: { kind: "CALENDAR_CREATION_AUDIT", auditId: "creation-audit" },
    })).rejects.toThrow("NATIVE_CLASSIFICATION_FORBIDDEN");
    expect(tx.user.update).not.toHaveBeenCalled();
  });

  it("does not accept a bootstrap attestation for a non-admin or a single approver", async () => {
    const tx = transaction();
    await expect(classifyVerifiedNativeAccount(tx as never, {
      userId: "target", expectedEmail: "native@example.test", actorId: null,
      evidence: { kind: "BOOTSTRAP_ATTESTATION", reference: "ticket-123456", operator: "same", reviewer: "same" },
    })).rejects.toThrow("NATIVE_CLASSIFICATION_FORBIDDEN");
    expect(tx.user.update).not.toHaveBeenCalled();
  });

  it("allows a separately reviewed, suspended bootstrap administrator without inferring other accounts", async () => {
    const tx = transaction();
    tx.user.findUnique.mockResolvedValue({
      id: "target", email: "native@example.test", accessStatus: "SUSPENDED",
      credentialAuthority: "UNCLASSIFIED", credential: { userId: "target" }, legacyIdentity: null,
      roleAssignments: [{ scopeType: "GLOBAL", role: { key: "ADMIN" } }],
    });
    tx.auditLog.findMany.mockResolvedValue([]);
    await classifyVerifiedNativeAccount(tx as never, {
      userId: "target", expectedEmail: "native@example.test", actorId: null,
      evidence: { kind: "BOOTSTRAP_ATTESTATION", reference: "approved-ticket-123", operator: "Operator A", reviewer: "Reviewer B" },
    });
    expect(tx.user.update).toHaveBeenCalledTimes(1);
    expect(tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      actorId: null, metadata: expect.objectContaining({ reference: "approved-ticket-123" }),
    }) }));
  });
});
