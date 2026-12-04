import { mkdir, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import sharp from "sharp";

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
const axeResults: unknown[] = [];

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
  const defaultCountry = await prisma.country.findUniqueOrThrow({ where: { code: "PA" } });
  for (const [kind, key] of [["admin", "ADMIN"], ["technician", "TECNICO"], ["pending", ""], ["temporary", "TECNICO"]]) {
    const user = await prisma.user.create({ data: {
      email: email(kind), name: `Visual ${kind} · ${run} · Nombre extenso de soporte técnico regional`,
      defaultWorkScope: `COUNTRY:${defaultCountry.id}`,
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
  await writeFile(`${output}/axe-${test.info().project.name}.json`, JSON.stringify(axeResults, null, 2));
  await writeFile(`${output}/measurements.json`, JSON.stringify({ measurements, errors }, null, 2));
  await prisma?.$disconnect();
});
async function login(page: Page, role: string, forceLightTheme = true) {
  if (forceLightTheme) await page.addInitScript(() => localStorage.setItem("theme", "light"));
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
  if (/^(account-(mobile|desktop)|activity-form-(820|publication-(360|1440))|settings-(country|customer)-form-390|calendar-agenda-tabs-320|calendar-dense-(week|day)-1440|calendar-week-normal-(390|768|1024|1440|1920)|registro-selector-390|registro-jornada-directa-390|registro-precarga-(390|768|1440)|customer-actions-320|customer-results-320|roles-groups-folded-390|timezone-user-(?:create|edit)-390|history-(results|filters|detail)-320)$/.test(name)) {
    await page.evaluate(async () => {
      const transitions = document.getAnimations().filter((animation) =>
        animation.playState === "running" && Number.isFinite(animation.effect?.getComputedTiming().endTime),
      );
      await Promise.allSettled(transitions.map((animation) => animation.finished));
    });
    await page.addScriptTag({ path: "node_modules/.pnpm/axe-core@4.12.1/node_modules/axe-core/axe.min.js" });
    const result = await page.evaluate(async () => {
      const axe = (window as unknown as { axe: { run: (context: Document, options: object) => Promise<{ violations: unknown[] }> } }).axe;
      return axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] } });
    });
    axeResults.push({ name, violations: result.violations });
    expect(result.violations, name).toEqual([]);
  }
  const metric = await page.evaluate(() => ({
    width: innerWidth, height: innerHeight, documentWidth: document.documentElement.scrollWidth,
    fontSize: getComputedStyle(document.documentElement).fontSize,
    scripts: performance.getEntriesByType("resource").filter((entry) => entry.name.includes(".js")).length,
  }));
  measurements.push({ name, ...metric });
  expect(metric.documentWidth, name).toBeLessThanOrEqual(metric.width);
  await expect(page.locator("body")).not.toHaveText("");
  const screenshot = await page.screenshot({ path: `${output}/${test.info().project.name}-${name}.png`, animations: "disabled" });
  const stats = await sharp(screenshot).stats();
  expect(stats.channels.some(channel => channel.stdev > 1), `La captura ${name} debe contener interfaz visible`).toBe(true);
}

async function expectImadaLogo(page: Page, theme: "light" | "dark") {
  const logo = page.locator("[data-imada-logo] img").filter({ visible: true });
  await expect(logo).toHaveCount(1);
  await expect(logo).toHaveAttribute("data-logo-theme", theme);
  await expect.poll(() => logo.evaluate((element: HTMLImageElement) => element.naturalWidth > 0)).toBe(true);
  const rect = (await logo.boundingBox())!;
  expect(rect.width / rect.height).toBeCloseTo(480 / 300, 2);
  return rect;
}

function expectSameLogoBounds(actual: Awaited<ReturnType<typeof expectImadaLogo>>, expected: Awaited<ReturnType<typeof expectImadaLogo>>) {
  for (const key of ["x", "y", "width", "height"] as const) {
    expect(actual[key]).toBeCloseTo(expected[key], 1);
  }
}

async function expectCenteredLogo(page: Page, container: string) {
  const parent = page.locator(container).filter({ visible: true });
  const logo = parent.locator("[data-imada-logo] img:visible");
  const [image, surface] = await Promise.all([logo.boundingBox(), parent.boundingBox()]);
  expect(image).not.toBeNull();
  expect(surface).not.toBeNull();
  expect(Math.abs((image!.x + image!.width / 2) - (surface!.x + surface!.width / 2))).toBeLessThanOrEqual(2);
}

test("official IMADA logo follows system and manual themes across the product", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const widths = [320, 390, 768, 1024, 1440];
  const beforeHydration = await browser.newContext({ colorScheme: "dark" });
  try {
    const cold = await beforeHydration.newPage();
    await cold.route("**/_next/static/chunks/*.js", (route) => route.abort());
    await cold.goto("/login");
    await expectImadaLogo(cold, "dark");
  } finally {
    await beforeHydration.close();
  }

  const anonymous = await browser.newContext({ colorScheme: "dark" });
  try {
    const auth = await anonymous.newPage();
    for (const theme of ["light", "dark"] as const) {
      await auth.emulateMedia({ colorScheme: theme });
      for (const route of ["login", "recover-password"]) {
        await auth.goto(`/${route}`);
        for (const width of widths) {
          await auth.setViewportSize({ width, height: 900 });
          await expectImadaLogo(auth, theme);
          await expectCenteredLogo(auth, "section[aria-labelledby='auth-title']");
          await capture(auth, `brand-${route}-${theme}-${width}`);
        }
      }
    }
    await expect(auth.getByRole("button", { name: "Enviar enlace", exact: true })).toBeEnabled();
    const before = await expectImadaLogo(auth, "dark");
    await auth.emulateMedia({ colorScheme: "light" });
    expect(await expectImadaLogo(auth, "light")).toEqual(before);
  } finally {
    await anonymous.close();
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
  await login(page, "admin", false);
  for (const route of ["calendar", "work-logs", "team", "settings", "change-password"]) {
    await page.evaluate(() => localStorage.setItem("theme", "light"));
    await page.goto(`/${route}`);
    for (const theme of ["light", "dark"] as const) {
      if (theme === "dark" && route === "change-password") {
        await page.evaluate(() => localStorage.setItem("theme", "dark"));
        await page.reload();
      } else if (theme === "dark") {
        const before = await expectImadaLogo(page, "light");
        const navigation = await page.evaluate(() => performance.timeOrigin);
        await page.getByRole("button", { name: "Mi cuenta", exact: true }).click();
        await page.getByRole("button", { name: "Cambiar tema", exact: true }).click();
        await page.getByRole("button", { name: "Cerrar opciones", exact: true }).click();
        expectSameLogoBounds(await expectImadaLogo(page, "dark"), before);
        expect(await page.evaluate(() => performance.timeOrigin)).toBe(navigation);
      }
      for (const width of [...widths].reverse()) {
        await page.setViewportSize({ width, height: 900 });
        await expectImadaLogo(page, theme);
        if (route === "change-password") {
          await expectCenteredLogo(page, "section[aria-labelledby='auth-title']");
        } else if (width >= 768) {
          const sidebar = page.getByRole("complementary", { name: "Barra lateral" });
          const logo = await sidebar.locator("[data-imada-logo] img:visible").boundingBox();
          const toggle = await sidebar.getByRole("button", { name: /^(Contraer|Expandir) navegación$/ }).boundingBox();
          await expectCenteredLogo(page, "aside a:has([data-imada-logo])");
          expect(logo?.width).toBe(width >= 1280 ? 112 : 48);
          expect(width >= 1280 ? logo!.x + logo!.width : logo!.y + logo!.height)
            .toBeLessThanOrEqual(width >= 1280 ? toggle!.x : toggle!.y);
        }
        await capture(page, `brand-${route}-${theme}-${width}`);
      }
      await page.setViewportSize({ width: 1440, height: 900 });
    }
  }
  await page.evaluate(() => localStorage.setItem("theme", "light"));
  await page.goto("/calendar");
  await page.getByRole("button", { name: "Contraer navegación" }).click();
  const compact = await expectImadaLogo(page, "light");
  expect(compact.width).toBe(48);
  await expectCenteredLogo(page, "aside[aria-label='Barra lateral']");
  await capture(page, "brand-sidebar-compact-light");
  await page.getByRole("button", { name: "Mi cuenta", exact: true }).click();
  await page.getByRole("button", { name: "Cambiar tema", exact: true }).click();
  await page.getByRole("button", { name: "Cerrar opciones", exact: true }).click();
  expectSameLogoBounds(await expectImadaLogo(page, "dark"), compact);
  await capture(page, "brand-sidebar-compact-dark");
});

test("account actions fit narrow and wide screens and restore focus", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 540 });
  await login(page, "admin");
  for (const [width, trigger, state] of [[320, "Más", "mobile"], [1440, "Mi cuenta", "desktop"]] as const) {
    await page.setViewportSize({ width, height: 540 });
    const opener = page.getByRole("button", { name: trigger, exact: true });
    await opener.click();
    const panel = page.getByRole("dialog", { name: "Mi cuenta", exact: true });
    await expect(panel.getByText(email("admin"), { exact: true })).toBeVisible();
    await expect(panel.getByRole("link", { name: "Cambiar contraseña" })).toBeVisible();
    await expect(panel.getByRole("button", { name: "Cerrar sesión" })).toBeInViewport();
    await capture(page, `account-${state}`);
    await panel.getByRole("button", { name: "Cambiar tema" }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await panel.getByRole("button", { name: "Cambiar tema" }).click();
    await panel.getByRole("button", { name: "Cerrar opciones" }).click();
    await expect(panel).toBeHidden();
    await expect(opener).toBeFocused();
  }
});

test("administrator routes reflow across every approved breakpoint", async ({ page }) => {
  test.setTimeout(300_000);
  page.on("pageerror", (error) => errors.push(error.message));
  await login(page, "admin");
  const widths = [320, 360, 375, 390, 412, 414, 430, 600, 767, 768, 820, 1023, 1024, 1279, 1280, 1440, 1728, 1920, 2560];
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
    await page.waitForLoadState("networkidle");
  }
  expect(errors).toEqual([]);
});

test("new user uses a compact desktop dialog and a mobile drawer", async ({ page }) => {
  await login(page, "admin");
  await page.setViewportSize({ width: 1440, height: 844 });
  await page.goto("/team");
  await page.getByRole("button", { name: "Nuevo usuario" }).click();
  const desktop = page.getByRole("dialog", { name: "Nuevo usuario" });
  await expect(desktop).toHaveAttribute("data-slot", "dialog-content");
  const bounds = await desktop.boundingBox();
  expect(bounds).not.toBeNull();
  expect(bounds!.height).toBeLessThan(700);
  await expect(desktop.getByRole("button", { name: "Crear usuario" })).toBeVisible();
  await capture(page, "team-new-user-dialog-1440");
  await desktop.getByRole("button", { name: "Cerrar" }).click();

  await page.setViewportSize({ width: 320, height: 700 });
  await page.getByRole("button", { name: "Nuevo usuario" }).click();
  const mobile = page.getByRole("dialog", { name: "Nuevo usuario" });
  await expect(mobile).toHaveAttribute("data-slot", "drawer-popup");
  await expect(mobile.getByRole("button", { name: "Crear usuario" })).toBeVisible();
  await capture(page, "team-new-user-drawer-320");
  await page.setViewportSize({ width: 320, height: 500 });
  const status = mobile.getByRole("combobox", { name: "Estado inicial" });
  await status.scrollIntoViewIfNeeded();
  await status.click();
  await expect(page.getByRole("option", { name: "Pendiente" })).toBeVisible();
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
    await page.getByRole("button", { name: "Agendar tarea", exact: true }).click();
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
    for (const view of ["Usuarios", "Clientes", "Roles y permisos"]) {
      await page.getByRole("tab", { name: view, exact: true }).click();
      await capture(page, `settings-${view}-${width}`);
    }
    await expect(page.getByRole("tab", { name: "Territorios" })).toHaveCount(0);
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

test("small mobile activity editor keeps the last fields and save action reachable", async ({ page }) => {
  await login(page, "admin");
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/calendar");
  await page.getByRole("button", { name: "Agendar tarea", exact: true }).click();
  const form = page.getByRole("dialog", { name: "Agendar tarea" });
  await expect(form.locator("#activity-title")).toBeVisible();
  await form.locator("#activity-customer").scrollIntoViewIfNeeded();
  await expect(form.locator("#activity-customer")).toBeInViewport();
  await expect(form.getByRole("button", { name: "Agendar tarea", exact: true })).toBeInViewport();
  await capture(page, "activity-form-bottom-320");
  await form.locator("summary").filter({ hasText: "Opciones" }).click();
  await form.locator("#activity-part-url").scrollIntoViewIfNeeded();
  await expect(form.locator("#activity-part-url")).toBeInViewport();
  await expect(form.getByRole("button", { name: "Agendar tarea", exact: true })).toBeInViewport();
  await capture(page, "activity-form-advanced-320");
});

test("the activity editor fits its date and time fields across supported widths", async ({ page }) => {
  test.setTimeout(90_000);
  await login(page, "admin");
  await page.goto("/calendar");
  for (const width of [320, 360, 390, 430, 768, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: width === 430 ? 520 : 840 });
    await page.evaluate(dark => {
      const theme = dark ? "dark" : "light";
      document.documentElement.classList.remove("light", "dark");
      document.documentElement.classList.add(theme);
      localStorage.setItem("theme", theme);
    }, width === 360 || width === 1280);
    await page.getByRole("button", { name: "Agendar tarea", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Agendar tarea" });
    const end = dialog.locator("#activity-end-time");
    await end.scrollIntoViewIfNeeded();
    await expect(end).toBeInViewport();
    await expect(dialog.getByRole("button", { name: "Agendar tarea", exact: true })).toBeInViewport();
    const contentWidth = await dialog.evaluate(element => ({ scroll: element.scrollWidth, client: element.clientWidth }));
    expect(contentWidth.scroll).toBeLessThanOrEqual(contentWidth.client);
    if (width === 360 || width === 1440) await capture(page, `activity-form-publication-${width}`);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  }
});

test("technician, access pending, authentication and short-height surfaces", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, "technician");
  await expect(page.getByRole("link", { name: "Administración", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Agendar tarea", exact: true })).toHaveCount(0);
  await capture(page, "technician-calendar");
  await page.goto("/work-logs");
  await expect(page.getByRole("heading", { name: "Registro de tarea", exact: true })).toBeVisible();
  await capture(page, "technician-register-empty");
  await page.goto("/settings");
  await expect(page.getByText("Acceso restringido", { exact: true })).toBeVisible();
  await capture(page, "technician-administration-denied");
  await page.context().clearCookies();
  await login(page, "pending");
  await expect(page.getByRole("heading", { name: "Tu acceso está pendiente" })).toBeVisible();
  for (const width of [320, 390, 820, 1440]) {
    await page.setViewportSize({ width, height: width < 768 ? 700 : 900 });
    await capture(page, `access-pending-${width}`);
  }
  await page.context().clearCookies();
  await login(page, "temporary");
  await expect(page.getByLabel("Nueva contraseña", { exact: true })).toBeVisible();
  for (const width of [320, 390, 820, 1440]) {
    await page.setViewportSize({ width, height: width < 768 ? 700 : 900 });
    await capture(page, `change-password-${width}`);
  }
  await page.context().clearCookies();
  for (const route of ["login", "recover-password", "not-a-real-page"]) {
    await page.goto(`/${route}`);
    for (const [width, height] of [[320, 640], [844, 390], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      await capture(page, `${route}-${width}-${height}`);
    }
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/login");
  await expect(page.getByLabel("Correo electrónico")).toBeInViewport();
  await expect(page.getByRole("button", { name: "Iniciar sesión", exact: true })).toBeEnabled();
  await capture(page, "login-reduced-motion-reflow");
});

test("tablet keeps calendar search and filters aligned and a large directory stays pageable", async ({ page }) => {
  await login(page, "admin");
  await page.goto("/calendar");
  await page.getByRole("tab", { name: "Semana", exact: true }).click();
  const search = page.getByRole("searchbox", { name: "Buscar tareas" });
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
  if (count < 520) {
    await prisma.user.createMany({ data: Array.from({ length: 520 - count }, (_, index) => ({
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
  const pagers = page.getByRole("navigation", { name: "Páginas del equipo" });
  const currentPages = pagers.locator('[aria-current="page"]');
  await expect(currentPages).toHaveText(["1", "1"]);
  const directorySearch = page.getByRole("textbox", { name: "Buscar personas" });
  await directorySearch.fill("example.invalid");

  const sort = page.getByRole("combobox", { name: "Ordenar personas" });
  await sort.click();
  await page.getByRole("option", { name: "Nombre Z–A" }).click();
  await expect(directorySearch).toHaveValue("example.invalid");
  await pagers.last().getByRole("button", { name: "Página siguiente" }).click();
  await expect(currentPages).toHaveText(["2", "2"]);
  await directory.getByRole("row").nth(1).getByRole("button").first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(currentPages).toHaveText(["2", "2"]);
  await expect(directorySearch).toHaveValue("example.invalid");
  await expect(sort).toContainText("Nombre Z–A");
  await pagers.first().getByRole("button", { name: "Página anterior" }).click();
  await expect(currentPages).toHaveText(["1", "1"]);

  const active = page.getByRole("button", { name: "Activos", exact: true });
  await active.click();
  await expect(active).toHaveAttribute("aria-pressed", "true");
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
  measurements.push({ name: "directory-query", engine: test.info().project.name, syntheticUsers: Math.max(520, count), firstPageMs, searchMs });
  await capture(page, "team-directory-return-1280");
});

test("notification pages share state and the popover restores keyboard focus", async ({ page }) => {
  const admin = await prisma.user.findUniqueOrThrow({ where: { email: email("admin") } });
  await prisma.notification.createMany({
    data: Array.from({ length: 11 }, (_, index) => ({
      userId: admin.id,
      title: `Notificación QA ${index + 1}`,
      body: "Fixture de paginación",
      createdAt: new Date(Date.now() - index * 1_000),
    })),
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page, "admin");
  const trigger = page.getByRole("button", { name: /^Notificaciones/ }).filter({ visible: true });
  await trigger.hover();
  await expect(page.locator('[data-slot="tooltip-content"]:visible')).toHaveText("Notificaciones");
  await expect(trigger).not.toHaveAttribute("title");
  await capture(page, "notification-tooltip-1440");
  await trigger.focus();
  await page.keyboard.press("Enter");
  const popup = page.getByRole("dialog", { name: "Notificaciones" });
  await expect(popup).toBeVisible();
  const next = popup.getByRole("button", { name: "Página siguiente" });
  await expect(next).toHaveCount(2);
  await next.last().click();
  await expect(popup.getByText("Página 2", { exact: true })).toHaveCount(2);
  await expect(popup.getByText("Notificación QA 11", { exact: true })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(popup.locator(":focus")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(popup).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("shares compact filters and keeps real server pagination in History and Customers", async ({ page }) => {
  test.setTimeout(90_000);
  const admin = await prisma.user.findUniqueOrThrow({ where: { email: email("admin") } });
  const country = await prisma.country.findUniqueOrThrow({ where: { code: "PA" } });
  const reference = `QA-PAG-${run}`;
  const customerPrefix = `Cliente paginado ${run}`;
  await prisma.workLog.createMany({
    data: Array.from({ length: 22 }, (_, index) => ({
      userId: admin.id, countryId: country.id, status: "COMPLETED", machineReference: `${reference}-${index}`,
      workDate: new Date("2026-11-26"), startedAt: new Date("2026-11-26T12:00:00Z"),
      endedAt: new Date("2026-11-26T13:00:00Z"), durationMinutes: 60,
    })),
  });
  await prisma.customer.createMany({ data: Array.from({ length: 22 }, (_, index) => ({
    name: `${customerPrefix} ${String(index).padStart(2, "0")}`, code: `PG-${run}-${index}`,
  })) });
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page, "admin");

  await page.goto("/work-logs?tab=history");
  const search = page.getByRole("textbox", { name: "Modelo o serie" });
  await search.fill(reference);
  await search.press("Enter");
  const history = page.getByRole("navigation", { name: "Páginas del historial" });
  const rows = page.getByRole("table").getByRole("row");
  await expect(history.getByText("1–20 de 22 registros")).toHaveCount(2);
  await expect(rows).toHaveCount(21);
  await capture(page, "history-first-page-1440");
  await history.last().getByRole("button", { name: "Página siguiente" }).click();
  await expect(history.getByText("21–22 de 22 registros")).toHaveCount(2);
  await expect(rows).toHaveCount(3);
  await expect(page).toHaveURL(/after=/);
  await page.reload();
  await expect(page.getByRole("tab", { name: "Historial" })).toHaveAttribute("aria-selected", "true");
  await expect(search).toHaveValue(reference);
  await history.first().getByRole("button", { name: "Página anterior" }).click();
  await expect(rows).toHaveCount(21);

  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 720 });
    await expect(page.getByRole("list", { name: "Registros de tarea" }).getByRole("listitem")).toHaveCount(20);
    await capture(page, `history-results-${width}`);
    await page.getByRole("button", { name: "Abrir filtros" }).click();
    await expect(page.getByRole("dialog", { name: "Filtrar historial" })).toBeVisible();
    await capture(page, `history-filters-${width}`);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Filtrar historial" })).toBeHidden();
    await history.first().scrollIntoViewIfNeeded();
    await capture(page, `history-pagination-${width}`);
    await page.getByRole("button", { name: new RegExp(`Ver detalle de ${reference}`) }).first().click();
    await expect(page.getByRole("dialog", { name: "Detalle de la tarea" })).toBeVisible();
    await capture(page, `history-detail-${width}`);
    await page.keyboard.press("Escape");
  }

  await page.goto("/settings?tab=customers");
  const customerSearch = page.getByRole("searchbox", { name: "Buscar clientes" });
  await customerSearch.fill(customerPrefix);
  const customers = page.getByRole("navigation", { name: "Páginas de clientes" });
  await expect(customers.getByText("1–20 de 22 clientes")).toHaveCount(2);
  await customers.last().getByRole("button", { name: "Página siguiente" }).click();
  await expect(customers.getByText("21–22 de 22 clientes")).toHaveCount(2);
  await expect(page.getByText(`${customerPrefix} 21`, { exact: true })).toBeVisible();
  await expect(page.getByText(`${customerPrefix} 00`, { exact: true })).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 720 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await capture(page, "customer-results-320");
  const customerActions = page.getByRole("button", { name: `Más acciones de ${customerPrefix} 21` });
  await customerActions.click();
  await expect(page.getByRole("dialog", { name: new RegExp("Acciones de Cliente paginado") }).getByRole("button", { name: "Desactivar cliente" })).toBeVisible();
  await expect(page.getByRole("dialog", { name: new RegExp("Acciones de Cliente paginado") }).getByRole("button", { name: "Eliminar cliente" })).toBeVisible();
  await capture(page, "customer-actions-320");
  await page.keyboard.press("Escape");
  await expect(customerActions).toBeFocused();
  await page.setViewportSize({ width: 390, height: 720 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await capture(page, "customer-results-390");
  await page.getByRole("tab", { name: "Roles y permisos" }).click();
  const categories = page.locator("details.group\\/permission");
  await expect(categories.first()).toHaveAttribute("open", "");
  await categories.first().locator("summary").evaluate((element) => element.scrollIntoView({ block: "center" }));
  await capture(page, "roles-groups-open-390");
  await categories.first().locator("summary").click();
  await expect(categories.first()).not.toHaveAttribute("open");
  await capture(page, "roles-groups-folded-390");
  await page.getByRole("searchbox", { name: "Buscar permisos" }).fill("tareas");
  await expect(categories.first()).toHaveAttribute("open", "");
  await capture(page, "roles-search-390");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("tab", { name: "Clientes" }).click();
  await page.getByRole("button", { name: "Filtros", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Filtrar clientes" })).toBeVisible();
  await capture(page, "customer-filters-1440");
  await page.keyboard.press("Escape");

  for (const view of ["month", "week"]) {
    await page.goto(`/calendar?view=${view}`);
    const list = page.getByRole("button", { name: "Lista diaria" });
    await list.click();
    await expect(list).toHaveAttribute("aria-pressed", "true");
    if (view === "month") await expect(page.getByLabel("Seleccionar fecha del calendario").first()).toBeVisible();
    else await expect(page.getByLabel("Seleccionar día de la semana")).toBeVisible();
    await capture(page, `calendar-${view}-daily-1440`);
  }

  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/calendar?view=agenda");
    const agendaSearch = page.getByRole("textbox", { name: "Buscar agenda" });
    await agendaSearch.fill("mantenimiento");
    await expect(page.getByRole("tab", { name: "Por estado" })).toBeVisible();
    await page.getByRole("button", { name: "Filtros", exact: true }).click();
    const panel = page.getByRole("dialog", { name: "Opciones de Agenda" });
    await expect(panel.getByRole("tab", { name: "Por estado" })).toHaveCount(0);
    await panel.getByRole("combobox", { name: "Todos los estados" }).click();
    await page.getByRole("option", { name: "Planificada", exact: true }).click();
    await expect(panel.getByRole("button", { name: "Restablecer" })).toBeVisible();
    await capture(page, `agenda-filters-${width}`);
    await panel.getByRole("button", { name: "Restablecer" }).click();
    await expect(panel.getByRole("button", { name: "Restablecer" })).toHaveCount(0);
    if (width < 1280) await panel.getByRole("button", { name: "Ver resultados" }).click();
    else await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(agendaSearch).toHaveValue("mantenimiento");
  }
});

test("keeps four Calendar views separated and keyboard reachable at 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await login(page, "admin");
  await page.goto("/calendar");
  await expect(page.getByRole("heading", { name: "Calendario", exact: true })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Agenda", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("textbox", { name: "Buscar agenda" })).toBeEnabled();
  await capture(page, "calendar-agenda-tabs-320");
  const tabs = page.getByRole("tablist", { name: "Vista del calendario" }).getByRole("tab");
  await expect(tabs).toHaveCount(4);
  const boxes = await tabs.evaluateAll((nodes) => nodes.map((node) => {
    const box = node.getBoundingClientRect();
    return { left: box.left, right: box.right, height: box.height, text: node.textContent?.trim() };
  }));
  expect(boxes.map((box) => box.text)).toEqual(["Agenda", "Mes", "Semana", "Técnicos"]);
  for (const box of boxes) expect(box.height).toBeGreaterThanOrEqual(44);
  for (let index = 1; index < boxes.length; index += 1) expect(boxes[index].left).toBeGreaterThanOrEqual(boxes[index - 1].right);
  await tabs.nth(2).focus();
  await page.keyboard.press("ArrowRight");
  await expect(tabs.nth(3)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(tabs.nth(3)).toHaveAttribute("aria-selected", "true");
  await capture(page, "calendar-tabs-320");
  for (const width of [320, 360, 390, 412, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const dock = page.getByRole("navigation", { name: "Navegación móvil" });
    if (width < 768) {
      await expect(dock.getByRole("link", { name: "Calendario", exact: true })).toHaveText("Calendario");
      await expect(dock.getByRole("link")).toHaveCount(3);
      await expect(dock.getByRole("button", { name: "Más", exact: true })).toBeVisible();
      const labels = await dock.locator("a span").evaluateAll(nodes => nodes.map(node => node.scrollWidth <= node.clientWidth));
      expect(labels.every(Boolean)).toBe(true);
    } else await expect(dock).toBeHidden();
    await capture(page, `navigation-${width}`);
  }
});

test("opens an authorized activity beyond Calendar's 250-item overview", async ({ page }) => {
  const [admin, country, type, status, priority] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { email: email("admin") } }),
    prisma.country.findUniqueOrThrow({ where: { code: "PA" } }),
    prisma.activityType.findFirstOrThrow(),
    prisma.activityStatus.findUniqueOrThrow({ where: { code: "PLANNED" } }),
    prisma.priority.findFirstOrThrow(),
  ]);
  const dates = { startsAt: new Date("2001-02-01T10:00:00Z"), endsAt: new Date("2001-02-01T11:00:00Z") };
  const context = { countryId: country.id, typeId: type.id, statusId: status.id, priorityId: priority.id, createdById: admin.id };
  const newer = await prisma.activity.count({ where: { startsAt: { gt: dates.startsAt } } });
  if (newer < 250) await prisma.activity.createMany({ data: Array.from({ length: 250 - newer }, (_, index) => ({
    ...context, title: `Ventana sintética ${run}-${index}`, startsAt: new Date("2002-01-01T10:00:00Z"), endsAt: new Date("2002-01-01T11:00:00Z"),
  })) });
  const target = await prisma.activity.create({ data: { ...context, ...dates, title: `Actividad anterior ${run}` } });
  await login(page, "admin");
  await page.goto("/calendar?view=agenda");
  await page.getByRole("textbox", { name: "Buscar agenda" }).fill(target.title);
  const result = page.getByRole("button", { name: new RegExp(target.title) }).filter({ has: page.getByText(target.title, { exact: true }) });
  await expect(result).toBeVisible();
  await result.click();
  await expect(page.getByRole("dialog")).toContainText(target.title);
  await page.keyboard.press("Escape");
  await expect(result).toBeFocused();
  await page.goto(`/calendar?view=month&date=2001-02-01&search=${encodeURIComponent(target.title)}`);
  await expect(page.getByRole("button", { name: new RegExp(target.title) })).toBeVisible();
  await page.goto(`/activities/${target.id}`);
  await expect(page).toHaveURL(new RegExp(`/calendar\\?view=agenda&activityId=${target.id}`));
  await expect(page.getByRole("dialog")).toContainText(target.title);
});

test("Agenda search paginates authorized matches and excludes countries denied to the actor", async ({ page }) => {
  const [technician, allowed, denied, type, status, priority, permission] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { email: email("technician") } }),
    prisma.country.findUniqueOrThrow({ where: { code: "PA" } }),
    prisma.country.findFirstOrThrow({ where: { code: { not: "PA" } } }),
    prisma.activityType.findFirstOrThrow(),
    prisma.activityStatus.findUniqueOrThrow({ where: { code: "PLANNED" } }),
    prisma.priority.findFirstOrThrow(),
    prisma.permission.findUniqueOrThrow({ where: { key: "activity:read" } }),
  ]);
  await prisma.userPermissionOverride.create({ data: {
    userId: technician.id, permissionId: permission.id, countryId: denied.id, effect: "DENY",
    createdById: technician.id, scopeKey: `COUNTRY:${denied.id}`,
  } });
  const prefix = `Prueba de alcance ${run}`;
  const common = { startsAt: new Date("2001-03-01T10:00:00Z"), endsAt: new Date("2001-03-01T11:00:00Z"),
    typeId: type.id, statusId: status.id, priorityId: priority.id, createdById: technician.id };
  await prisma.activity.createMany({ data: [
    ...Array.from({ length: 22 }, (_, index) => ({ ...common, title: `${prefix} visible ${index + 1}`, countryId: allowed.id })),
    { ...common, title: `${prefix} oculta`, countryId: denied.id },
  ] });
  await login(page, "technician");
  await page.goto("/calendar?view=agenda");
  await page.getByRole("button", { name: "Todas las tareas", exact: true }).click();
  await page.getByRole("textbox", { name: "Buscar agenda" }).fill(prefix);
  const pagers = page.getByRole("navigation", { name: "Páginas de búsqueda de tareas" });
  await expect(pagers.getByText("1–20 de 22 tareas")).toHaveCount(2);
  await expect(page.getByText(new RegExp(`^${prefix} visible \\d+$`))).toHaveCount(20);
  await capture(page, "agenda-global-pagination-1440");
  await pagers.last().getByRole("button", { name: "Página siguiente" }).click();
  await expect(pagers.getByText("21–22 de 22 tareas")).toHaveCount(2);
  await expect(page.getByText(`${prefix} oculta`, { exact: true })).toHaveCount(0);
  await pagers.first().getByRole("button", { name: "Página anterior" }).click();
  await expect(pagers.getByText("1–20 de 22 tareas")).toHaveCount(2);
});

test("Calendar events open from the keyboard in Month, Week and technician comparison", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const admin = await prisma.user.findUniqueOrThrow({ where: { email: email("admin") } });
  const [country, type, status, priority] = await Promise.all([
    prisma.country.findUniqueOrThrow({ where: { code: "PA" } }),
    prisma.activityType.findFirstOrThrow(),
    prisma.activityStatus.findUniqueOrThrow({ where: { code: "PLANNED" } }),
    prisma.priority.findFirstOrThrow(),
  ]);
  const title = `Turno accesible ${run}`;
  const day = "2030-01-15";
  const technician = await prisma.user.findUniqueOrThrow({ where: { email: email("technician") } });
  const categories = { countryId: country.id, typeId: type.id, statusId: status.id, priorityId: priority.id, createdById: admin.id };
  await prisma.activity.createMany({ data: [
    { ...categories, title, assignedToId: admin.id, startsAt: new Date(`${day}T13:00:00Z`), endsAt: new Date(`${day}T14:00:00Z`) },
    { ...categories, title: `${title} · Segundo técnico`, assignedToId: technician.id, startsAt: new Date(`${day}T13:30:00Z`), endsAt: new Date(`${day}T15:00:00Z`) },
  ] });
  await login(page, "admin");
  for (const [view, key] of [["month", "Enter"], ["week", "Space"], ["technician", "Enter"]]) {
    await page.goto(`/calendar?view=${view}&date=${day}&search=${encodeURIComponent(title)}`);
    await expect(page.getByRole("searchbox", { name: "Buscar tareas" })).toBeEnabled();
    if (view === "technician") {
      const compare = page.getByRole("button", { name: "Comparar horarios" });
      await compare.press("Enter");
      await expect(compare).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByRole("button", { name: `${title} · Segundo técnico`, exact: true })).toBeVisible();
      await expect(page.getByText("1 en paralelo", { exact: true })).toHaveCount(2);
    }
    const event = page.getByRole("button", { name: new RegExp(title) }).filter({ visible: true, hasNotText: "Segundo técnico" }).first();
    await expect(event).toBeVisible();
    await capture(page, `calendar-keyboard-${view}-1440`);
    await event.press(key);
    const detail = page.getByRole("dialog", { name: "Detalle de tarea" });
    await expect(detail).toContainText(title);
    await page.keyboard.press("Escape");
    await expect(detail).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`view=${view}`));
    await expect(event).toBeFocused();
  }
});

test("a busy month recovers from a real request failure and discards superseded reads", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page, "admin");
  const [admin, country, type, status, priority] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { email: email("admin") } }),
    prisma.country.findUniqueOrThrow({ where: { code: "PA" } }),
    prisma.activityType.findFirstOrThrow(),
    prisma.activityStatus.findUniqueOrThrow({ where: { code: "PLANNED" } }),
    prisma.priority.findFirstOrThrow(),
  ]);
  const prefix = "Inspección de flota";
  await prisma.activity.createMany({ data: Array.from({ length: 20 }, (_, index) => ({
    title: `${prefix} ${index + 1} · ${run}`,
    startsAt: new Date("2032-08-18T13:00:00Z"),
    endsAt: new Date(Date.parse("2032-08-18T13:00:00Z") + (index + 2) * 60_000),
    countryId: country.id, typeId: type.id, statusId: status.id, priorityId: priority.id, createdById: admin.id,
  })) });
  await page.route("**/api/calendar/period?*", route => route.abort("failed"), { times: 1 });
  await page.goto(`/calendar?view=month&date=2032-08-18&search=${encodeURIComponent(run)}`);
  await expect(page.getByText(/No se pudo actualizar el periodo/)).toBeVisible();
  await page.getByRole("button", { name: "Reintentar" }).click();
  await expect(page.getByText(/No se pudo actualizar el periodo/)).toBeHidden();
  const more = page.getByRole("button", { name: /^\+\d+ más$/ });
  await expect(more).toBeVisible();
  await more.click();
  const daily = page.getByRole("dialog", { name: "miércoles 18 de agosto" });
  await expect(daily.getByRole("button", { name: new RegExp(prefix) })).toHaveCount(20);
  await capture(page, "calendar-dense-day-1440");
  await page.keyboard.press("Escape");
  await expect(more).toBeFocused();
  await page.route("**/api/calendar/period?*", async route => {
    const start = new URL(route.request().url()).searchParams.get("start");
    if (start?.startsWith("2032-06")) await route.fulfill({ status: 500, body: "" });
    else await route.continue();
  });
  await page.getByRole("button", { name: "Periodo anterior" }).click();
  await page.getByRole("button", { name: "Periodo siguiente" }).click();
  await expect(more).toBeVisible();
  await expect(page.getByText(/No se pudo actualizar el periodo/)).toBeHidden();
  await page.getByRole("tab", { name: "Semana" }).click();
  const visibleTasks = page.getByRole("region", { name: "Horario semanal" }).locator(".weekly-event");
  await expect(visibleTasks).toHaveCount(20);
  const dayTasks = page.getByRole("region", { name: "Tareas del día seleccionado" }).getByRole("button", { name: new RegExp(prefix) });
  await expect(dayTasks).toHaveCount(20);
  await capture(page, "calendar-dense-week-1440");
  await dayTasks.first().click();
  await expect(page.getByRole("dialog", { name: "Detalle de tarea" })).toBeVisible();
});

test("a normal week shows five individual tasks with their real durations", async ({ page }) => {
  test.setTimeout(90_000);
  await login(page, "admin");
  const [admin, country, type, status, priority] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { email: email("admin") } }),
    prisma.country.findUniqueOrThrow({ where: { code: "PA" } }),
    prisma.activityType.findFirstOrThrow(),
    prisma.activityStatus.findUniqueOrThrow({ where: { code: "PLANNED" } }),
    prisma.priority.findFirstOrThrow(),
  ]);
  const prefix = "Mantenimiento hidráulico";
  const start = Date.parse("2033-07-20T13:00:00Z");
  await prisma.activity.createMany({ data: [5, 30, 60, 120, 180].map((minutes, index) => ({
    title: `${prefix} ${index + 1} · ${run}`, startsAt: new Date(start), endsAt: new Date(start + minutes * 60_000),
    countryId: country.id, typeId: type.id, statusId: status.id, priorityId: priority.id, createdById: admin.id,
  })) });
  for (const width of [390, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/calendar?view=week&date=2033-07-20&search=${encodeURIComponent(run)}`);
    if (width < 1280) {
      await expect(page.getByRole("button", { name: new RegExp(prefix) })).toHaveCount(5);
    } else {
      const day = page.getByRole("region", { name: "Tareas del día seleccionado" });
      await expect(day.getByRole("button", { name: new RegExp(prefix) })).toHaveCount(5);
      const grid = page.getByRole("region", { name: "Horario semanal" });
      await expect(grid.locator(".weekly-event")).toHaveCount(5);
      const longTask = grid.getByRole("button", { name: new RegExp(`${prefix} 5`) });
      await expect(longTask).toHaveCSS("height", "192px");
    }
    await capture(page, `calendar-week-normal-${width}`);
    if (width === 1440) {
      await page.getByRole("button", { name: "Agendar tarea el 18 de julio a las 09:00" }).click();
      const form = page.getByRole("dialog", { name: "Agendar tarea" });
      await expect(form.locator("#activity-start-date")).toContainText(/18 jul 2033/i);
      await expect(form.locator("#activity-start-time")).toContainText(/9:00/);
      await page.keyboard.press("Escape");
    }
  }
});

test("long location and activity collections request the next page from the server", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const admin = await prisma.user.findUniqueOrThrow({ where: { email: email("admin") } });
  const [country, type, status, priority] = await Promise.all([
    prisma.country.findUniqueOrThrow({ where: { code: "PA" } }),
    prisma.activityType.findFirstOrThrow(),
    prisma.activityStatus.findUniqueOrThrow({ where: { code: "PLANNED" } }),
    prisma.priority.findFirstOrThrow(),
  ]);
  const customer = await prisma.customer.create({ data: { name: `Cliente ubicaciones ${run}` } });
  const startsAt = new Date();
  const activity = await prisma.activity.create({ data: {
    title: `Actividad con historial ${run}`, startsAt, endsAt: new Date(startsAt.getTime() + 3_600_000),
    countryId: country.id, typeId: type.id, statusId: status.id, priorityId: priority.id, createdById: admin.id,
  } });
  const indices = Array.from({ length: 22 }, (_, index) => index);
  await Promise.all([
    prisma.customerLocation.createMany({ data: indices.map(index => ({ customerId: customer.id, name: `Planta ${index + 1}`, sortOrder: index })) }),
    prisma.activityComment.createMany({ data: indices.map(index => ({ activityId: activity.id, authorId: admin.id, body: `Comentario sintético ${index + 1}`, createdAt: new Date(startsAt.getTime() + index) })) }),
    prisma.auditLog.createMany({ data: indices.map(index => ({ entityType: "Activity", entityId: activity.id, actorId: admin.id, action: "UPDATE_ACTIVITY", createdAt: new Date(startsAt.getTime() + index) })) }),
  ]);
  await login(page, "admin");
  await page.goto(`/settings?tab=customers&q=${encodeURIComponent(customer.name)}`);
  await expect(page.getByRole("searchbox", { name: "Buscar clientes" })).toBeEnabled();
  await page.getByText("Ubicaciones (22)", { exact: true }).click();
  const locations = page.getByRole("navigation", { name: "Páginas de ubicaciones" });
  await expect(locations.getByText("1–20 de 22 ubicaciones")).toHaveCount(2);
  await expect(page.getByRole("textbox", { name: "Nombre de ubicación Planta 22", exact: true })).toHaveCount(0);
  await locations.last().getByRole("button", { name: "Página siguiente" }).click();
  await expect(locations.getByText("21–22 de 22 ubicaciones")).toHaveCount(2);
  await expect(page.getByRole("textbox", { name: "Nombre de ubicación Planta 22", exact: true })).toBeVisible();
  await capture(page, "customer-locations-pagination-1440");

  await page.goto(`/activities/${activity.id}`);
  const detail = page.getByRole("dialog", { name: "Detalle de tarea" });
  await expect(detail).toContainText(activity.title);
  for (const [tab, label] of [["Comentarios", "Páginas de comentarios"], ["Historial", "Páginas de auditoría"]]) {
    await detail.getByRole("tab", { name: new RegExp(tab) }).click();
    const pages = detail.getByRole("navigation", { name: label });
    await expect(pages.getByText("1–20 de 22 resultados")).toHaveCount(2);
    await pages.last().getByRole("button", { name: "Página siguiente" }).click();
    await expect(pages.getByText("21–22 de 22 resultados")).toHaveCount(2);
    await pages.first().getByRole("button", { name: "Página anterior" }).click();
    await expect(pages.getByText("1–20 de 22 resultados")).toHaveCount(2);
  }
});

test("administration resolves an ambiguous work context using an authorized preference", async ({ page }) => {
  const technician = await prisma.user.findUniqueOrThrow({ where: { email: email("technician") } });
  const country = await prisma.country.findUniqueOrThrow({ where: { code: "PA" } });
  await prisma.user.update({ where: { id: technician.id }, data: { defaultWorkScope: null } });
  try {
    await login(page, "admin");
    await page.goto("/team");
    await expect(page).toHaveURL(/\/settings\?tab=users/);
    await page.getByRole("textbox", { name: "Buscar personas" }).fill(technician.email!);
    await page.getByRole("button", { name: new RegExp(`Visual technician · ${run}`) }).click();
    await page.getByText("Configuración del registro", { exact: false }).click();
    await expect(page.getByText(/Elige un lugar autorizado/)).toBeVisible();
    await page.getByRole("combobox", { name: "Lugar de trabajo habitual" }).click();
    await page.getByRole("option", { name: country.name, exact: true }).click();
    await page.getByRole("button", { name: "Guardar configuración" }).click();
    await expect.poll(async () => {
      const user = await prisma.user.findUniqueOrThrow({ where: { id: technician.id } });
      return user.defaultWorkScope;
    }).toBe(`COUNTRY:${country.id}`);
    await expect.poll(() => prisma.auditLog.count({
      where: { entityId: technician.id, action: "UPDATE_USER_REGISTRATION_CONTEXT" },
    })).toBe(1);
  } finally {
    await prisma.user.update({ where: { id: technician.id }, data: { defaultWorkScope: `COUNTRY:${country.id}` } });
  }
});

test("an authorized technician starts directly from Registro without visiting Calendar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const technician = await prisma.user.findUniqueOrThrow({ where: { email: email("technician") } });
  const navigation: string[] = [];
  page.on("framenavigated", frame => {
    if (frame === page.mainFrame()) navigation.push(new URL(frame.url()).pathname);
  });
  await page.goto("/login?callbackUrl=%2Fwork-logs");
  const submit = page.getByRole("button", { name: "Iniciar sesión", exact: true });
  await expect(submit).toBeEnabled();
  await page.getByLabel("Correo electrónico").fill(email("technician"));
  await page.getByLabel("Contraseña", { exact: true }).fill(password);
  await submit.click();
  await expect(page).toHaveURL(/\/work-logs$/);
  const start = page.getByRole("button", { name: "Marcar hora de inicio", exact: true });
  await expect(start).toBeEnabled();
  await expect(page.locator("#work-log-territory")).toHaveCount(0);
  await capture(page, "registro-inicio-directo-390");
  await start.click();
  await expect(page.getByRole("heading", { name: "Tarea en curso" })).toBeVisible();
  await expect(page).toHaveURL(/\/work-logs$/);
  expect(navigation).not.toContain("/calendar");
  await expect.poll(() => prisma.workLog.count({
    where: { userId: technician.id, status: "IN_PROGRESS", activityId: null },
  })).toBe(1);
  await capture(page, "registro-jornada-directa-390");
  await page.setViewportSize({ width: 320, height: 500 });
  const description = page.locator("#work-log-description");
  await description.scrollIntoViewIfNeeded();
  await description.focus();
  await expect(description).toBeInViewport();
  await expect(page.getByRole("button", { name: "Guardar como borrador" })).toBeInViewport();
  const overlap = await page.evaluate(() => {
    const field = document.querySelector("#work-log-description")!.getBoundingClientRect();
    const actions = document.querySelector("[data-slot='sticky-form-actions']")!.getBoundingClientRect();
    return field.bottom - actions.top;
  });
  expect(overlap).toBeLessThanOrEqual(0);
  const files = page.getByRole("button", { name: "Archivos", exact: true });
  await files.scrollIntoViewIfNeeded();
  const fileOverlap = await page.evaluate(() => {
    const field = Array.from(document.querySelectorAll("button")).find((button) => button.textContent?.trim() === "Archivos")!.getBoundingClientRect();
    const actions = document.querySelector("[data-slot='sticky-form-actions']")!.getBoundingClientRect();
    return field.bottom - actions.top;
  });
  expect(fileOverlap).toBeLessThanOrEqual(0);
  await capture(page, "registro-jornada-activa-baja-320");
});

test("a technician can change or clear a scheduled activity and start only on confirmation", async ({ page }) => {
  const [user, country, type, status, priority] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { email: email("admin") } }),
    prisma.country.findUniqueOrThrow({ where: { code: "PA" } }),
    prisma.activityType.findFirstOrThrow(),
    prisma.activityStatus.findUniqueOrThrow({ where: { code: "PLANNED" } }),
    prisma.priority.findFirstOrThrow(),
  ]);
  const titles = [`Inspección hidráulica ${run}`, `Revisión de cargador ${run}`, `Ajuste de mástil ${run}`];
  const customer = await prisma.customer.create({
    data: { name: `Cliente para registro ${run}`, locations: { create: { name: "Bodega principal" } } },
    include: { locations: true },
  });
  const existingJourneys = await prisma.workLog.count({ where: { userId: user.id } });
  await prisma.activity.createMany({ data: titles.map((title, index) => ({
    title, startsAt: new Date(Date.now() + (index + 1) * 86_400_000),
    endsAt: new Date(Date.now() + (index + 1) * 86_400_000 + 900_000),
    countryId: country.id, typeId: type.id, statusId: status.id, priorityId: priority.id,
    createdById: user.id, assignedToId: user.id, schedulingTimezone: "America/Panama",
    customerId: customer.id, customerLocationId: customer.locations[0].id,
    machineReference: "SERIE-230", partNumber: "PARTE-007", description: "Inspección prevista",
  })) });
  await page.setViewportSize({ width: 390, height: 840 });
  await login(page, "admin");
  await page.goto("/work-logs");
  const picker = page.getByRole("combobox", { name: "Tarea para registrar" });
  await picker.click();
  await page.getByRole("option", { name: new RegExp(titles[0]) }).click();
  await expect(page.getByText(/Registrarás/)).toBeVisible();
  await picker.click();
  await expect(page.locator("[cmdk-item][data-checked=true]")).toHaveCount(1);
  await capture(page, "registro-selector-390");
  await page.getByRole("combobox", { name: "Buscar tareas agendadas" }).fill("cargador");
  await page.getByRole("option", { name: new RegExp(titles[1]) }).click();
  await expect(picker).toContainText(titles[1]);
  await page.getByRole("button", { name: "Quitar tarea agendada" }).click();
  await expect(picker).toHaveText("Selecciona una tarea");
  await expect(page.locator("#work-log-territory")).toHaveCount(0);
  expect(await prisma.workLog.count({ where: { userId: user.id } })).toBe(existingJourneys);
  for (const width of [320, 360, 430, 768, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 850 });
    await expect(page.getByRole("button", { name: "Marcar hora de inicio", exact: true })).toBeInViewport();
    if (width === 768 || width === 1440) await capture(page, `registro-modalidades-${width}`);
  }
  await page.setViewportSize({ width: 390, height: 840 });
  const activity = await prisma.activity.findFirstOrThrow({ where: { title: titles[1], assignedToId: user.id } });
  await page.goto(`/calendar?activityId=${activity.id}`);
  const detail = page.getByRole("dialog", { name: "Detalle de tarea" });
  await expect(detail).toContainText(titles[1]);
  await detail.getByRole("button", { name: "Marcar hora de inicio", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Tarea en curso" })).toBeVisible();
  await expect.poll(() => prisma.workLog.count({
    where: { userId: user.id, countryId: country.id, activityId: activity.id, status: "IN_PROGRESS" },
  })).toBe(1);
  await expect(page.getByRole("combobox", { name: "Cliente", exact: true })).toContainText(customer.name);
  await expect(page.getByRole("textbox", { name: "Ubicación", exact: true })).toHaveValue("Bodega principal");
  await expect(page.getByLabel("Modelo o número de serie")).toHaveValue("SERIE-230");
  await page.goto("/work-logs");
  const description = page.getByLabel("Descripción del trabajo realizado");
  await expect(description).toHaveValue("");
  await expect(page.getByRole("heading", { name: "Registro de tarea", exact: true })).toBeVisible();
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await capture(page, "registro-precarga-390");
  for (const width of [768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await capture(page, `registro-precarga-${width}`);
  }
  await page.setViewportSize({ width: 390, height: 840 });
  await page.getByText("Trabajo previsto", { exact: true }).click();
  await expect(page.getByText("Referencia · PARTE-007")).toBeVisible();
  await expect(page.getByText("Inspección prevista", { exact: true })).toBeVisible();
  await description.fill("Inspección realizada en el sitio.");
  await page.getByRole("button", { name: "Guardar como borrador" }).click();
  await expect(page.getByText("Borrador guardado", { exact: true })).toBeVisible();
  await page.reload();
  await expect(description).toHaveValue("Inspección realizada en el sitio.");
  await page.getByRole("button", { name: "Marcar hora de finalización", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Marcar hora de finalización", exact: true }).click();
  await page.getByRole("button", { name: "Guardar registro de tarea", exact: true }).click();
  await expect.poll(() => prisma.workLog.count({ where: {
    userId: user.id, activityId: activity.id, status: "COMPLETED",
    description: "Inspección realizada en el sitio.",
  } })).toBe(1);
});

test("manages user zones and reads original journey times from a browser in another zone", async ({ browser }) => {
  test.setTimeout(60_000);
  const context = await browser.newContext({ timezoneId: "Asia/Tokyo", viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    await login(page, "admin");
    const technician = await prisma.user.findUniqueOrThrow({ where: { email: email("technician") } });
    await prisma.user.update({ where: { id: technician.id }, data: { timezone: "Europe/Madrid" } });
    await page.goto("/team");
    await page.getByRole("button", { name: "Nuevo usuario", exact: true }).click();
    const create = page.getByRole("dialog", { name: "Nuevo usuario" });
    for (const width of [390, 820, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(create.getByRole("combobox", { name: "Zona horaria" })).toContainText("Panamá");
      await capture(page, `timezone-user-create-${width}`);
    }
    await create.getByRole("button", { name: "Cerrar", exact: true }).click();

    async function openEditor() {
      await page.getByRole("textbox", { name: "Buscar personas" }).fill(email("technician"));
      await page.getByRole("button", { name: new RegExp(email("technician")) }).click();
      await page.getByRole("button", { name: "Editar usuario" }).click();
    }
    await page.setViewportSize({ width: 390, height: 900 });
    await openEditor();
    const editor = page.getByRole("dialog", { name: "Editar usuario" });
    const zone = editor.getByRole("combobox", { name: "Zona horaria" });
    await expect(zone).toContainText("España peninsular (Madrid)");
    for (const width of [390, 820, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await capture(page, `timezone-user-edit-${width}`);
    }
    await zone.click();
    await page.getByRole("option", { name: "Panamá", exact: true }).click();
    await editor.getByRole("button", { name: "Guardar cambios" }).click();
    const saveRequest = Promise.withResolvers<void>();
    const teamRoute = /\/settings\?.*tab=users/;
    await page.route(teamRoute, async (route) => {
      if (route.request().method() === "POST") await saveRequest.promise;
      await route.continue();
    });
    try {
      await page.getByRole("alertdialog").getByRole("button", { name: "Guardar cambios" }).click();
      await expect(editor.getByRole("button", { name: "Guardando…" })).toBeDisabled();
    } finally {
      saveRequest.resolve();
      await page.unrouteAll({ behavior: "wait" });
    }
    await expect(page.locator("[data-sonner-toast]").filter({ hasText: "Perfil actualizado y registrado en auditoría" })).toBeVisible();
    await expect.poll(async () => (await prisma.user.findUniqueOrThrow({ where: { id: technician.id } })).timezone).toBe("America/Panama");
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { entityId: technician.id, action: "UPDATE_MANAGED_USER" },
      orderBy: { createdAt: "desc" },
    });
    expect(audit.metadata).toMatchObject({ before: { timezone: "Europe/Madrid" }, after: { timezone: "America/Panama" } });
    await page.goto("/team");
    await openEditor();
    await expect(zone).toContainText("Panamá");

    const country = await prisma.country.findUniqueOrThrow({ where: { code: "PA" } });
    const admin = await prisma.user.findUniqueOrThrow({ where: { email: email("admin") } });
    await prisma.user.update({ where: { id: admin.id }, data: { timezone: "Europe/Madrid" } });
    const [type, status, priority] = await Promise.all([
      prisma.activityType.findFirstOrThrow(),
      prisma.activityStatus.findUniqueOrThrow({ where: { code: "PLANNED" } }),
      prisma.priority.findFirstOrThrow(),
    ]);
    const title = `Horario Madrid ${run}`;
    await prisma.activity.create({ data: {
      title, schedulingTimezone: "Europe/Madrid",
      startsAt: new Date("2026-10-25T08:00:00Z"), endsAt: new Date("2026-10-25T09:00:00Z"),
      countryId: country.id, typeId: type.id, statusId: status.id, priorityId: priority.id, createdById: admin.id,
    } });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/calendar?view=agenda");
    await page.getByRole("textbox", { name: "Buscar agenda" }).fill(title);
    const row = page.getByRole("article").filter({ hasText: title });
    await expect(row.getByText("09:00", { exact: true })).toBeVisible();
    await capture(page, "timezone-agenda-madrid-390");

    for (const [label, timezone, workDate] of [["panama", "America/Panama", "2026-12-01"], ["madrid", "Europe/Madrid", "2026-12-02"]]) {
      const record = await prisma.workLog.create({ data: {
        userId: technician.id, countryId: country.id, status: "COMPLETED", timezone,
        workDate: new Date(workDate), startedAt: new Date("2026-12-02T02:30:00Z"),
        endedAt: new Date("2026-12-02T03:30:00Z"), completedAt: new Date("2026-12-02T03:32:00Z"),
        durationMinutes: 60, machineReference: `TZ-${label}-${run}`,
      } });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`/work-logs?record=calendar:${record.id}`);
      const detail = page.getByRole("dialog", { name: "Detalle de la tarea" });
      await expect(detail.getByText(new RegExp(timezone))).toBeVisible();
      await expect(detail.getByText(label === "panama" ? "01/12/2026" : "02/12/2026", { exact: true })).toBeVisible();
      await expect(detail.getByText(new RegExp(label === "panama" ? "09:30 p" : "03:30 a"))).toBeVisible();
      await capture(page, `timezone-history-${label}-390`);
    }
  } finally {
    await context.close();
  }
});

test("phase 2 waits for navigation intent before loading protected destinations in the shell", async ({ page }) => {
  await login(page, "admin");
  const prefetched: string[] = [];
  const destinations = new Set(["/work-logs", "/team", "/settings", "/change-password"]);
  page.on("request", (request) => {
    const url = new URL(request.url());
    const headers = request.headers();
    if (destinations.has(url.pathname) && (headers["next-router-prefetch"] || headers["next-router-segment-prefetch"])) {
      prefetched.push(url.pathname);
    }
  });
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.reload();
  await page.getByRole("link", { name: "Registro de tarea", exact: true }).waitFor();
  await page.waitForLoadState("networkidle");
  expect(prefetched).toEqual([]);
  await page.getByRole("link", { name: "Registro de tarea", exact: true }).click();
  await expect(page).toHaveURL(/\/work-logs$/);
  await expect(page.getByRole("heading", { name: "Registro de tarea" })).toBeVisible();
});
