import { mkdir, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

// Deliberately opt-in: never falls back to .env or a shared database.
const databaseUrl = "mysql://fixture:fixture@127.0.0.1:33317/imada_qa_disposable";
const target = "http://127.0.0.1:39261";
const enabled = process.env.IMADA_ISOLATED_UI_QA === "1";
const output = process.env.IMADA_UI_CAPTURES ?? "/tmp/imada-uiux-qa/visual";
const run = randomUUID().slice(0, 8);
const password = "Visual-synthetic-12345";
const email = (role: string) => `visual-${role}-${run}@example.invalid`;
let prisma: PrismaClient;
const measurements: unknown[] = [];
const errors: string[] = [];

test.skip(!enabled, "Requires explicitly enabled synthetic UI QA.");
test.beforeAll(async () => {
  if (process.env.DATABASE_URL !== databaseUrl || process.env.E2E_BASE_URL !== target || process.env.IMADA_ISOLATED_QA !== "1") {
    throw new Error("Refusing UI QA outside isolated fixtures");
  }
  prisma = new PrismaClient({ adapter: new PrismaMariaDb(databaseUrl) });
  const marker = await prisma.$queryRaw<{ marker: string }[]>`SELECT marker FROM imada_isolated_fixture WHERE marker = 'calendar-isolated-qa-v1' AND DATABASE() = 'imada_qa_disposable'`;
  expect(marker).toHaveLength(1);
  await mkdir(output, { recursive: true });
  const hash = await bcrypt.hash(password, 12);
  for (const [kind, key] of [["admin", "ADMIN"], ["technician", "TECNICO"], ["pending", ""], ["temporary", "TECNICO"]]) {
    const user = await prisma.user.create({ data: {
      email: email(kind), name: `Visual ${kind} · ${run} · Nombre extenso de soporte técnico regional`,
      credentialAuthority: "NATIVE", accessStatus: kind === "pending" ? "PENDING" : "ACTIVE",
      credential: { create: { passwordHash: hash, mustChangePassword: kind === "temporary" } },
    } });
    if (key) {
      const role = await prisma.role.findUniqueOrThrow({ where: { key } });
      await prisma.userRoleAssignment.create({ data: { userId: user.id, roleId: role.id, scopeType: "GLOBAL", scopeKey: "GLOBAL", createdById: user.id } });
    }
  }
});
test.afterAll(async () => {
  await writeFile(`${output}/measurements.json`, JSON.stringify({ measurements, errors }, null, 2));
  await prisma?.$disconnect();
});
async function login(page: Page, role: string) {
  await page.addInitScript(() => localStorage.setItem("theme", "light"));
  await page.goto("/login");
  const submit = page.getByRole("button", { name: "Iniciar sesión", exact: true });
  await expect(submit).toBeEnabled();
  await page.getByLabel("Correo electrónico").fill(email(role));
  await page.getByLabel("Contraseña", { exact: true }).fill(password);
  await submit.click();
  await expect(page).toHaveURL(role === "pending" ? /access-pending/ : role === "temporary" ? /change-password/ : /calendar/);
}
async function capture(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  const metric = await page.evaluate(() => ({
    width: innerWidth, height: innerHeight, documentWidth: document.documentElement.scrollWidth,
    fontSize: getComputedStyle(document.documentElement).fontSize,
    scripts: performance.getEntriesByType("resource").filter((entry) => entry.name.includes(".js")).length,
  }));
  measurements.push({ name, ...metric });
  expect(metric.documentWidth, name).toBeLessThanOrEqual(metric.width);
  await page.screenshot({ path: `${output}/${test.info().project.name}-${name}.png`, animations: "disabled" });
}

test("administrator routes reflow across every approved breakpoint", async ({ page }) => {
  test.setTimeout(300_000);
  page.on("pageerror", (error) => errors.push(error.message));
  await login(page, "admin");
  const widths = [320, 360, 375, 390, 414, 430, 600, 767, 768, 820, 1023, 1024, 1279, 1280, 1440, 1728, 1920, 2560];
  for (const route of ["calendar", "work-logs", "team", "settings"]) {
    await page.goto(`/${route}`);
    await expect(page.locator("h1")).toBeVisible();
    for (const width of widths) {
      await page.setViewportSize({ width, height: width < 768 ? 844 : 960 });
      if (width >= 1280) {
        const canvas = await page.locator(".workspace-page").evaluate((surface) => {
          const parent = surface.parentElement!;
          const styles = getComputedStyle(parent);
          return {
            available: parent.clientWidth - parseFloat(styles.paddingLeft) - parseFloat(styles.paddingRight),
            actual: surface.getBoundingClientRect().width,
          };
        });
        expect(Math.abs(canvas.available - canvas.actual), `${route} uses the available desktop canvas at ${width}`).toBeLessThanOrEqual(1);
      }
      await capture(page, `${route}-light-${width}`);
    }
    await page.evaluate(() => { localStorage.setItem("theme", "dark"); document.documentElement.classList.remove("light"); document.documentElement.classList.add("dark"); });
    for (const width of [320, 390, 820, 1440, 2560]) {
      await page.setViewportSize({ width, height: 900 });
      await capture(page, `${route}-dark-${width}`);
    }
    await page.evaluate(() => { localStorage.setItem("theme", "light"); document.documentElement.classList.remove("dark"); document.documentElement.classList.add("light"); });
  }
  expect(errors).toEqual([]);
});

test("calendar views, forms, tablet overlay and administration remain reachable", async ({ page }) => {
  test.setTimeout(180_000);
  await login(page, "admin");
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/calendar");
    for (const view of ["Mes", "Semana", "Técnicos", "Agenda"]) {
      await page.getByRole("tab", { name: view, exact: true }).click();
      await capture(page, `calendar-${view}-${width}`);
    }
    await page.getByRole("button", { name: "Nueva actividad", exact: true }).click();
    await expect(page.locator("#activity-title")).toBeVisible();
    await capture(page, `activity-form-${width}`);
    await page.getByRole("button", { name: "Cerrar", exact: true }).first().click();
    await expect(page.locator("#activity-title")).not.toBeVisible();
    if (width === 820) {
      const toggle = page.getByRole("button", { name: "Expandir navegación" });
      await toggle.click();
      await expect(page.getByRole("dialog", { name: "Navegación" })).toBeVisible();
      await capture(page, "tablet-navigation-open");
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog", { name: "Navegación" })).not.toBeVisible();
      await expect(toggle).toBeFocused();
    }
    await page.goto("/settings");
    for (const view of ["Territorios", "Clientes", "Roles y permisos"]) {
      await page.getByRole("tab", { name: view, exact: true }).click();
      await capture(page, `settings-${view}-${width}`);
    }
    await page.getByRole("tab", { name: "Territorios", exact: true }).click();
    await page.getByRole("button", { name: "Agregar país", exact: true }).click();
    const country = page.getByRole("dialog");
    await expect(country.getByLabel("Nombre")).toBeVisible();
    await capture(page, `settings-country-form-${width}`);
    await country.getByLabel("Código", { exact: true }).fill("1");
    await country.getByLabel("Nombre", { exact: true }).fill("Territorio de prueba");
    await country.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(country.getByLabel("Código", { exact: true })).toBeFocused();
    await expect(country.getByRole("alert")).toHaveText("Usa un código de 2 o 3 letras.");
    await capture(page, `settings-country-validation-${width}`);
    await country.getByLabel("Código", { exact: true }).clear();
    await country.getByLabel("Nombre", { exact: true }).clear();
    await page.keyboard.press("Escape");
    await expect(country).toBeHidden();
    await page.getByRole("tab", { name: "Clientes", exact: true }).click();
    await page.getByRole("button", { name: "Nuevo cliente", exact: true }).click();
    const customer = page.getByRole("dialog");
    await expect(customer.getByLabel("Nombre")).toBeVisible();
    await capture(page, `settings-customer-form-${width}`);
    await customer.getByLabel("Nombre", { exact: true }).fill("A");
    await customer.getByRole("button", { name: "Guardar cliente", exact: true }).click();
    await expect(customer.getByLabel("Nombre", { exact: true })).toBeFocused();
    await expect(customer.getByRole("alert")).toHaveText("El nombre debe tener entre 2 y 160 caracteres.");
    await capture(page, `settings-customer-validation-${width}`);
    await customer.getByLabel("Nombre", { exact: true }).clear();
    await page.keyboard.press("Escape");
    await expect(customer).toBeHidden();
  }
});

test("technician, access pending, authentication and short-height surfaces", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, "technician");
  await expect(page.getByRole("link", { name: "Administración", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Nueva actividad", exact: true })).toHaveCount(0);
  await capture(page, "technician-calendar");
  await page.goto("/work-logs");
  await capture(page, "technician-register-empty");
  await page.goto("/settings");
  await capture(page, "technician-administration-denied");
  await page.context().clearCookies();
  await login(page, "pending");
  await capture(page, "access-pending");
  await page.context().clearCookies();
  await login(page, "temporary");
  await expect(page.getByLabel("Nueva contraseña", { exact: true })).toBeVisible();
  await capture(page, "change-password");
  await page.context().clearCookies();
  for (const route of ["login", "recover-password", "not-a-real-page"]) {
    await page.goto(`/${route}`);
    for (const [width, height] of [[320, 640], [844, 390], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      await capture(page, `${route}-${width}-${height}`);
    }
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.setViewportSize({ width: 360, height: 740 });
  await capture(page, "login-reduced-motion-reflow");
});

test("tablet keeps calendar search and filters aligned and a large directory stays pageable", async ({ page }) => {
  await login(page, "admin");
  await page.goto("/calendar");
  await page.getByRole("tab", { name: "Semana", exact: true }).click();
  const search = page.getByRole("searchbox", { name: "Buscar actividades" });
  const filters = page.getByRole("button", { name: "Filtrar calendario", exact: true });
  for (const width of [768, 820, 1024, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(async () => {
      const [input, button] = await Promise.all([search.boundingBox(), filters.boundingBox()]);
      return input && button ? Math.abs((input.y + input.height / 2) - (button.y + button.height / 2)) : Infinity;
    }, { message: `Calendar toolbar at ${width}px` }).toBeLessThan(3);
    await capture(page, `calendar-Semana-toolbar-${width}`);
  }
  await filters.click();
  await expect(page.getByRole("combobox", { name: "Filtrar calendario por país" })).toBeVisible();
  await page.keyboard.press("Escape");

  const count = await prisma.user.count({ where: { email: { endsWith: "@example.invalid" } } });
  if (count < 220) {
    await prisma.user.createMany({ data: Array.from({ length: 220 - count }, (_, index) => ({
      email: `directory-${run}-${index}@example.invalid`,
      name: `Persona sintética ${index} con un nombre extenso para evaluar el directorio`,
      credentialAuthority: "NATIVE" as const,
      accessStatus: "PENDING" as const,
    })) });
  }
  const started = Date.now();
  await page.goto("/team");
  const directory = page.getByRole("table", { name: "Personas del equipo" });
  await expect(directory.getByRole("row").nth(1)).toBeVisible();
  const firstPageMs = Date.now() - started;
  await page.getByRole("button", { name: "Página siguiente" }).click();
  await expect(page.getByRole("button", { name: "Página anterior" })).toBeEnabled();
  const sort = page.getByRole("combobox", { name: "Ordenar personas" });
  await sort.click();
  await page.getByRole("option", { name: "Nombre Z–A" }).click();
  await expect(page.getByRole("button", { name: "Página anterior" })).toBeDisabled();
  const active = page.getByRole("button", { name: "Activos", exact: true });
  await active.click();
  await expect(active).toHaveAttribute("aria-pressed", "true");
  const directorySearch = page.getByRole("textbox", { name: "Buscar personas" });
  const searchStarted = Date.now();
  await directorySearch.fill(email("technician"));
  const person = directory.getByRole("button", { name: new RegExp(email("technician").replaceAll(".", "\\.")) });
  await expect(person).toBeVisible();
  const searchMs = Date.now() - searchStarted;
  await person.click();
  await expect(page.getByRole("dialog")).toContainText("Técnico");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(directorySearch).toHaveValue(email("technician"));
  measurements.push({ name: "directory-query", engine: test.info().project.name, syntheticUsers: Math.max(220, count), firstPageMs, searchMs });
  await capture(page, "team-directory-return-1280");
});
