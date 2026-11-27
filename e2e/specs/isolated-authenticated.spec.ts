import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { decodePDFRawStream, PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import sharp from "sharp";

const url = "mysql://fixture:fixture@127.0.0.1:33317/imada_qa_disposable";
const password = "Browser-synthetic-12345";
const run = randomUUID().slice(0, 10);
const email = (role: string) => `${role}-${run}@example.invalid`;
let activityId: string;
let outOfScopeActivityId: string;
let calendarWorkLogId: string;
let historicalUserId: string;
let prisma: PrismaClient;
let fakeResend: Server | undefined;
type SyntheticMessage = { to: string[]; subject: string; text: string; attachments?: { filename: string; content: string }[] };
const mailbox: SyntheticMessage[] = [];

function documentText(document: PDFDocument) {
  return document.getPages().flatMap((page) => {
    const contents = page.node.Contents();
    const streams = contents instanceof PDFArray ? contents.asArray().map((ref) => document.context.lookup(ref)) : [contents];
    return streams.flatMap((stream) => {
      if (!(stream instanceof PDFRawStream)) return [];
      const operators = Buffer.from(decodePDFRawStream(stream).decode()).toString("latin1");
      return Array.from(operators.matchAll(/<([\da-fA-F]+)> Tj/g), ([, hex]) => Buffer.from(hex, "hex").toString("latin1"));
    });
  });
}

test.skip(process.env.IMADA_ISOLATED_BROWSER_QA !== "1", "Requires the explicitly isolated MariaDB and local application.");

test.beforeAll(async () => {
  const isolatedMail = process.env.IMADA_ISOLATED_EMAIL_QA === "1" &&
    process.env.RESEND_API_KEY === "synthetic-qa-key" &&
    process.env.RESEND_TEST_BASE_URL === "http://127.0.0.1:39318";
  if (process.env.E2E_BASE_URL !== "http://127.0.0.1:39261" ||
      process.env.DATABASE_URL !== url || (process.env.RESEND_API_KEY && !isolatedMail)) {
    throw new Error("Refusing to run authenticated E2E outside isolated QA");
  }
  prisma = new PrismaClient({ adapter: new PrismaMariaDb(url) });
  const marker = await prisma.$queryRaw<{ marker: string }[]>`
    SELECT marker FROM imada_isolated_fixture WHERE marker = 'calendar-isolated-qa-v1' AND DATABASE() = 'imada_qa_disposable'
  `;
  expect(marker).toHaveLength(1);
  const hash = await bcrypt.hash(password, 12);
  const requested = ["native", "pending", "suspended", "historical", "admin", "denied", "recoverable", "scoped"] as const;
  const [native, , , historical, admin, denied, recoverable] = await Promise.all(requested.map((kind) => prisma.user.create({
    data: {
      email: email(kind), name: `Fixture ${kind} ${run}`,
      credentialAuthority: kind === "historical" || kind === "recoverable" ? "CONTROL_HORARIO" : "NATIVE",
      accessStatus: kind === "suspended" ? "SUSPENDED" : kind === "pending" ? "PENDING" : "ACTIVE",
      credential: kind === "historical" || kind === "recoverable" ? undefined : { create: { passwordHash: hash, mustChangePassword: false } },
    },
  })));
  historicalUserId = historical.id;
  await prisma.$executeRaw`INSERT INTO users (name,email,password) VALUES ('Browser Synthetic', ${email("historical")}, ${hash.replace(/^\$2b\$/, "$2y$")})`;
  const [owner] = await prisma.$queryRaw<{ id: bigint }[]>`SELECT id FROM users WHERE email = ${email("historical")}`;
  await prisma.legacyIdentity.create({
    data: { userId: historical.id, legacyUserId: String(owner.id), source: "control_horario", legacyEmail: email("historical") },
  });
  await prisma.$executeRaw`INSERT INTO users (name,email,password) VALUES ('Browser Recoverable', ${email("recoverable")}, ${hash.replace(/^\$2b\$/, "$2y$")})`;
  const [recoveryOwner] = await prisma.$queryRaw<{ id: bigint }[]>`SELECT id FROM users WHERE email = ${email("recoverable")}`;
  await prisma.legacyIdentity.create({
    data: { userId: recoverable.id, legacyUserId: String(recoveryOwner.id), source: "control_horario", legacyEmail: email("recoverable") },
  });
  const [role, adminRole, country, type, status, priority] = await Promise.all([
    prisma.role.findUniqueOrThrow({ where: { key: "TECNICO" } }),
    prisma.role.findUniqueOrThrow({ where: { key: "ADMIN" } }),
    prisma.country.findUniqueOrThrow({ where: { code: "PA" } }),
    prisma.activityType.findFirstOrThrow(), prisma.activityStatus.findUniqueOrThrow({ where: { code: "PLANNED" } }),
    prisma.priority.findFirstOrThrow(),
  ]);
  await prisma.userRoleAssignment.createMany({ data: [native.id, historical.id, denied.id, recoverable.id].map((userId) => ({
    userId, roleId: role.id, scopeType: "GLOBAL", scopeKey: "GLOBAL", createdById: native.id,
  })) });
  await prisma.userRoleAssignment.create({ data: {
    userId: admin.id, roleId: adminRole.id, scopeType: "GLOBAL", scopeKey: "GLOBAL", createdById: admin.id,
  } });
  const readActivity = await prisma.permission.findUniqueOrThrow({ where: { key: "activity:read" } });
  await prisma.userPermissionOverride.create({ data: {
    userId: denied.id, permissionId: readActivity.id, effect: "DENY", scopeKey: "GLOBAL", createdById: admin.id,
  } });
  const clientId = 9007199254770000n + owner.id;
  await prisma.$executeRaw`INSERT INTO contacts (id,name) VALUES (${clientId}, 'Browser QA')`;
  const customer = await prisma.customer.create({ data: { name: "Browser QA", legacySource: "control_horario", legacyId: String(clientId) } });
  const activity = await prisma.activity.create({ data: {
    title: `Synthetic browser activity ${run}`, startsAt: new Date(), endsAt: new Date(Date.now() + 3_600_000),
    countryId: country.id, typeId: type.id, statusId: status.id, priorityId: priority.id,
    assignedToId: historical.id, createdById: historical.id, customerId: customer.id,
  } });
  activityId = activity.id;
  const otherCountry = await prisma.country.findFirstOrThrow({ where: { id: { not: country.id } } });
  const outOfScopeActivity = await prisma.activity.create({ data: {
    title: `Out of scope activity ${run}`, startsAt: new Date(), endsAt: new Date(Date.now() + 3_600_000),
    countryId: otherCountry.id, typeId: type.id, statusId: status.id, priorityId: priority.id,
    assignedToId: historical.id, createdById: historical.id,
  } });
  outOfScopeActivityId = outOfScopeActivity.id;
  const calendarWorkLog = await prisma.workLog.create({ data: {
    userId: native.id, countryId: country.id, workDate: new Date("2026-11-26T00:00:00.000Z"),
    startedAt: new Date("2026-11-26T12:00:00.000Z"), endedAt: new Date("2026-11-26T13:00:00.000Z"),
    completedAt: new Date("2026-11-26T13:00:00.000Z"), durationMinutes: 60,
    status: "COMPLETED", machineReference: `NATIVE-${run}`, description: "Synthetic Calendar PDF",
  } });
  calendarWorkLogId = calendarWorkLog.id;
  if (isolatedMail) {
    fakeResend = createServer(async (request, response) => {
      if (request.method !== "POST" || request.url !== "/emails") {
        response.writeHead(404).end();
        return;
      }
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(Buffer.from(chunk));
      const message = JSON.parse(Buffer.concat(chunks).toString("utf8")) as SyntheticMessage;
      if (!message.to?.length || message.to.some((recipient) => !recipient.endsWith("@example.invalid"))) {
        response.writeHead(400).end();
        return;
      }
      mailbox.push(message);
      response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ id: `synthetic-${mailbox.length}` }));
    });
    await new Promise<void>((resolve) => fakeResend!.listen(39318, "127.0.0.1", resolve));
  }
});

test.afterAll(async () => {
  if (fakeResend) await new Promise<void>((resolve, reject) => fakeResend!.close((error) => error ? reject(error) : resolve()));
  await prisma?.$disconnect();
});

async function login(page: Page, role: string) {
  await page.goto("/login");
  await submitCredentials(page, role);
}

async function submitCredentials(page: Page, role: string, secret = password) {
  const submit = page.getByRole("button", { name: "Iniciar sesión", exact: true });
  await expect(submit).toBeEnabled();
  await page.getByLabel("Correo electrónico").fill(email(role));
  await page.getByLabel("Contraseña", { exact: true }).fill(secret);
  await submit.click();
}

test("native sign-in reaches Calendar and sign-out removes access", async ({ page }) => {
  await login(page, "native");
  await expect(page).toHaveURL(/\/calendar/);
  const pdf = await page.request.get(`/api/work-logs/${calendarWorkLogId}/pdf?source=CALENDAR`);
  expect(pdf.ok()).toBe(true);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect((await PDFDocument.load(await pdf.body())).getPageCount()).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Cerrar sesión" }).first().click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/work-logs");
  await expect(page).toHaveURL(/\/login/);
});

test("native technician completes an independent Calendar journey", async ({ page, browserName }) => {
  await login(page, "native");
  await expect(page).toHaveURL(/\/calendar/);
  await page.getByRole("button", { name: "Registrar o continuar jornada", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Registro de tarea" });
  await dialog.locator("#work-log-territory").click();
  await page.getByRole("option", { name: "Panamá", exact: true }).click();
  const parallel = await page.context().newPage();
  await parallel.goto("/work-logs");
  await parallel.locator("#work-log-territory").click();
  await parallel.getByRole("option", { name: "Panamá", exact: true }).click();
  await Promise.all([
    dialog.getByRole("button", { name: "Iniciar jornada", exact: true }).click(),
    parallel.getByRole("button", { name: "Iniciar jornada", exact: true }).click(),
  ]);

  const user = await prisma.user.findUniqueOrThrow({ where: { email: email("native") } });
  await expect.poll(() => prisma.workLog.count({ where: { userId: user.id, status: "IN_PROGRESS" } })).toBe(1);
  const record = await prisma.workLog.findFirstOrThrow({ where: { userId: user.id, activeKey: user.id } });
  await parallel.close();
  await page.getByRole("dialog", { name: "Registro de tarea" }).waitFor();
  if (!await dialog.getByText("Jornada activa", { exact: true }).isVisible()) {
    await page.reload();
    await page.getByRole("button", { name: "Registrar o continuar jornada", exact: true }).click();
  }
  await expect(dialog.getByText("Jornada activa", { exact: true })).toBeVisible();
  const captures = process.env.IMADA_UI_CAPTURES;
  if (captures) {
    await mkdir(captures, { recursive: true });
    await page.screenshot({ path: path.join(captures, `jornada-activa-${browserName}.png`) });
  }
  expect(record.activityId).toBeNull();
  await dialog.locator("#work-log-customer").click();
  await page.getByRole("option", { name: "Browser QA", exact: true }).first().click();
  await dialog.locator("#work-log-reference").fill(`DIRECT-${run}`);
  await dialog.locator("#work-log-manual-location").fill("Taller sintético");
  await dialog.locator("#work-log-description").fill("Ajuste de sistema hidráulico");
  const withStorage = process.env.IMADA_ISOLATED_STORAGE_QA === "1";
  if (withStorage) {
    const raw = Buffer.alloc(3000 * 2200 * 3);
    for (let index = 0; index < raw.length; index++) raw[index] = (index * 73 + Math.floor(index / 101)) % 256;
    const photos = await Promise.all([1, 6].map(async (orientation) => {
      const buffer = await sharp(raw, { raw: { width: 3000, height: 2200, channels: 3 } })
        .withMetadata({ orientation }).jpeg({ quality: 98 }).toBuffer();
      expect(buffer.length).toBeGreaterThan(6 * 1024 * 1024);
      return { name: `foto-${orientation}.jpg`, mimeType: "image/jpeg", buffer };
    }));
    await dialog.locator('input[type=file][multiple]').setInputFiles(photos);
    for (const photo of photos) await expect(dialog.getByText(photo.name, { exact: true })).toBeVisible();
  }
  await dialog.getByRole("button", { name: "Guardar borrador" }).click();
  await expect(page.getByText("Borrador guardado", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Marcar finalización" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Marcar finalización" }).click();
  await expect(dialog.getByText("Jornada pendiente de completar", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Completar registro" }).click();
  await expect.poll(async () => (await prisma.workLog.findUniqueOrThrow({ where: { id: record.id } })).status).toBe("COMPLETED");
  expect(new URL(page.url()).pathname).toBe("/calendar");
  await page.goto("/work-logs");
  await page.getByRole("tab", { name: "Historial" }).click();
  await expect(page.getByText(`DIRECT-${run}`, { exact: true }).first()).toBeVisible();
  const pdf = await page.request.get(`/api/work-logs/${record.id}/pdf?source=CALENDAR`);
  expect(pdf.ok()).toBe(true);
  const pdfBytes = await pdf.body();
  const downloaded = await PDFDocument.load(pdfBytes);
  expect(downloaded.getPageCount()).toBeGreaterThan(0);
  if (withStorage) {
    const countImages = (document: PDFDocument) => document.getPages()
      .flatMap((sheet) => sheet.node.Resources()?.lookupMaybe(PDFName.of("XObject"), PDFDict)?.keys() ?? [])
      .length;
    expect(countImages(downloaded)).toBeGreaterThanOrEqual(3);
    if (process.env.IMADA_ISOLATED_EMAIL_QA === "1") {
      const delivered = () => mailbox.find((message) => message.to.includes(email("native")) &&
        message.attachments?.some((item) => item.filename === "registro-de-tarea.pdf"));
      await expect.poll(delivered).toBeTruthy();
      const attachment = delivered()?.attachments?.find((item) => item.filename === "registro-de-tarea.pdf");
      const emailed = await PDFDocument.load(Buffer.from(attachment!.content, "base64"));
      expect(emailed.getSubject()).toBe(downloaded.getSubject());
      expect(countImages(emailed)).toBe(countImages(downloaded));
      const visibleText = documentText(downloaded);
      expect(visibleText).toEqual(expect.arrayContaining(["Browser QA", "Panamá", `DIRECT-${run}`]));
      expect(documentText(emailed)).toEqual(visibleText);
      if (captures) {
        await writeFile(path.join(captures, `descarga-${browserName}.pdf`), pdfBytes);
        await writeFile(path.join(captures, `correo-${browserName}.pdf`), Buffer.from(attachment!.content, "base64"));
      }
    }
  }
  if (captures) {
    await page.screenshot({ path: path.join(captures, `historial-${browserName}.png`) });
    await page.goto(`/work-logs?record=calendar:${record.id}`);
    await expect(page.getByRole("link", { name: "Descargar PDF" })).toBeVisible();
    await page.screenshot({ path: path.join(captures, `detalle-registro-${browserName}.png`) });
  }
});

test("global administrator creates an activity in the UI and sees its detail", async ({ page }) => {
  await login(page, "admin");
  await expect(page).toHaveURL(/\/calendar/);
  await page.getByRole("button", { name: "Nueva actividad" }).first().click();
  const title = `[E2E CALENDAR IMADA] Admin UI ${run}`;
  await page.locator("#activity-title").fill(title);
  await page.getByRole("button", { name: "Guardar actividad" }).click();
  await expect.poll(async () => prisma.activity.findFirst({ where: { title }, select: { id: true, createdById: true } })).not.toBeNull();
  const created = await prisma.activity.findFirstOrThrow({ where: { title }, select: { id: true, createdById: true } });
  const admin = await prisma.user.findUniqueOrThrow({ where: { email: email("admin") }, select: { id: true } });
  expect(created.createdById).toBe(admin.id);
  await page.goto(`/calendar?view=agenda&activityId=${created.id}`);
  await expect(page.getByText(title).first()).toBeVisible();
  await page.getByRole("link", { name: "Iniciar registro", exact: true }).click();
  const registration = page.getByRole("dialog", { name: "Registro de tarea", exact: true });
  await expect(registration.getByRole("combobox", { name: "Actividad para registrar" })).toContainText(title);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Editar actividad" })).toBeVisible();
  await page.getByRole("button", { name: "Editar actividad" }).click();
  const updatedTitle = `${title} editada`;
  await page.locator("#activity-title").fill(updatedTitle);
  await page.locator("#activity-technician").click();
  await page.getByRole("option", { name: `Fixture historical ${run}` }).click();
  await page.getByRole("button", { name: "Guardar actividad" }).click();
  await expect.poll(async () => prisma.activity.findUnique({ where: { id: created.id }, select: { title: true, assignedToId: true } }))
    .toEqual({ title: updatedTitle, assignedToId: historicalUserId });
  await page.goto(`/calendar?view=agenda&activityId=${created.id}`);
  await expect(page.getByText(updatedTitle).first()).toBeVisible();
  await page.getByRole("button", { name: "Más acciones" }).click();
  await page.getByRole("menuitem", { name: "Cancelar actividad" }).click();
  await page.getByRole("button", { name: "Confirmar cancelación" }).click();
  await expect.poll(async () => prisma.activity.findUnique({ where: { id: created.id }, select: { status: { select: { code: true } } } }))
    .toEqual({ status: { code: "CANCELLED" } });
});

test("global administrator creates a recurring activity from the UI", async ({ page }) => {
  await login(page, "admin");
  await page.getByRole("button", { name: "Nueva actividad" }).first().click();
  const title = `[E2E CALENDAR IMADA] Recurrence ${run}`;
  await page.locator("#activity-title").fill(title);
  await page.getByText("Opciones", { exact: true }).click();
  await page.getByRole("checkbox", { name: "Repetir actividad" }).click();
  await page.getByRole("button", { name: "Guardar actividad" }).click();
  await expect.poll(async () => prisma.activity.count({ where: { title } })).toBeGreaterThan(1);
});

test("administrator assigns and revokes a scoped role and the next protected request loses access", async ({ page, browser }) => {
  test.setTimeout(90_000);
  await login(page, "admin");
  await expect(page).toHaveURL(/\/calendar/);
  await page.goto("/team");
  const active = page.getByRole("button", { name: "Activos", exact: true });
  await active.click();
  await expect(active).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("textbox", { name: "Buscar personas" }).fill(email("scoped"));
  const scopedMember = page.getByRole("button", { name: new RegExp(`Fixture scoped ${run}`) });
  await expect(scopedMember).toBeVisible();
  await scopedMember.click();
  await page.getByRole("tab", { name: "Configuración" }).click();
  await page.getByRole("combobox", { name: "Rol a asignar" }).click();
  await page.getByRole("option", { name: "Técnico", exact: true }).click();
  await page.getByRole("combobox", { name: "Alcance del rol" }).click();
  await page.getByRole("option", { name: "País", exact: true }).click();
  await page.getByRole("combobox", { name: "País del alcance" }).click();
  await page.getByRole("option", { name: "Panamá", exact: true }).click();
  await page.getByRole("button", { name: "Asignar rol" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Asignar rol" }).click();
  await expect(page.getByText("Cambio aplicado y auditado")).toBeVisible();
  const scoped = await prisma.user.findUniqueOrThrow({ where: { email: email("scoped") } });
  await expect.poll(async () => prisma.userRoleAssignment.count({ where: { userId: scoped.id, scopeType: "COUNTRY" } })).toBe(1);
  const authorizedCountry = await prisma.country.findUniqueOrThrow({ where: { code: "PA" } });
  expect(await prisma.userRoleAssignment.findFirst({ where: { userId: scoped.id } }))
    .toMatchObject({ countryId: authorizedCountry.id });

  const scopedContext = await browser.newContext();
  try {
    const scopedPage = await scopedContext.newPage();
    await login(scopedPage, "scoped");
    await expect(scopedPage).toHaveURL(/\/calendar/);
    await scopedPage.goto("/team");
    await expect(scopedPage.getByRole("button", { name: "Nuevo usuario" })).toHaveCount(0);
    await expect(scopedPage.getByText(`Fixture admin ${run}`)).toHaveCount(0);
    const outOfScope = await scopedPage.goto(`/activities/${outOfScopeActivityId}`);
    expect(outOfScope?.status()).toBe(403);
    await expect(scopedPage.getByRole("heading", { name: "Acceso denegado" })).toBeVisible();

    await page.getByRole("tab", { name: "Resumen" }).click();
    await page.getByRole("button", { name: "Revocar Técnico" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Revocar rol" }).click();
    await expect.poll(async () => prisma.userRoleAssignment.count({ where: { userId: scoped.id } })).toBe(0);
    await scopedPage.goto("/calendar");
    await expect(scopedPage).toHaveURL(/\/access-pending/);

    await page.getByRole("tab", { name: "Configuración" }).click();
    await page.getByRole("combobox", { name: "Alcance del rol" }).click();
    await page.getByRole("option", { name: "Equipo", exact: true }).click();
    await page.getByRole("button", { name: "Asignar rol" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Asignar rol" }).click();
    await expect.poll(async () => prisma.userRoleAssignment.count({ where: { userId: scoped.id, scopeType: "TEAM" } })).toBe(1);

    await page.getByRole("tab", { name: "Resumen" }).click();
    await page.getByRole("button", { name: "Revocar Técnico" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Revocar rol" }).click();
    await expect.poll(async () => prisma.userRoleAssignment.count({ where: { userId: scoped.id } })).toBe(0);

    await page.getByRole("tab", { name: "Configuración" }).click();
    await page.getByRole("combobox", { name: "Alcance del rol" }).click();
    await page.getByRole("option", { name: "Global", exact: true }).click();
    await page.getByRole("button", { name: "Asignar rol" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Asignar rol" }).click();
    await expect.poll(async () => prisma.userRoleAssignment.count({ where: { userId: scoped.id, scopeType: "GLOBAL" } })).toBe(1);
  } finally {
    await scopedContext.close();
  }
});

test("authenticated activity alias keeps authorization and opens Calendar detail", async ({ page }) => {
  await login(page, "admin");
  await expect(page).toHaveURL(/\/calendar/);
  const response = await page.request.get(`/activities/${activityId}`, { maxRedirects: 0 });
  expect(response.status()).toBe(307);
  expect(response.headers().location).toBe(`/calendar?view=agenda&activityId=${activityId}`);
  await page.goto(`/activities/${activityId}`);
  expect(new URL(page.url()).host).toBe("127.0.0.1:39261");
  await expect(page).toHaveURL(new RegExp(`/calendar\\?view=agenda&activityId=${activityId}`));
  await expect(page.getByText(`Synthetic browser activity ${run}`).first()).toBeVisible();
  const missing = await page.request.get("/activities/missing-synthetic-activity", { maxRedirects: 0 });
  expect(missing.status()).toBe(404);
});

test("activity alias keeps the deep link across login and denies a revoked reader", async ({ page, browser }) => {
  await page.goto(`/activities/${activityId}`);
  await expect(page).toHaveURL(/\/login/);
  await expect(page.locator('input[name="callbackUrl"]')).toHaveValue(`/activities/${activityId}`);
  await submitCredentials(page, "admin");
  await expect(page).toHaveURL(new RegExp(`/calendar\\?view=agenda&activityId=${activityId}`));

  const deniedContext = await browser.newContext();
  try {
    const deniedPage = await deniedContext.newPage();
    await login(deniedPage, "denied");
    await expect.poll(async () => (await deniedContext.cookies()).some((cookie) => cookie.name.endsWith("next-auth.session-token"))).toBe(true);
    const deniedResponse = await deniedPage.request.get(`/activities/${activityId}`, { maxRedirects: 0 });
    expect(deniedResponse.status()).toBe(403);
    expect(await deniedResponse.text()).toContain("Acceso denegado");
  } finally {
    await deniedContext.close();
  }
});

test("a pending account is redirected and a suspended account is rejected", async ({ page }) => {
  await login(page, "pending");
  await expect(page).toHaveURL(/\/access-pending/);
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page).toHaveURL(/\/login/);
  await login(page, "suspended");
  await expect(page.getByText("No pudimos iniciar sesión", { exact: true })).toBeVisible();
});

test("synthetic email recovery rotates the historical password and revokes the old session", async ({ page, browser }) => {
  test.skip(process.env.IMADA_ISOLATED_EMAIL_QA !== "1", "Requires the loopback fake Resend provider.");
  test.setTimeout(90_000);
  const oldContext = await browser.newContext();
  const newPassword = "Browser-recovered-12345";
  try {
    const oldPage = await oldContext.newPage();
    await test.step("old historical session", async () => {
      await login(oldPage, "recoverable");
      await expect(oldPage).toHaveURL(/\/calendar/);
    });

    const messages = () => mailbox.filter((message) => message.subject.includes("Recupera tu acceso"));
    await test.step("request and receive synthetic email", async () => {
      await page.goto("/recover-password");
      await page.getByLabel("Correo electrónico").fill(email("recoverable"));
      await page.getByRole("button", { name: "Solicitar enlace" }).click();
      await expect(page.getByRole("status")).toContainText("recibirás un enlace");
      await expect.poll(() => messages().length).toBe(1);
    });
    expect(messages()[0].to).toEqual([email("recoverable")]);
    await page.goto("/recover-password");
    await page.getByLabel("Correo electrónico").fill(email("unknown"));
    await page.getByRole("button", { name: "Solicitar enlace" }).click();
    await expect(page.getByRole("status")).toContainText("recibirás un enlace");
    expect(messages()).toHaveLength(1);
    const link = messages()[0].text.match(/http:\/\/127\.0\.0\.1:39261\/recover-password#[A-Za-z0-9_-]{43}/)?.[0];
    expect(link).toBeTruthy();
    await page.goto(link!);
    await page.getByLabel("Nueva contraseña").fill(newPassword);
    await page.getByLabel("Confirma la contraseña").fill(newPassword);
    await page.getByRole("button", { name: "Cambiar contraseña" }).click();
    await expect(page.getByRole("status")).toContainText("Contraseña actualizada");

    await oldPage.goto("/work-logs");
    await expect(oldPage).toHaveURL(/\/login/);
    const reusedPage = await oldContext.newPage();
    await reusedPage.goto(link!);
    await reusedPage.getByLabel("Nueva contraseña").fill("Browser-reuse-denied-12345");
    await reusedPage.getByLabel("Confirma la contraseña").fill("Browser-reuse-denied-12345");
    await reusedPage.getByRole("button", { name: "Cambiar contraseña" }).click();
    await expect(reusedPage.locator("p[role=alert]")).toContainText("No se pudo cambiar");

    await page.goto("/login");
    await submitCredentials(page, "recoverable");
    await expect(page.getByText("No pudimos iniciar sesión", { exact: true })).toBeVisible();
    await page.goto("/login");
    await submitCredentials(page, "recoverable", newPassword);
    await expect(page).toHaveURL(/\/calendar/);

    await page.goto("/recover-password");
    await page.getByLabel("Correo electrónico").fill(email("recoverable"));
    await page.getByRole("button", { name: "Solicitar enlace" }).click();
    await expect.poll(() => messages().length).toBe(2);
    const expiredLink = messages()[1].text.match(/http:\/\/127\.0\.0\.1:39261\/recover-password#[A-Za-z0-9_-]{43}/)?.[0];
    expect(expiredLink).toBeTruthy();
    const account = await prisma.user.findUniqueOrThrow({ where: { email: email("recoverable") } });
    await prisma.passwordRecovery.update({ where: { userId: account.id }, data: { expiresAt: new Date(Date.now() - 60_000) } });
    const expiredPage = await oldContext.newPage();
    await expiredPage.goto(expiredLink!);
    await expiredPage.getByLabel("Nueva contraseña").fill("Browser-expired-denied-12345");
    await expiredPage.getByLabel("Confirma la contraseña").fill("Browser-expired-denied-12345");
    await expiredPage.getByRole("button", { name: "Cambiar contraseña" }).click();
    await expect(expiredPage.locator("p[role=alert]")).toContainText("No se pudo cambiar");
  } finally {
    await oldContext.close();
  }
});

test("historical technician completes the same shared row from the activity and another account cannot see it", async ({ page, browser }) => {
  await login(page, "historical");
  await expect(page).toHaveURL(/\/calendar/);
  await page.goto(`/work-logs?activity=${activityId}`);
  await page.getByRole("button", { name: "Iniciar jornada" }).click();
  await expect(page.getByText("Jornada activa", { exact: true })).toBeVisible();
  const shared = await prisma.controlHorarioWorkLogLink.findUniqueOrThrow({ where: { activityId } });
  let downloadUrl: string | undefined;
  if (process.env.IMADA_ISOLATED_STORAGE_QA === "1") {
    const [owned] = await prisma.$queryRaw<{ user_id: bigint }[]>`SELECT user_id FROM work_logs WHERE id = ${shared.workLogId}`;
    for (let index = 0; index < 5; index += 1) {
      const upload = randomUUID();
      const key = `work-logs/${shared.workLogId}/${upload}/calendar-confirmation-v1/missing.pdf`;
      await prisma.$executeRaw`INSERT INTO work_log_attachments
        (work_log_id,user_id,upload_uuid,object_key,original_name,mime_type,size_bytes,created_at,updated_at)
        VALUES (${shared.workLogId},${owned.user_id},${upload},${key},'missing.pdf','application/pdf',10,'2026-01-01 00:00','2026-01-01 00:00')`;
    }
    const evidence = await PDFDocument.create();
    evidence.addPage().drawText("Synthetic evidence");
    const bytes = Buffer.from(await evidence.save());
    const target = { source: "CONTROL_HORARIO", workLogId: shared.workLogId.toString() };
    const endpoint = "/api/work-logs/attachments/presign";
    const reserve = await page.request.post(endpoint, { data: { ...target, name: "evidencia-sintetica.pdf", type: "application/pdf", size: bytes.length } });
    expect(reserve.status(), await reserve.text()).toBe(200);
    const reservation = await reserve.json() as { attachmentId: string; uploadUrl: string; requiresConfirmation: boolean };
    expect(new URL(reservation.uploadUrl).origin).toBe("http://127.0.0.1:39317");
    expect(reservation.requiresConfirmation).toBe(true);
    downloadUrl = `/api/work-logs/${target.workLogId}/attachments/${reservation.attachmentId}?source=CONTROL_HORARIO`;
    expect((await page.request.get(downloadUrl)).status()).toBe(404);
    const confirmation = { ...target, action: "confirm", attachmentId: reservation.attachmentId };
    expect((await page.request.post(endpoint, { data: confirmation })).status()).toBe(409);
    const put = await page.request.put(reservation.uploadUrl, { data: bytes, headers: { "Content-Type": "application/pdf" } });
    expect(put.ok(), await put.text()).toBe(true);
    const confirm = await page.request.post(endpoint, { data: confirmation });
    expect(confirm.ok(), await confirm.text()).toBe(true);
    const download = await page.request.get(downloadUrl);
    expect(download.ok()).toBe(true);
    expect(await download.body()).toEqual(bytes);
    const [count] = await prisma.$queryRaw<{ total: bigint }[]>`SELECT COUNT(*) AS total FROM work_log_attachments WHERE work_log_id = ${shared.workLogId}`;
    expect(Number(count.total)).toBe(1);
    await page.reload();
  }
  await page.locator("#work-log-reference").fill(`QA-${run}`);
  await page.locator("#work-log-manual-location").fill("Taller sintético");
  await page.locator("#work-log-description").fill("Descripción sintética del navegador");
  await expect(page.getByText("Cambios sin guardar", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Guardar borrador" }).click();
  await expect(page.getByText("Borrador guardado", { exact: true })).toBeVisible();
  const draft = await prisma.$queryRaw<{ machine_reference: string | null }[]>`SELECT machine_reference FROM work_logs WHERE id = ${shared.workLogId}`;
  expect(draft[0].machine_reference).toBe(`QA-${run}`);
  await page.getByRole("button", { name: "Marcar finalización" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Marcar finalización" }).click();
  await expect(page.getByText("Jornada pendiente de completar", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Completar registro" }).click();
  await expect(page.getByText("Registro completado", { exact: true }).first()).toBeVisible();
  await page.getByRole("tab", { name: "Historial" }).click();
  await expect(page.getByText(`QA-${run}`, { exact: true }).first()).toBeVisible();

  const link = await prisma.controlHorarioWorkLogLink.findUniqueOrThrow({ where: { activityId } });
  const pdfUrl = `/api/work-logs/${link.workLogId}/pdf?source=CONTROL_HORARIO`;
  const pdfResponse = await page.request.get(pdfUrl);
  expect(pdfResponse.ok()).toBe(true);
  expect(pdfResponse.headers()["content-type"]).toBe("application/pdf");
  expect((await PDFDocument.load(await pdfResponse.body())).getPageCount()).toBeGreaterThan(0);

  const context = await browser.newContext();
  try {
    const other = await context.newPage();
    await login(other, "native");
    await expect(other).toHaveURL(/\/calendar/);
    await other.goto("/work-logs");
    await other.getByRole("tab", { name: "Historial" }).click();
    await expect(other.getByText(`QA-${run}`, { exact: true })).toHaveCount(0);
    expect((await other.request.get(pdfUrl)).status()).toBe(404);
    if (downloadUrl) expect((await other.request.get(downloadUrl)).status()).toBe(403);
  } finally {
    await context.close();
  }
});

test("administrator maintains the synthetic catalog and revokes an effective role permission", async ({ page, browser }) => {
  test.setTimeout(75_000);
  page.setDefaultTimeout(12_000);
  await login(page, "admin");
  await expect(page).toHaveURL(/\/calendar/);
  await page.goto("/settings");
  const code = "Q" + [...run.slice(0, 2)].map((char) => String.fromCharCode(65 + Number.parseInt(char, 16))).join("");
  const countryName = `Territorio QA ${run}`;
  const teamName = `Equipo QA ${run}`;
  await page.getByRole("button", { name: "Agregar país", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Código", { exact: true }).fill(code);
  await dialog.getByLabel("Nombre", { exact: true }).fill(countryName);
  await dialog.getByRole("button", { name: "Guardar", exact: true }).click();
  const territory = page.getByRole("region", { name: countryName });
  const toggle = territory.getByRole("button", { name: new RegExp(countryName) }).first();
  await expect(toggle).toBeVisible();
  if (await toggle.getAttribute("aria-expanded") === "false") await toggle.click();
  await territory.getByRole("button", { name: `Agregar equipo en ${countryName}` }).click();
  await dialog.getByLabel("Equipo", { exact: true }).fill(teamName);
  await dialog.getByRole("button", { name: "Guardar", exact: true }).click();
  await territory.getByRole("button", { name: `Editar equipo ${teamName}` }).click();
  const renamedTeam = `${teamName} editado`;
  await dialog.getByLabel("Equipo", { exact: true }).fill(renamedTeam);
  await dialog.getByRole("button", { name: "Guardar cambios" }).click();
  const remove = territory.getByRole("button", { name: `Eliminar equipo ${renamedTeam}` });
  const confirmation = page.getByRole("alertdialog");
  await remove.click();
  await confirmation.getByRole("button", { name: "Volver" }).click();
  await expect(remove).toBeVisible();
  await remove.click();
  await confirmation.getByRole("button", { name: "Eliminar equipo" }).click();
  await expect(remove).toHaveCount(0);
  const country = await prisma.country.findUniqueOrThrow({ where: { code } });
  expect(await prisma.team.count({ where: { countryId: country.id } })).toBe(0);
  await territory.getByRole("button", { name: `Acciones de ${countryName}` }).click();
  await page.getByRole("menuitem", { name: `Eliminar país ${countryName}` }).click();
  await confirmation.getByRole("button", { name: "Eliminar país", exact: true }).click();
  await expect(territory).toHaveCount(0);

  await page.getByRole("tab", { name: "Clientes", exact: true }).click();
  await page.getByRole("button", { name: "Nuevo cliente", exact: true }).click();
  const customer = `Cliente QA ${run}`;
  await dialog.getByLabel("Nombre", { exact: true }).fill(customer);
  await dialog.getByRole("button", { name: "Guardar cliente" }).click();
  const edit = page.getByText(customer, { exact: true }).locator("../..");
  await edit.getByRole("button", { name: "Editar", exact: true }).click();
  const renamedCustomer = `${customer} editado`;
  await dialog.getByLabel("Nombre", { exact: true }).fill(renamedCustomer);
  await dialog.getByRole("button", { name: "Guardar cliente" }).click();

  const input = page.getByRole("textbox", { name: `Nueva ubicación para ${renamedCustomer}` });
  const locations = page.locator("details").filter({ has: page.locator(`input[aria-label="Nueva ubicación para ${renamedCustomer}"]`) });
  await locations.locator("summary").click();
  const location = `Ubicación QA ${run}`;
  await input.fill(location);
  await locations.getByRole("button", { name: "Añadir ubicación" }).click();
  await locations.getByRole("textbox", { name: `Nombre de ubicación ${location}` }).fill(`${location} editada`);
  await locations.getByRole("button", { name: `Guardar ubicación ${location}` }).click();
  await locations.getByRole("button", { name: `Desactivar ubicación ${location} editada` }).click();
  await expect(locations.getByRole("button", { name: `Activar ubicación ${location} editada` })).toBeVisible();
  const customerRow = page.getByText(renamedCustomer, { exact: true }).locator("../..");
  await customerRow.getByRole("button", { name: "Desactivar", exact: true }).click();
  await expect(customerRow.getByRole("button", { name: "Activar", exact: true })).toBeVisible();

  await page.getByRole("tab", { name: "Roles y permisos", exact: true }).click();
  await page.getByRole("button", { name: "Nuevo rol", exact: true }).click();
  const roleKey = `QA_${run.replaceAll("-", "_").toUpperCase()}`;
  const roleName = `Rol QA ${run}`;
  const priorities = new Set((await prisma.role.findMany({ select: { priority: true } })).map((role) => role.priority));
  const priority = Array.from({ length: 99 }, (_, index) => index + 1).find((value) => !priorities.has(value));
  expect(priority).toBeDefined();
  await dialog.getByLabel("Clave").fill(roleKey);
  await dialog.getByLabel("Nombre").fill(roleName);
  await dialog.getByLabel("Prioridad").fill(String(priority));
  await dialog.getByRole("button", { name: "Crear rol", exact: true }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("combobox", { name: "Rol de la matriz" }).click();
  await page.getByRole("option", { name: roleName, exact: true }).click();
  const permission = await prisma.permission.findUniqueOrThrow({ where: { key: "activity:read" } });
  const permissionControl = page.getByRole("checkbox", { name: `${permission.label} para ${roleName}` });
  await permissionControl.click();
  await confirmation.getByRole("button", { name: "Conceder permiso" }).click();
  await expect(permissionControl).toBeChecked();
  const [role, administrator] = await Promise.all([
    prisma.role.findUniqueOrThrow({ where: { key: roleKey } }),
    prisma.user.findUniqueOrThrow({ where: { email: email("admin") } }),
  ]);
  await prisma.user.create({ data: {
    name: `Lector QA ${run}`,
    email: email("catalog-reader"),
    credentialAuthority: "NATIVE",
    accessStatus: "ACTIVE",
    credential: { create: { passwordHash: await bcrypt.hash(password, 12), mustChangePassword: false } },
    roleAssignments: { create: { roleId: role.id, scopeType: "GLOBAL", scopeKey: "GLOBAL", createdById: administrator.id } },
  } });
  const readerContext = await browser.newContext();
  try {
    const reader = await readerContext.newPage();
    await login(reader, "catalog-reader");
    await expect(reader).toHaveURL(/\/calendar/);
    await reader.goto(`/activities/${activityId}`);
    await expect(reader).toHaveURL(new RegExp(`activityId=${activityId}`));
    await permissionControl.click();
    await confirmation.getByRole("button", { name: "Retirar permiso" }).click();
    await expect(permissionControl).not.toBeChecked();
    const revoked = await reader.goto(`/activities/${activityId}`);
    expect(revoked?.status()).toBe(403);
    await expect(reader.getByRole("heading", { name: "Acceso denegado" })).toBeVisible();
  } finally {
    await readerContext.close();
  }
});
