import { expect, test } from "@playwright/test";

test.skip(!process.env.E2E_BASE_URL, "An explicit E2E target is required.");

test("renders sign-in and redirects anonymous access to work logs", async ({ page }) => {
  await page.goto("/work-logs");
  await expect(page).toHaveURL(/\/login(?:\?|$)/);
  await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
  await expect(page.getByLabel("Contraseña", { exact: true })).toBeVisible();
});

test("does not run the notification job via GET", async ({ request }) => {
  const response = await request.get("/api/jobs/notifications", { maxRedirects: 0 });
  expect(response.status()).toBe(405);
  expect(response.headers().allow).toBe("POST");
});
