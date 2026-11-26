import { describe, expect, it, vi } from "vitest";
import { verifyLegacyPassword } from "./credentials";
import { readLegacyCredentialById } from "./reader";

// Produced independently with macOS htpasswd -bnBC 12 using synthetic input.
const fixture = "$2y$12$y1wo.qZ54q0Iy208iJs.BO5FHMsPcMem0wLIR94tDoFl2Zzo1esJK";

describe("historical bcrypt credentials", () => {
  it.each([fixture, fixture.replace("$2y$", "$2b$")])("verifies a synthetic bcrypt credential", async (hash) => {
    await expect(verifyLegacyPassword(hash, "imada-fixture-password")).resolves.toBe(true);
    await expect(verifyLegacyPassword(hash, "incorrect")).resolves.toBe(false);
  });

  it("rejects unsupported formats and out-of-policy cost", async () => {
    await expect(verifyLegacyPassword("$argon2id$unsupported", "test")).resolves.toBe(false);
    await expect(verifyLegacyPassword(fixture.replace("$12$", "$31$"), "test")).resolves.toBe(false);
  });

  it("resolves the exact unsigned identifier and rejects inconsistent status", async () => {
    const id = "18446744073709551615";
    const row = { id: BigInt(id), password: fixture, is_active: 1n, must_change_password: 1 };
    const query = vi.fn().mockResolvedValueOnce([row]).mockResolvedValueOnce([{ ...row, is_active: "0" }]);
    await expect(readLegacyCredentialById(id, { query })).resolves.toEqual({ password: fixture, mustChangePassword: true });
    expect(query).toHaveBeenCalledWith(expect.stringContaining("WHERE id = ?"), [id]);
    await expect(readLegacyCredentialById(id, { query })).resolves.toBeNull();
    await expect(readLegacyCredentialById("18446744073709551616", { query })).resolves.toBeNull();
    expect(query).toHaveBeenCalledTimes(2);
  });
});
