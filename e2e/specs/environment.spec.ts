import { expect, test } from "@playwright/test";

const e2eBaseUrl = process.env.E2E_BASE_URL;

test("uses an explicitly supplied E2E target", async ({ request }) => {
  test.skip(
    !e2eBaseUrl,
    "SKIPPED — set E2E_BASE_URL to an approved, authenticated-safe environment before browser validation.",
  );

  const response = await request.get("/api/health");
  expect(response.ok()).toBe(true);
});
