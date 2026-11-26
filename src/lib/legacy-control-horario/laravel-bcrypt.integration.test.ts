import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";

import { verifyLegacyPassword } from "./credentials";
import { hashHistoricalPassword } from "./password-management";

const directory = process.env.IMADA_LARAVEL_FIXTURE_PATH;
describe.skipIf(!directory)("isolated Illuminate 12.19.3 bcrypt contract", () => {
  it("verifies synthetic hashes in both directions with Laravel's BcryptHasher", async () => {
    const password = "Synthetic-IMADA-ñ-12345";
    function php(hash?: string) {
      return execFileSync("docker", [
        "run", "--rm", "-i", "--network", "none", "-v", `${directory}:/fixture:ro`,
        "-w", "/fixture", "composer:2", "php", "laravel-bcrypt.php",
      ], { encoding: "utf8", input: JSON.stringify({ password, hash }) });
    }
    const laravel = php();
    expect(laravel).toMatch(/^\$2y\$12\$/);
    await expect(verifyLegacyPassword(laravel, password)).resolves.toBe(true);
    await expect(verifyLegacyPassword(laravel, "incorrect")).resolves.toBe(false);
    expect(php(await hashHistoricalPassword(password))).toContain("accepted the Node hash");
  }, 30_000);
});
