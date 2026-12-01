import { expect, test } from "@playwright/test";

test.skip(!process.env.E2E_BASE_URL, "An explicit E2E target is required.");

test("renders sign-in and redirects anonymous access to work logs", async ({ page }) => {
  await page.goto("/work-logs");
  await expect(page).toHaveURL(/\/login(?:\?|$)/);
  await expect(page.getByRole("heading", { name: "Bienvenido de nuevo" })).toBeVisible();
  await expect(page.getByLabel("Contraseña", { exact: true })).toBeVisible();
});

test("retries the initial security check without reloading or clearing input", async ({ page }) => {
  await page.route("**/api/auth/csrf", (route) => route.fulfill({
    status: 503, contentType: "application/json", body: "{}",
  }), { times: 1 });
  let allowHydration: () => void = () => {};
  const hydration = new Promise<void>((resolve) => { allowHydration = resolve; });
  await page.route("**/_next/static/chunks/*.js", async (route) => {
    await hydration;
    await route.continue();
  });
  await page.goto("/login", { waitUntil: "commit" });
  const email = page.getByLabel("Correo electrónico");
  const password = page.getByLabel("Contraseña", { exact: true });
  try {
    // A streamed fallback can keep the form hidden until the client runtime loads.
    await email.waitFor({ state: "attached" });
    if (!await email.isVisible()) allowHydration();
    await email.fill("synthetic@example.invalid");
    await password.fill("e2e-only-credentials");
  } finally {
    allowHydration();
  }
  const retry = page.getByRole("button", { name: "Reintentar conexión" });
  await expect(retry).toBeVisible();
  await expect(page.getByRole("button", { name: "Iniciar sesión", exact: true })).toBeDisabled();
  await retry.click();
  await expect(page.getByRole("button", { name: "Iniciar sesión", exact: true })).toBeEnabled();
  await expect(email).toHaveValue("synthetic@example.invalid");
  await expect(password).toHaveValue("e2e-only-credentials");
});

test("a malformed recovery link opens the request form immediately", async ({ page }) => {
  await page.goto("/recover-password#invalid-link");
  await expect(page.getByText("El enlace no es válido. Solicita uno nuevo con tu correo.")).toBeVisible();
  await expect(page.getByLabel("Nueva contraseña")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Enviar enlace" })).toBeEnabled();
  await expect(page).toHaveURL(/\/recover-password$/);
});

test("does not run the notification job via GET", async ({ request }) => {
  const response = await request.get("/api/jobs/notifications", { maxRedirects: 0 });
  expect(response.status()).toBe(405);
  expect(response.headers().allow).toBe("POST");
});
