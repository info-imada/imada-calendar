import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { encode } from "next-auth/jwt";
import ExcelJS from "exceljs";
import { decodePDFRawStream, PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import sharp from "sharp";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { transferHistoricalAccount } from "../../src/lib/credential-authority/transfer";

const url = "mysql://fixture:fixture@127.0.0.1:33317/imada_qa_disposable";
const password = "Browser-synthetic-12345";
const run = randomUUID().slice(0, 10);
const email = (role: string) => `${role.toLowerCase()}-${run}@example.invalid`;
let activityId: string;
let outOfScopeActivityId: string;
let calendarWorkLogId: string;
let prisma: PrismaClient;
let fakeResend: Server | undefined;
type SyntheticMessage = { from: string; to: string[]; subject: string; text: string; html?: string; attachments?: { filename: string; content: string; content_id?: string; content_type?: string }[] };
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
  const requested = ["native", "pending", "suspended", "historical", "admin", "denied", "recoverable", "scoped", "nativeRecovery"] as const;
  const [native, , , historical, admin, denied, recoverable, , nativeRecovery] = await Promise.all(requested.map((kind) => prisma.user.create({
    data: {
      email: email(kind), name: `Fixture ${kind} ${run}`,
      credentialAuthority: kind === "historical" || kind === "recoverable" ? "CONTROL_HORARIO" : "NATIVE",
      accessStatus: kind === "suspended" ? "SUSPENDED" : kind === "pending" ? "PENDING" : "ACTIVE",
      credential: kind === "historical" || kind === "recoverable" ? undefined : { create: { passwordHash: hash, mustChangePassword: false } },
    },
  })));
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
  await prisma.userRoleAssignment.createMany({ data: [native.id, historical.id, denied.id, recoverable.id, nativeRecovery.id].map((userId) => ({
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
  const customer = await prisma.customer.create({ data: { name: "Browser QA", code: `BROWSER-${run}`, legacySource: "control_horario", legacyId: String(clientId) } });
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

test("a transferred technician recovers credentials in IMADA and starts an independent jornada", async ({ page }) => {
  test.skip(process.env.IMADA_ISOLATED_EMAIL_QA !== "1", "Requires isolated mailbox");
  const address = email("transferred");
  const hash = await bcrypt.hash(password, 12);
  await prisma.$executeRaw`INSERT INTO users (name,email,password,is_active) VALUES ('Transferred QA', ${address}, ${hash}, 0)`;
  const [legacy] = await prisma.$queryRaw<{ id: bigint }[]>`SELECT id FROM users WHERE email = ${address}`;
  const role = await prisma.role.findUniqueOrThrow({ where: { key: "TECNICO" } });
  const account = await prisma.user.create({ data: {
    name: "Técnico migrado", email: address, accessStatus: "ACTIVE", credentialAuthority: "CONTROL_HORARIO",
    legacyIdentity: { create: { source: "control_horario", legacyUserId: legacy.id.toString(), legacyEmail: address } },
  } });
  await prisma.userRoleAssignment.create({ data: {
    userId: account.id, roleId: role.id, scopeType: "GLOBAL", scopeKey: "GLOBAL", createdById: account.id,
  } });
  const historicalReference = `HIST-${run}`;
  await prisma.$executeRaw`
    INSERT INTO work_logs (user_id, work_date, timezone, started_at, ended_at, status, machine_reference, created_at, updated_at)
    VALUES (${legacy.id}, '2026-05-10', 'America/Panama', '2026-05-10 10:00:00', '2026-05-10 11:00:00', 'completed', ${historicalReference}, NOW(), NOW())`;
  const [historical] = await prisma.$queryRaw<{ id: bigint }[]>`SELECT id FROM work_logs WHERE user_id = ${legacy.id}`;
  let historicalAttachment: bigint | undefined;
  if (process.env.IMADA_ISOLATED_STORAGE_QA === "1") {
    const s3 = new S3Client({ endpoint: "http://127.0.0.1:39317", region: "auto", forcePathStyle: true,
      credentials: { accessKeyId: "fixture", secretAccessKey: "fixture" } });
    const evidence = await PDFDocument.create();
    evidence.addPage();
    const bytes = await evidence.save();
    const uuid = randomUUID();
    const objectKey = `transfers/${uuid}.pdf`;
    try {
      await s3.send(new PutObjectCommand({ Bucket: "fixture", Key: objectKey, Body: bytes, ContentType: "application/pdf" }));
    } finally { s3.destroy(); }
    await prisma.$executeRaw`
      INSERT INTO work_log_attachments (work_log_id, user_id, upload_uuid, object_key, original_name, mime_type, size_bytes, created_at, updated_at)
      VALUES (${historical.id}, ${legacy.id}, ${uuid}, ${objectKey}, 'Evidencia histórica.pdf', 'application/pdf', ${bytes.length}, NOW(), NOW())`;
    const [attachment] = await prisma.$queryRaw<{ id: bigint }[]>`SELECT id FROM work_log_attachments WHERE upload_uuid = ${uuid}`;
    historicalAttachment = attachment.id;
  }
  await prisma.$transaction(tx => transferHistoricalAccount(tx, {
    userId: account.id, expectedEmail: address, legacyUserId: legacy.id.toString(),
    operator: "QA Operator", reviewer: "QA Reviewer", retirementReference: "Synthetic session retirement",
  }));

  await page.goto("/recover-password");
  await page.getByLabel("Correo electrónico").fill(address);
  await page.getByRole("button", { name: "Enviar enlace" }).click();
  const delivered = () => mailbox.find(message => message.to.includes(address) && message.subject.includes("Recupera"));
  await expect.poll(delivered).toBeTruthy();
  const link = delivered()!.text.match(/http:\/\/127\.0\.0\.1:39261\/recover-password#[A-Za-z0-9_-]{43}/)?.[0];
  expect(link).toBeTruthy();
  await page.goto(link!);
  const newPassword = "Migrated-synthetic-12345";
  await page.getByLabel("Nueva contraseña").fill(newPassword);
  await page.getByLabel("Confirma la contraseña").fill(newPassword);
  await page.getByRole("button", { name: "Cambiar contraseña", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Contraseña actualizada");
  await page.goto("/login?callbackUrl=%2Fwork-logs");
  await submitCredentials(page, "transferred", newPassword);
  await expect(page).toHaveURL(/\/work-logs$/);
  await page.getByRole("tab", { name: "Historial" }).click();
  await expect(page.getByText(historicalReference, { exact: true }).filter({ visible: true })).toHaveCount(1);
  const document = await page.request.get(`/api/work-logs/${historical.id}/pdf?source=CONTROL_HORARIO`);
  expect(document.ok()).toBe(true);
  expect(documentText(await PDFDocument.load(await document.body())).join(" ")).toContain(historicalReference);
  if (historicalAttachment) {
    const attachment = await page.request.get(`/api/work-logs/${historical.id}/attachments/${historicalAttachment}?source=CONTROL_HORARIO`);
    expect(attachment.ok()).toBe(true);
    expect((await PDFDocument.load(await attachment.body())).getPageCount()).toBe(1);
  }
  await page.getByRole("tab", { name: "Registrar" }).click();
  await page.locator("#work-log-territory").click();
  await page.getByRole("option", { name: "Panamá", exact: true }).click();
  await page.getByRole("button", { name: "Iniciar jornada", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Jornada activa" })).toBeVisible();
  expect(await prisma.workLog.count({ where: { userId: account.id, activeKey: account.id } })).toBe(1);
  expect(await prisma.$queryRaw`SELECT id FROM work_logs WHERE user_id = ${legacy.id}`).toHaveLength(1);
});

test("native sign-in reaches Calendar and sign-out removes access", async ({ page }) => {
  await page.goto("/login");
  await page.evaluate(() => { (window as Window & { documentIdentity?: string }).documentIdentity = "synthetic-document"; });
  const documents: string[] = [];
  page.on("request", request => { if (request.isNavigationRequest() && request.frame() === page.mainFrame()) documents.push(request.url()); });
  await submitCredentials(page, "native");
  await expect(page).toHaveURL(/\/calendar/);
  expect(await page.evaluate(() => (window as Window & { documentIdentity?: string }).documentIdentity)).toBe("synthetic-document");
  expect(documents).toEqual([]);
  const pdf = await page.request.get(`/api/work-logs/${calendarWorkLogId}/pdf?source=CALENDAR`);
  expect(pdf.ok()).toBe(true);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect((await PDFDocument.load(await pdf.body())).getPageCount()).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Mi cuenta", exact: true }).click();
  await page.getByRole("dialog", { name: "Mi cuenta" }).getByRole("button", { name: "Cerrar sesión" }).click();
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
  // Wait for the UI result and use its client Link rather than interrupting the
  // pending Calendar refresh with a document navigation.
  const completedLink = dialog.getByRole("link", { name: "Ver registro completado" });
  await expect(completedLink).toBeVisible();
  const navigationStart = await page.evaluate(() => performance.timeOrigin);
  await completedLink.click();
  await expect(page).toHaveURL(/\/work-logs\?record=/);
  await expect(page.getByRole("button", { name: "Descargar PDF" })).toBeVisible();
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(navigationStart);
  const historyDetail = page.getByRole("dialog", { name: "Detalle de la tarea" });
  await historyDetail.getByRole("button", { name: "Cerrar" }).focus();
  await page.keyboard.press("Escape");
  await expect(historyDetail).toBeHidden();
  await expect(page.getByRole("tab", { name: "Historial" })).toHaveAttribute("aria-selected", "true");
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
    await expect(page.getByRole("button", { name: "Descargar PDF" })).toBeVisible();
    const initialUrl = page.url();
    await page.evaluate(() => { (window as Window & { downloadIdentity?: string }).downloadIdentity = "same-document"; });
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Descargar PDF" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("registro-de-tarea.pdf");
    expect(page.url()).toBe(initialUrl);
    expect(await page.evaluate(() => (window as Window & { downloadIdentity?: string }).downloadIdentity)).toBe("same-document");

    await page.screenshot({ path: path.join(captures, `detalle-registro-${browserName}.png`) });
  }
});

async function selectActivityCatalogs(page: Page) {
  const kind = await prisma.activityType.findFirstOrThrow({ where: { isActive: true } });
  for (const [field, name] of [
    ["country", "Panamá"],
    ["type", kind.name],
    ["customer", `Browser QA · BROWSER-${run}`],
  ]) {
    await page.locator(`#activity-${field}`).click();
    await page.getByRole("option", { name, exact: true }).click();
  }
}

test("global administrator creates an activity in the UI and sees its detail", async ({ page }) => {
  await login(page, "admin");
  await expect(page).toHaveURL(/\/calendar/);
  await page.getByRole("button", { name: "Nueva actividad" }).first().click();
  const title = `[E2E CALENDAR IMADA] Admin UI ${run}`;
  await page.locator("#activity-title").fill(title);
  await selectActivityCatalogs(page);
  await page.locator("#activity-timezone").click();
  await page.getByRole("option", { name: "España peninsular (Madrid)" }).click();
  await page.getByRole("button", { name: "Guardar actividad" }).click();
  await expect.poll(async () => prisma.activity.findFirst({ where: { title }, select: { id: true, createdById: true } })).not.toBeNull();
  const created = await prisma.activity.findFirstOrThrow({
    where: { title },
    select: { id: true, createdById: true, startsAt: true, endsAt: true, schedulingTimezone: true },
  });
  expect(created.schedulingTimezone).toBe("Europe/Madrid");
  const admin = await prisma.user.findUniqueOrThrow({ where: { email: email("admin") }, select: { id: true } });
  expect(created.createdById).toBe(admin.id);
  await expect(page.getByRole("dialog", { name: "Nueva actividad" })).toBeHidden();
  const search = page.getByRole("textbox", { name: "Buscar agenda" });
  await search.fill(title);
  await page.getByRole("button").filter({ has: page.getByText(title, { exact: true }) }).click();
  await expect(page.getByRole("dialog", { name: "Detalle de actividad" })).toContainText(title);
  await page.getByRole("link", { name: "Iniciar registro", exact: true }).click();
  const registration = page.getByRole("dialog", { name: "Registro de tarea", exact: true });
  await expect(registration.getByRole("combobox", { name: "Actividad para registrar" })).toContainText(title);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Editar actividad" })).toBeVisible();
  await page.getByRole("button", { name: "Editar actividad" }).click();
  const updatedTitle = `${title} editada`;
  // The historical technician already has a fixture on today's schedule.
  // Use an assignee with no bookings so this scenario is independent of the wall clock.
  const assignee = await prisma.user.findUniqueOrThrow({ where: { email: email("nativeRecovery") }, select: { id: true } });
  await page.locator("#activity-title").fill(updatedTitle);
  await page.locator("#activity-technician").click();
  await page.getByRole("option", { name: `Fixture nativeRecovery ${run}` }).click();
  await page.getByRole("button", { name: "Guardar actividad" }).click();
  await expect.poll(async () => prisma.activity.findUnique({ where: { id: created.id }, select: { title: true, assignedToId: true } }))
    .toEqual({ title: updatedTitle, assignedToId: assignee.id });
  expect(await prisma.activity.findUniqueOrThrow({ where: { id: created.id }, select: { startsAt: true, endsAt: true, schedulingTimezone: true } }))
    .toEqual({ startsAt: created.startsAt, endsAt: created.endsAt, schedulingTimezone: "Europe/Madrid" });
  await expect(page.getByRole("dialog", { name: "Editar actividad" })).toBeHidden();
  await search.fill(updatedTitle);
  await page.getByRole("button").filter({ has: page.getByText(updatedTitle, { exact: true }) }).click();
  const detail = page.getByRole("dialog", { name: "Detalle de actividad" });
  await expect(detail).toContainText(updatedTitle);
  await detail.getByRole("tab", { name: "Comentarios" }).click();
  const comment = `Comentario sintético ${run}`;
  await detail.getByLabel("Comentario", { exact: true }).fill(comment);
  await detail.getByRole("button", { name: "Agregar comentario" }).click();
  await expect(detail.getByText(comment, { exact: true })).toBeVisible();
  await detail.getByRole("tab", { name: "Resumen" }).click();
  const actions = detail.getByRole("button", { name: "Más acciones" });
  await expect(actions).toBeEnabled();
  await actions.press("Enter");
  const cancelItem = page.getByRole("menuitem", { name: "Cancelar actividad" });
  await expect(cancelItem).toBeFocused();
  await cancelItem.press("Enter");
  await page.getByRole("button", { name: "Confirmar cancelación" }).click();
  await expect.poll(async () => prisma.activity.findUnique({ where: { id: created.id }, select: { status: { select: { code: true } } } }))
    .toEqual({ status: { code: "CANCELLED" } });
  await page.goto(`/activities/${created.id}`);
  await expect(detail.getByText("Actividad cerrada", { exact: true })).toBeVisible();
});

test("release guards concurrent edits, expired browser sessions and permissions revoked before saving", async ({ page, browser }) => {
  const admin = await prisma.user.findUniqueOrThrow({ where: { email: email("admin") } });
  const existing = await prisma.activity.findUniqueOrThrow({ where: { id: activityId } });
  const customer = await prisma.customer.findFirstOrThrow({ where: { isActive: true } });
  const startsAt = new Date(existing.startsAt);
  startsAt.setUTCMinutes(0, 0, 0);
  const fixture = await prisma.activity.create({ data: {
    title: `Versión QA ${run}`, startsAt, endsAt: new Date(startsAt.getTime() + 60 * 60_000),
    customerId: customer.id, schedulingTimezone: "America/Panama",
    countryId: existing.countryId, typeId: existing.typeId, priorityId: existing.priorityId,
    statusId: existing.statusId, createdById: admin.id,
  } });
  const other = await browser.newContext();
  const second = await other.newPage();
  async function editor(target: Page) {
    await target.goto(`/activities/${fixture.id}`);
    await target.getByRole("button", { name: "Editar actividad" }).click();
    await expect(target.getByRole("dialog", { name: "Editar actividad" })).toBeVisible();
  }
  const save = (target: Page) => target.getByRole("button", { name: "Guardar actividad" });
  const countEdits = () => prisma.auditLog.count({ where: { entityId: fixture.id, action: "UPDATE_ACTIVITY" } });
  try {
    await Promise.all([login(page, "admin"), login(second, "admin")]);
    await Promise.all([page, second].map(target => expect(target).toHaveURL(/\/calendar/)));
    await Promise.all([editor(page), editor(second)]);
    await page.locator("#activity-title").fill("Edición de la primera sesión");
    await second.locator("#activity-title").fill("Edición de la segunda sesión");
    await Promise.all([page, second].map(target => expect(save(target)).toBeEnabled()));
    await Promise.all([save(page).click(), save(second).click()]);
    const conflictMessage = "Otra sesión modificó esta actividad. Vuelve a abrirla antes de guardar.";
    const stale = await Promise.any([page, second].map(async (target) => {
      await target.getByText(conflictMessage).waitFor({ timeout: 8_000 });
      return target;
    }));
    await expect(stale.locator("#activity-title")).toHaveValue(/Edición de la .* sesión/);
    await expect.poll(countEdits).toBe(1);
    const current = await prisma.activity.findUniqueOrThrow({ where: { id: fixture.id } });
    expect(current.title).not.toBe(await stale.locator("#activity-title").inputValue());

    await editor(second);
    await second.locator("#activity-title").fill("Edición sin permiso vigente");
    let overrideId: string | undefined;
    const permission = await prisma.permission.findUniqueOrThrow({ where: { key: "activity:update" } });
    await second.route("**/calendar?**", async route => {
      if (route.request().method() === "POST" && !overrideId) {
        const override = await prisma.userPermissionOverride.create({ data: {
          userId: admin.id, permissionId: permission.id, effect: "DENY", scopeKey: "GLOBAL", createdById: admin.id,
        } });
        overrideId = override.id;
      }
      await route.continue();
    });
    try {
      const response = second.waitForResponse(r => r.request().method() === "POST" && r.url().includes("/calendar"));
      await save(second).click();
      await response;
      expect(overrideId).toBeDefined();
      expect(await countEdits()).toBe(1);
    } finally {
      await second.unroute("**/calendar?**");
      if (overrideId) await prisma.userPermissionOverride.delete({ where: { id: overrideId } });
    }

    await editor(second);
    await second.locator("#activity-title").fill("Edición con JWT vencido");
    const session = (await other.cookies()).find(({ name }) => name.endsWith("session-token"));
    expect(session).toBeDefined();
    const expired = await encode({ token: { sub: admin.id }, secret: process.env.NEXTAUTH_SECRET!, maxAge: -120 });
    await other.addCookies([{ ...session!, value: expired }]);
    const denied = second.waitForResponse(r => r.request().method() === "POST" && r.url().includes("/calendar"));
    await save(second).click();
    await denied;
    expect(await countEdits()).toBe(1);
    expect(await prisma.activity.findUniqueOrThrow({ where: { id: fixture.id } })).toMatchObject({ title: current.title });
  } finally {
    await other.close();
  }
});

test("global administrator creates a recurring activity from the UI", async ({ page }) => {
  await login(page, "admin");
  await page.getByRole("button", { name: "Nueva actividad" }).first().click();
  const title = `[E2E CALENDAR IMADA] Recurrence ${run}`;
  await page.locator("#activity-title").fill(title);
  await selectActivityCatalogs(page);
  await page.locator("#activity-timezone").click();
  await page.getByRole("option", { name: "España peninsular (Madrid)" }).click();
  await page.getByRole("checkbox", { name: "Todo el día" }).click();
  await page.getByText("Opciones", { exact: true }).click();
  await page.getByRole("checkbox", { name: "Repetir actividad" }).click();
  await page.getByRole("button", { name: "Guardar actividad" }).click();
  await expect.poll(async () => prisma.activity.count({ where: { title } })).toBeGreaterThan(1);
  const instances = await prisma.activity.findMany({ where: { title }, select: { allDay: true, schedulingTimezone: true } });
  expect(instances.every(activity => activity.allDay && activity.schedulingTimezone === "Europe/Madrid")).toBe(true);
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

test("a historical identity enrolls, changes and recovers an independent IMADA password", async ({ page, browser }) => {
  test.skip(process.env.IMADA_ISOLATED_EMAIL_QA !== "1", "Requires the loopback fake Resend provider.");
  test.setTimeout(90_000);
  const oldContext = await browser.newContext();
  const newPassword = "Browser-recovered-12345";
  const phpCredential = () => prisma.$queryRaw`SELECT id, password, is_active, updated_at FROM users WHERE email = ${email("recoverable")}`;
  const before = await phpCredential();
  try {
    const oldPage = await oldContext.newPage();
    await test.step("old historical session", async () => {
      await login(oldPage, "recoverable");
      await expect(oldPage).toHaveURL(/\/calendar/);
      await oldPage.goto("/change-password");
      await expect(oldPage.getByRole("heading",{ name: "Establece tu contraseña de IMADA" })).toBeVisible();
      const viewport = oldPage.viewportSize();
      for (const theme of ["light", "dark"] as const) {
        await oldPage.emulateMedia({ colorScheme: theme });
        for (const width of [390, 1440]) {
          await oldPage.setViewportSize({ width, height: 900 });
          const frame = oldPage.locator("section[aria-labelledby='auth-title']");
          const logo = frame.locator("[data-imada-logo] img:visible");
          await expect(logo).toHaveAttribute("data-logo-theme", theme);
          const offset = await logo.evaluate((image) => {
            const box = image.getBoundingClientRect();
            const section = image.closest("section")!.getBoundingClientRect();
            return Math.abs(box.x + box.width / 2 - section.x - section.width / 2);
          });
          expect(offset).toBeLessThanOrEqual(2);
          const captures = process.env.IMADA_UI_CAPTURES;
          if (captures) {
            await mkdir(captures, { recursive: true });
            await oldPage.screenshot({ path: path.join(captures, `${test.info().project.name}-establecer-clave-${theme}-${width}.png`) });
          }
        }
      }
      if (viewport) await oldPage.setViewportSize(viewport);
      await oldPage.getByRole("link",{ name: "Solicitar enlace" }).click();
      await expect(oldPage).toHaveURL(/\/recover-password/);
    });

    const messages = () => mailbox.filter((message) => message.subject.includes("Recupera tu acceso") && message.to.includes(email("recoverable")));
    await test.step("request and receive synthetic email", async () => {
      await page.goto("/recover-password");
      await page.getByLabel("Correo electrónico").fill(email("recoverable"));
      await page.getByRole("button", { name: "Enviar enlace" }).click();
      await expect(page.getByRole("status")).toContainText("recibirás un enlace");
      await expect.poll(() => messages().length).toBe(1);
    });
    expect(messages()[0].to).toEqual([email("recoverable")]);
    await page.goto("/recover-password");
    await page.getByLabel("Correo electrónico").fill(email("unknown"));
    await page.getByRole("button", { name: "Enviar enlace" }).click();
    await expect(page.getByRole("status")).toContainText("recibirás un enlace");
    expect(messages()).toHaveLength(1);
    expect(mailbox.some((message) => message.to.includes(email("unknown")))).toBe(false);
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

    const changedPassword = "Browser-imada-changed-123";
    await page.goto("/change-password");
    await page.getByLabel("Contraseña actual", { exact: true }).fill(newPassword);
    await page.getByLabel("Nueva contraseña", { exact: true }).fill(changedPassword);
    await page.getByLabel("Confirmar contraseña", { exact: true }).fill(changedPassword);
    await page.getByRole("button", { name: "Guardar y continuar" }).click();
    await expect(page).toHaveURL(/\/login/);
    await submitCredentials(page, "recoverable", newPassword);
    await expect(page.getByText("No pudimos iniciar sesión", { exact: true })).toBeVisible();
    await page.goto("/login");
    await submitCredentials(page, "recoverable", changedPassword);
    await expect(page).toHaveURL(/\/calendar/);

    await page.goto("/recover-password");
    await page.getByLabel("Correo electrónico").fill(email("recoverable"));
    await page.getByRole("button", { name: "Enviar enlace" }).click();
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
    await page.getByLabel("Correo electrónico").fill(email("recoverable"));
    await page.getByRole("button", { name: "Enviar enlace" }).click();
    await expect.poll(() => messages().length).toBe(3);
    const refreshed = messages()[2].text.match(/http:\/\/127\.0\.0\.1:39261\/recover-password#[A-Za-z0-9_-]{43}/)?.[0];
    expect(refreshed).toBeTruthy();
    await expiredPage.goto(refreshed!);
    const recoveredPassword = "Browser-imada-recovered-123";
    await expiredPage.getByLabel("Nueva contraseña").fill(recoveredPassword);
    await expiredPage.getByLabel("Confirma la contraseña").fill(recoveredPassword);
    await expiredPage.getByRole("button", { name: "Cambiar contraseña" }).click();
    await expect(expiredPage.getByRole("status")).toContainText("Contraseña actualizada");
    await expiredPage.goto("/login");
    await submitCredentials(expiredPage, "recoverable", recoveredPassword);
    await expect(expiredPage).toHaveURL(/\/calendar/);
    await page.goto("/work-logs");
    await expect(page).toHaveURL(/\/login/);
    const after = await prisma.user.findUniqueOrThrow({ where: { id: account.id }, include: { credential: true } });
    expect(after).toMatchObject({ credentialAuthority: "CONTROL_HORARIO", credential: { independentSince: expect.any(Date) } });
    expect(await phpCredential()).toEqual(before);
  } finally {
    await oldContext.close();
  }
});

test("native recovery email changes the password once and revokes the previous session", async ({ page, browser }) => {
  test.skip(process.env.IMADA_ISOLATED_EMAIL_QA !== "1", "Requires isolated mailbox");
  const oldContext = await browser.newContext();
  try {
    const old = await oldContext.newPage();
    await test.step("establish native session", async () => {
    await login(old, "nativeRecovery");
    await expect(old).toHaveURL(/\/calendar/);
    });
    await test.step("request native recovery", async () => {
    await page.goto("/recover-password#invalid-link");
    await expect(page.getByText("El enlace no es válido. Solicita uno nuevo con tu correo.")).toBeVisible();
    await page.getByLabel("Correo electrónico").fill(email("nativeRecovery"));
    await page.getByRole("button", { name: "Enviar enlace" }).click();
    });
    const delivered = () => mailbox.find(message => message.to.includes(email("nativeRecovery")) && message.subject.includes("Recupera"));
    await test.step("receive private native recovery email", async () => { await expect.poll(delivered).toBeTruthy(); });
    const link = delivered()!.text.match(/http:\/\/127\.0\.0\.1:39261\/recover-password#[A-Za-z0-9_-]{43}/)?.[0];
    expect(link).toBeTruthy();
    await test.step("redeem native recovery", async () => {
    await page.goto(link!);
    await page.getByLabel("Nueva contraseña").fill("Native-recovered-browser-123");
    await page.getByLabel("Confirma la contraseña").fill("Native-recovered-browser-123");
    await page.getByRole("button", { name: "Cambiar contraseña", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("Contraseña actualizada");
    });
    await test.step("reject old session and token reuse", async () => {
    await old.goto("/work-logs");
    await expect(old).toHaveURL(/\/login/);
    await page.goto(link!);
    await page.getByLabel("Nueva contraseña").fill("Native-reuse-browser-123");
    await page.getByLabel("Confirma la contraseña").fill("Native-reuse-browser-123");
    await page.getByRole("button", { name: "Cambiar contraseña", exact: true }).click();
    await expect(page.locator("p[role=alert]")).toContainText("No se pudo cambiar");
    await page.getByRole("button", { name: "Solicitar otro enlace" }).click();
    await expect(page.getByLabel("Correo electrónico")).toBeFocused();
    });
    await test.step("sign in with recovered password and change it", async () => {
    await page.getByRole("link", { name: "Volver a iniciar sesión" }).click();
    await submitCredentials(page, "nativeRecovery");
    await expect(page.getByText("No pudimos iniciar sesión", { exact: true })).toBeVisible();
    await submitCredentials(page, "nativeRecovery", "Native-recovered-browser-123");
    await expect(page).toHaveURL(/\/calendar/);
    await page.goto("/change-password");
    await page.getByLabel("Contraseña actual", { exact: true }).fill("incorrect-current");
    await page.getByLabel("Nueva contraseña", { exact: true }).fill("Native-changed-browser-123");
    await page.getByLabel("Confirmar contraseña", { exact: true }).fill("Native-changed-browser-123");
    await page.getByRole("button", { name: "Guardar y continuar", exact: true }).click();
    await expect(page.locator("#password-error")).toContainText("contraseña actual no es válida");
    await expect(page.getByLabel("Contraseña actual", { exact: true })).toBeFocused();
    await page.getByLabel("Contraseña actual", { exact: true }).fill("Native-recovered-browser-123");
    await page.getByRole("button", { name: "Guardar y continuar", exact: true }).click();
    await expect(page).toHaveURL(/\/login/);
    await submitCredentials(page, "nativeRecovery", "Native-changed-browser-123");
    await expect(page).toHaveURL(/\/calendar/);
    });
  } finally { await oldContext.close(); }
});

test("an administrator invites a native user and the activation link works once", async ({ page, browser }) => {
  test.skip(process.env.IMADA_ISOLATED_EMAIL_QA !== "1", "Requires isolated mailbox");
  await login(page, "admin");
  await expect(page).toHaveURL(/\/calendar/);
  await page.goto("/team");
  await page.getByRole("button", { name: "Nuevo usuario", exact: true }).click();
  const form = page.getByRole("dialog", { name: "Nuevo usuario", exact: true });
  const recipient = email("invited");
  await form.getByLabel("Nombre completo").fill("Fixture de activación nativa");
  await form.getByLabel("Correo electrónico").fill(recipient);
  await form.getByRole("combobox", { name: "Zona horaria" }).click();
  await page.getByRole("option", { name: "España peninsular (Madrid)" }).click();
  await form.getByRole("button", { name: "Crear usuario", exact: true }).click();
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: "el proveedor aceptó el correo" })).toBeVisible();

  await expect.poll(async () => (await prisma.user.findUnique({ where: { email: recipient } }))?.timezone).toBe("Europe/Madrid");
  const invitation = () => mailbox.find(message => message.to.includes(recipient) && message.subject.includes("Bienvenido"));
  await expect.poll(invitation).toBeTruthy();
  const message = invitation()!;
  expect(message.from).toMatch(/^Registro de Tarea IMADA </);
  for (const [variant, cid] of [["light", "imada-corporate-logo"], ["dark", "imada-corporate-logo-dark"]]) {
    expect(message.html).toContain(`src="cid:${cid}"`);
    const logo = message.attachments?.find(item => item.content_id === cid);
    expect(logo).toMatchObject({ filename: `imada-${variant}.png`, content_type: "image/png" });
    expect(logo?.content).toEqual(await readFile(`public/brand/imada-${variant}.png`, "base64"));
  }
  const link = message.text.match(/http:\/\/127\.0\.0\.1:39261\/recover-password#[A-Za-z0-9_-]{43}/)?.[0];
  expect(link).toBeTruthy();
  const fallback = form.locator("code");
  if (await fallback.isVisible()) expect(message.text).not.toContain(await fallback.innerText());

  const context = await browser.newContext();
  try {
    const invited = await context.newPage();
    const choosePassword = async () => {
      await invited.goto(link!);
      await invited.getByLabel("Nueva contraseña").fill("Invited-native-browser-123");
      await invited.getByLabel("Confirma la contraseña").fill("Invited-native-browser-123");
      await invited.getByRole("button", { name: "Cambiar contraseña", exact: true }).click();
    };
    await choosePassword();
    await expect(invited.getByRole("status")).toContainText("Contraseña actualizada");
    await choosePassword();
    await expect(invited.locator("p[role=alert]")).toContainText("No se pudo cambiar");
    await invited.goto("/login");
    await submitCredentials(invited, "invited", "Invited-native-browser-123");
    await expect(invited).toHaveURL(/\/calendar/);
  } finally {
    await context.close();
  }
});

test("a historical journey and its evidence remain private and read-only", async ({ page, browser }) => {
  const [owner] = await prisma.$queryRaw<{ id: bigint }[]>`SELECT id FROM users WHERE email = ${email("historical")}`;
  const reference = `PHP-QA-${run}`;
  await prisma.$executeRaw`INSERT INTO work_logs (user_id,work_date,timezone,started_at,ended_at,status,machine_reference,created_at,updated_at)
    VALUES (${owner.id},CURRENT_DATE,'America/Panama',NOW(),NOW(),'completed',${reference},NOW(),NOW())`;
  const [shared] = await prisma.$queryRaw<{ id: bigint }[]>`SELECT id FROM work_logs WHERE user_id = ${owner.id} AND machine_reference = ${reference}`;
  const workLogId = shared.id.toString();
  const pdf = `/api/work-logs/${workLogId}/pdf?source=CONTROL_HORARIO`;
  await login(page, "historical");
  await expect(page).toHaveURL(/\/calendar/);
  await page.goto("/work-logs?tab=history");
  await expect(page.getByText(reference, { exact: true }).filter({ visible: true })).toHaveCount(1);
  const pdfResponse = await page.request.get(pdf);
  expect(pdfResponse.ok()).toBe(true);
  expect(documentText(await PDFDocument.load(await pdfResponse.body())).join(" ")).toContain(reference);
  expect((await page.request.post("/api/work-logs/attachments/presign", { data: {
    workLogId, source: "CONTROL_HORARIO", name: "denied.pdf", type: "application/pdf", size: 20,
  } })).status()).toBe(403);
  const context = await browser.newContext();
  try {
    const other = await context.newPage();
    await login(other, "native");
    await expect(other).toHaveURL(/\/calendar/);
    expect((await other.request.get(pdf)).status()).toBe(404);
  } finally { await context.close(); }
});

test("administrator maintains the synthetic catalog and revokes an effective role permission", async ({ page, browser }) => {
  test.setTimeout(75_000);
  page.setDefaultTimeout(12_000);
  await login(page, "admin");
  await expect(page).toHaveURL(/\/calendar/);
  await page.goto("/settings");
  const usedCodes = new Set((await prisma.country.findMany({ select: { code: true } })).map(({ code }) => code));
  const alphabet = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
  const code = alphabet.flatMap(first => alphabet.map(second => `Q${first}${second}`))
    .find(candidate => !usedCodes.has(candidate));
  if (!code) throw new Error("No hay códigos de país libres para este fixture.");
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
  const countryDeletion = page.waitForResponse((response) => new URL(response.url()).pathname === "/settings" && response.request().method() === "POST");
  await confirmation.getByRole("button", { name: "Eliminar país", exact: true }).click();
  expect((await countryDeletion).ok()).toBe(true);
  await expect.poll(() => prisma.country.count({ where: { id: country.id } })).toBe(0);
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
  const customerRow = page.getByText(renamedCustomer, { exact: true }).locator("../..");
  const locationsTrigger = customerRow.getByRole("button", { name: "Ubicaciones (0)", exact: true });
  const locations = page.locator(`#${await locationsTrigger.getAttribute("aria-controls")}`);
  await locationsTrigger.click();
  await expect(locationsTrigger).toHaveAttribute("aria-expanded", "true");
  const location = `Ubicación QA ${run}`;
  await input.fill(location);
  await locations.getByRole("button", { name: "Añadir ubicación" }).click();
  await locations.getByRole("textbox", { name: `Nombre de ubicación ${location}` }).fill(`${location} editada`);
  await locations.getByRole("button", { name: `Guardar ubicación ${location}` }).click();
  await locations.getByRole("button", { name: `Desactivar ubicación ${location} editada` }).click();
  await expect(locations.getByRole("button", { name: `Activar ubicación ${location} editada` })).toBeVisible();
  await customerRow.getByRole("button", { name: `Más acciones de ${renamedCustomer}` }).click();
  await page.getByRole("menuitem", { name: "Desactivar cliente", exact: true }).click();
  await expect(customerRow.getByText("Inactivo", { exact: true })).toBeVisible();
  await customerRow.getByRole("button", { name: `Más acciones de ${renamedCustomer}` }).click();
  await page.getByRole("menuitem", { name: "Activar cliente", exact: true }).click();
  await expect(customerRow.getByText("Activo", { exact: true })).toBeVisible();
  await expect(page.getByRole("menu")).toBeHidden();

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

test("a linked technician completes three IMADA activities while a PHP journey stays active", async ({ page, browserName, browser }) => {
  test.setTimeout(90_000);
  page.setDefaultTimeout(12_000);
  const [owner] = await prisma.$queryRaw<{ id: bigint }[]>`SELECT id FROM users WHERE email = ${email("historical")}`;
  const authority = await prisma.user.findUniqueOrThrow({ where: { email: email("historical") } });
  expect(authority.credentialAuthority).toBe("CONTROL_HORARIO");
  await prisma.$executeRaw`INSERT INTO work_logs (user_id, work_date, timezone, started_at, status, active_key, machine_reference, created_at, updated_at)
    VALUES (${owner.id},CURRENT_DATE,'America/Panama',NOW(),'in_progress',${`user:${owner.id}`},${`PHP-ACTIVE-${run}`},NOW(),NOW())`;
  const phpSnapshot = () => prisma.$queryRaw`SELECT id, started_at, ended_at, status, active_key, updated_at FROM work_logs WHERE user_id = ${owner.id} ORDER BY id`;
  const before = await phpSnapshot();
  const phpTimezone = await prisma.$queryRaw`SELECT timezone FROM users WHERE id = ${owner.id}`;
  const customers = await Promise.all(["Almacén QA", "Taller QA"].map((name) =>
    prisma.customer.create({ data: { name: `${name} ${run}` } }),
  ));
  await prisma.user.update({ where: { id: authority.id }, data: { timezone: "Europe/Madrid" } });
  await login(page, "historical");
  await expect(page).toHaveURL(/\/calendar/);
  await page.goto("/work-logs");
  const territory = page.locator("#work-log-territory");
  await territory.click();
  await page.getByRole("option", { name: "Panamá", exact: true }).click();
  await page.getByRole("button", { name: "Iniciar jornada", exact: true }).click();
  const activities = page.getByRole("region", { name: /Actividades de la jornada/ });
  await expect(activities).toBeVisible();
  await prisma.user.update({ where: { id: authority.id }, data: { timezone: "America/Panama" } });
  const titles = [1, 2, 3].map((index) => `Trabajo ${index} de QA ${run}`);
  const capture = process.env.IMADA_UI_CAPTURES;
  for (const [index, title] of titles.entries()) {
    await activities.getByRole("button", { name: "Registrar actividad" }).click();
    const editor = activities.getByRole("form", { name: "Nuevo trabajo" });
    await editor.getByLabel("Título del trabajo").fill(title);
    await editor.getByLabel("Cliente de la actividad").selectOption(customers[index % customers.length].id);
    await editor.getByLabel("Referencia de la actividad").fill(`PH4-${run}-${index}`);
    await editor.getByLabel("Tipo", { exact: true }).selectOption({ index: 1 });
    await editor.getByLabel("Prioridad", { exact: true }).selectOption({ index: 1 });
    await editor.getByLabel("Descripción de la actividad").fill(`Descripción independiente ${index + 1}`);
    if (capture && index === 0) await page.screenshot({ path: path.join(capture, `${browserName}-jornada-nuevo-trabajo.png`) });
    if (index === 1) {
      // Simulate a response lost after the server commits. Retrying the same draft must return the same activity.
      await page.route("**/work-logs", async (route) => {
        if (route.request().method() === "POST") {
          await route.fetch();
          await route.abort("failed");
        } else await route.continue();
      }, { times: 1 });
      await editor.getByRole("button", { name: "Guardar trabajo" }).click();
      await expect(activities.getByRole("alert")).toContainText("Se perdió la conexión");
      await expect(editor.getByLabel("Título del trabajo")).toHaveValue(title);
    }
    await editor.getByRole("button", { name: "Guardar trabajo" }).click();
    await expect(activities.getByText(title, { exact: true })).toBeVisible();
  }
  await expect(activities).toHaveAccessibleName("Actividades de la jornada (3)");

  const firstEntry = activities.locator("li").filter({ hasText: titles[0] });
  await firstEntry.getByText(titles[0], { exact: true }).click();
  if (process.env.IMADA_ISOLATED_STORAGE_QA === "1") {
    const buffer = await sharp({ create: { width: 320, height: 240, channels: 3, background: "#7cbb3b" } }).png().toBuffer();
    await firstEntry.locator('input[type=file][multiple]').setInputFiles({ name: "evidencia-trabajo-1.png", mimeType: "image/png", buffer });
    await expect(firstEntry.getByRole("button", { name: "Ampliar evidencia-trabajo-1.png" })).toBeVisible();
    await expect(activities.locator("li").filter({ hasText: titles[1] }).getByText("evidencia-trabajo-1.png")).toHaveCount(0);
  }
  await firstEntry.getByRole("button", { name: "Editar trabajo" }).click();
  const edit = activities.getByRole("form", { name: "Editar trabajo" });
  await edit.getByLabel("Descripción de la actividad").fill("Solo se editó el primer trabajo.");
  await edit.getByRole("button", { name: "Guardar trabajo" }).click();
  await expect(firstEntry.getByText("Solo se editó el primer trabajo.")).toBeVisible();
  const records = await prisma.activity.findMany({ where: { title: { in: titles } }, orderBy: { title: "asc" }, include: { journeyEvidence: true } });
  expect(records).toHaveLength(3);
  expect(records[0].journeyId).toBeTruthy();
  expect(new Set(records.map(({ journeyId }) => journeyId)).size).toBe(1);
  expect(records.map(({ schedulingTimezone }) => schedulingTimezone)).toEqual(Array(3).fill("Europe/Madrid"));
  expect(records.map(({ description }) => description)).toEqual(["Solo se editó el primer trabajo.", "Descripción independiente 2", "Descripción independiente 3"]);
  expect(records.slice(1).every(({ journeyEvidence }) => !journeyEvidence.length)).toBe(true);
  if (capture) await page.screenshot({ path: path.join(capture, `${browserName}-jornada-tres-trabajos.png`) });

  await page.getByRole("button", { name: "Marcar finalización", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Marcar finalización" }).click();
  await page.getByRole("button", { name: "Completar registro" }).click();
  const completed = page.getByRole("link", { name: "Ver registro completado" });
  await expect(completed).toBeVisible();
  await completed.click();
  const detail = page.getByRole("dialog").filter({ has: page.getByRole("button", { name: "Descargar PDF" }) });
  for (const title of titles) await expect(detail.getByText(title, { exact: true })).toBeVisible();
  const downloadPromise = page.waitForEvent("download");
  await detail.getByRole("button", { name: "Descargar PDF" }).click();
  const download = await downloadPromise;
  const { readFile } = await import("node:fs/promises");
  const bytes = await readFile((await download.path())!);
  const document = await PDFDocument.load(bytes);
  for (const title of titles) expect(documentText(document).some((line) => line.includes(title))).toBe(true);
  expect(documentText(document)).toContain("Solo se editó el primer trabajo.");
  if (process.env.IMADA_ISOLATED_STORAGE_QA === "1") {
    expect(documentText(document)).toContain("evidencia-trabajo-1.png");
    const resources = document.getPages().flatMap((sheet) =>
      sheet.node.Resources()?.lookupMaybe(PDFName.of("XObject"), PDFDict)?.keys() ?? []);
    expect(resources.length).toBeGreaterThan(document.getPageCount());
  }
  if (capture) {
    await writeFile(path.join(capture, `${browserName}-jornada-multiple.pdf`), bytes);
    await page.screenshot({ path: path.join(capture, `${browserName}-jornada-historial-detalle.png`) });
  }

  await page.keyboard.press("Escape");
  const referenceFilter = page.getByRole("textbox", { name: "Modelo o serie" });
  await referenceFilter.fill(`PH4-${run}`);
  await page.getByRole("button", { name: "Buscar en el historial" }).click();
  await expect(page).toHaveURL(new RegExp(`reference=PH4-${run}`));
  const excelDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exportar Excel" }).click();
  const spreadsheet = await excelDownload;
  expect(spreadsheet.suggestedFilename()).toBe("registro-de-tarea.xlsx");
  const excelPath = await spreadsheet.path();
  expect(excelPath).toBeTruthy();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(excelPath!);
  const sheet = workbook.getWorksheet("Registro de tarea")!;
  expect(sheet.rowCount).toBe(2);
  expect(sheet.getRow(1).values).toEqual(expect.arrayContaining(["ID", "Cliente", "Adjuntos", "Zona horaria"]));
  expect(sheet.getCell("B2").value).toBe(records[0].journeyId);
  expect(sheet.getCell("O2").text).toMatch(/Europe\/Madrid$/);
  expect(records.map(({ customerId }) => customerId)).toEqual([customers[0].id, customers[1].id, customers[0].id]);
  if (capture) await spreadsheet.saveAs(path.join(capture, `${browserName}-jornada-filtrada.xlsx`));
  expect(sheet.getCell("E2").value).toBe(customers.map(({ name }) => name).join("; "));
  expect(sheet.getCell("F2").value).toBe("");
  expect(sheet.getCell("G2").value).toBe(records.map(({ partNumber }) => partNumber).join("; "));
  expect(sheet.getCell("L2").value).toBe(records.map(({ description }) => description).join("\n"));
  expect(sheet.getCell("M2").value).toBe(records[0].journeyEvidence.length);

  await page.getByRole("button", { name: "Mi cuenta", exact: true }).click();
  await page.getByRole("dialog", { name: "Mi cuenta" }).getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page).toHaveURL(/\/login/);
  await submitCredentials(page, "historical");
  await expect(page).toHaveURL(/\/calendar/);
  await page.goto(`/work-logs?record=calendar:${records[0].journeyId}`);
  for (const title of titles) await expect(detail.getByText(title, { exact: true })).toBeVisible();

  expect(await phpSnapshot()).toEqual(before);
  expect(await prisma.$queryRaw`SELECT timezone FROM users WHERE id = ${owner.id}`).toEqual(phpTimezone);
  const nativeRecord = await prisma.workLog.findUniqueOrThrow({ where: { id: records[0].journeyId! } });
  expect(nativeRecord).toMatchObject({ userId: authority.id, status: "COMPLETED", legacySource: null, activeKey: null, timezone: "Europe/Madrid" });
  expect(nativeRecord.endedAt).toBeTruthy();
  expect(nativeRecord.durationMinutes).not.toBeNull();
  await page.goto("/work-logs");
  await territory.click();
  await page.getByRole("option", { name: "Panamá", exact: true }).click();
  await page.getByRole("button", { name: "Iniciar jornada", exact: true }).click();
  await expect(activities).toBeVisible();
  const nextRecord = await prisma.workLog.findFirstOrThrow({ where: { userId: authority.id, status: "IN_PROGRESS" } });
  expect(nextRecord.timezone).toBe("America/Panama");
  expect(await phpSnapshot()).toEqual(before);

  const readActivity = await prisma.permission.findUniqueOrThrow({ where: { key: "activity:read" } });
  await prisma.userPermissionOverride.create({ data: {
    userId: authority.id, permissionId: readActivity.id, effect: "DENY",
    scopeKey: "GLOBAL", createdById: authority.id,
  } });
  const restrictedExport = await page.request.get("/api/work-logs/export?status=COMPLETED");
  expect(restrictedExport.status()).toBe(200);
  const restrictedBook = new ExcelJS.Workbook();
  await restrictedBook.xlsx.load(Uint8Array.from(await restrictedExport.body()).buffer);
  const restrictedSheet = restrictedBook.getWorksheet("Registro de tarea")!;
  const restrictedRow = restrictedSheet.getRows(2, restrictedSheet.rowCount - 1)!
    .find((row) => row.getCell("B").text === nativeRecord.id);
  expect(restrictedRow).toBeDefined();
  expect(restrictedRow!.getCell("E").text).toBe("");
  expect(restrictedRow!.getCell("G").text).toBe("");
  expect(restrictedRow!.getCell("L").text).toBe("");
  expect(restrictedRow!.getCell("M").value).toBe(0);

  const other = await browser.newContext();
  try {
    const denied = await other.newPage();
    await login(denied, "denied");
    await expect(denied).toHaveURL(/\/calendar/);
    await denied.goto(`/work-logs?record=calendar:${records[0].journeyId}`);
    await expect(denied.getByText(titles[0], { exact: true })).toHaveCount(0);
    const evidenceId = records[0].journeyEvidence[0]?.id;
    if (evidenceId) {
      const response = await denied.request.get(`/api/work-logs/${records[0].journeyId}/attachments/${evidenceId}?source=CALENDAR`);
      expect(response.status()).toBe(403);
    }
  } finally {
    await other.close();
  }
});

test.describe("phase 2 export boundaries in the browser", () => {
  const marker = `EXPORT2-${run}`;
  const literal = "=Texto literal de QA á";
  let recordsByReference: Record<string, string[]>;

  test.beforeAll(async () => {
    const actor = await prisma.user.findUniqueOrThrow({ where: { email: email("admin") } });
    const country = await prisma.country.findUniqueOrThrow({ where: { code: "PA" } });
    // Nested prefixes allow 1, 1,250, 2,000 and 2,001 matches with one fixture set.
    const entries = Array.from({ length: 2001 }, (_, index) => ({
      userId: actor.id, countryId: country.id, status: "COMPLETED" as const,
      workDate: new Date("2026-07-01"), startedAt: new Date("2026-07-01T12:00:00Z"),
      endedAt: new Date("2026-07-01T13:00:00Z"), durationMinutes: 60,
      machineReference: marker + (index === 0 ? "-A-B-C" : index < 1250 ? "-A-B" : index < 2000 ? "-A" : "-OVER"),
      description: index === 0 ? literal : null,
    }));
    await prisma.workLog.createMany({ data: entries });
    const rows = await prisma.workLog.findMany({
      where: { userId: actor.id, machineReference: { startsWith: marker } },
      select: { id: true, machineReference: true },
    });
    recordsByReference = Object.fromEntries(["-NONE", "-A-B-C", "-A-B", "-A"].map((suffix) => [
      suffix, rows.filter(({ machineReference }) => machineReference?.startsWith(marker + suffix)).map(({ id }) => id).sort(),
    ]));
  });

  for (const [suffix, total] of [["-NONE", 0], ["-A-B-C", 1], ["-A-B", 1250], ["-A", 2000]] as const) {
    test(`downloads exactly ${total} filtered records and matches MariaDB`, async ({ page }, info) => {
      test.setTimeout(65_000);
      await login(page, "admin");
      await expect(page).toHaveURL(/\/calendar/);
      await page.goto(`/work-logs?tab=history&reference=${marker + suffix}`);
      const button = page.getByRole("button", { name: "Exportar Excel" });
      await expect(button).toBeEnabled();
      const download = page.waitForEvent("download", { timeout: 30_000 });
      await button.click();
      const file = await download;
      expect(file.suggestedFilename()).toBe("registro-de-tarea.xlsx");
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.readFile((await file.path())!);
      const sheet = workbook.getWorksheet("Registro de tarea")!;
      const rows = sheet.getRows(2, total) ?? [];
      expect(sheet.rowCount - 1).toBe(total);
      const ids = rows.map((row) => row.getCell(2).text);
      expect(ids.toSorted()).toEqual(recordsByReference[suffix]);
      expect(new Set(ids).size).toBe(total);
      if (total) {
        const literalCell = rows.map((row) => row.getCell(12)).find((cell) => cell.value === literal);
        expect(literalCell?.type).toBe(ExcelJS.ValueType.String);
      }
      const capture = process.env.IMADA_UI_CAPTURES;
      if (capture) await file.saveAs(path.join(capture, `${info.project.name}-fase2-${total}.xlsx`));
    });
  }

  test("guides an administrator to narrow a report and allows retry after a network interruption", async ({ page }, info) => {
    await login(page, "admin");
    await expect(page).toHaveURL(/\/calendar/);
    await page.goto(`/work-logs?tab=history&reference=${marker}`);
    const button = page.getByRole("button", { name: "Exportar Excel" });
    const exportPath = "**/api/work-logs/export?**";
    await page.route(exportPath, (route) => route.abort("internetdisconnected"), { times: 1 });
    await button.click();
    await expect(page.getByText("No fue posible exportar el historial.", { exact: true })).toBeVisible();
    const refused = page.waitForResponse((response) => response.url().includes("/api/work-logs/export?"));
    await button.click();
    expect((await refused).status()).toBe(422);
    await expect(page.getByText(/puedes exportar hasta 2[.\s]?000 registros.*rango de fechas/i)).toBeVisible();
    const capture = process.env.IMADA_UI_CAPTURES;
    if (capture) await page.screenshot({ path: path.join(capture, `${info.project.name}-fase2-limite.png`) });
    await page.getByRole("textbox", { name: "Modelo o serie" }).fill(marker + "-A-B-C");
    await page.getByRole("button", { name: "Buscar en el historial" }).click();
    await expect(page).toHaveURL(new RegExp(`reference=${marker}-A-B-C`));
    const download = page.waitForEvent("download");
    await button.click();
    await expect(download.then((file) => file.suggestedFilename())).resolves.toBe("registro-de-tarea.xlsx");
  });
});

test("phase 2 validates evidence and only exposes the S3 object after confirmation", async ({ page }) => {
  test.skip(process.env.IMADA_ISOLATED_STORAGE_QA !== "1", "Requires isolated storage");
  const role = await prisma.role.findUniqueOrThrow({ where: { key: "TECNICO" } });
  const owner = await prisma.user.create({
    data: {
      email: email("storage"), name: `Técnico evidencias ${run}`, accessStatus: "ACTIVE", credentialAuthority: "NATIVE",
      credential: { create: { passwordHash: await bcrypt.hash(password, 12), mustChangePassword: false } },
    },
  });
  await prisma.userRoleAssignment.create({
    data: { userId: owner.id, roleId: role.id, scopeType: "GLOBAL", scopeKey: "GLOBAL", createdById: owner.id },
  });
  const admin = await prisma.user.findUniqueOrThrow({ where: { email: email("admin") } });
  const country = await prisma.country.findUniqueOrThrow({ where: { code: "PA" } });
  const workLog = await prisma.workLog.create({ data: {
    userId: owner.id, countryId: country.id, activeKey: owner.id, status: "IN_PROGRESS",
    workDate: new Date("2026-12-03"), startedAt: new Date(), timezone: "America/Panama",
  } });
  try {
    const [type, status, priority] = await Promise.all([
      prisma.activityType.findFirstOrThrow(),
      prisma.activityStatus.findUniqueOrThrow({ where: { code: "COMPLETED" } }),
      prisma.priority.findFirstOrThrow(),
    ]);
    const activity = await prisma.activity.create({ data: {
      title: `Adjunto de prueba ${run}`, description: "Actividad sintética", partNumber: run,
      countryId: country.id, startsAt: new Date(), endsAt: new Date(Date.now() + 60_000), statusId: status.id,
      typeId: type.id, priorityId: priority.id, createdById: admin.id, assignedToId: owner.id, journeyId: workLog.id,
    } });
    await login(page, "storage");
    await expect(page).toHaveURL(/\/calendar/);
    await page.goto("/work-logs");
    await expect(page.getByText(activity.title, { exact: true })).toBeVisible();
    const route = "/api/work-logs/attachments/presign";
    const scope = { source: "CALENDAR", workLogId: workLog.id, activityId: activity.id };
    const png = await sharp({ create: { width: 20, height: 20, channels: 3, background: "#7cbb3b" } }).png().toBuffer();
    for (const invalid of [
      { name: "vacío.png", type: "image/png", size: 0 },
      { name: "archivo.txt", type: "text/plain", size: 1 },
      { name: "incompatible.jpg", type: "application/pdf", size: 1 },
      { name: "grande.png", type: "image/png", size: 104_857_601 },
    ]) {
      const rejected = await page.request.post(route, { data: { ...scope, ...invalid } });
      expect(rejected.status()).toBe(400);
    }
    expect(await prisma.workLogAttachment.count({ where: { workLogId: workLog.id } })).toBe(0);
    const proposed = await page.request.post(route, { data: { ...scope, name: "evidencia-ñ.png", type: "image/png", size: png.length } });
    expect(proposed.ok()).toBe(true);
    const { attachmentId, uploadUrl } = await proposed.json();
    expect(new URL(uploadUrl).origin).toBe("http://127.0.0.1:39317");
    const attachmentUrl = `/api/work-logs/${workLog.id}/attachments/${attachmentId}?source=CALENDAR`;
    expect((await page.request.get(attachmentUrl, { maxRedirects: 0 })).status()).toBe(404);
    const data = { ...scope, attachmentId, action: "confirm" };
    expect((await page.request.post(route, { data })).status()).toBe(409);
    expect((await prisma.workLogAttachment.findUniqueOrThrow({ where: { id: attachmentId } })).etag).toBeNull();

    expect((await page.request.put(uploadUrl, { data: png, headers: { "Content-Type": "image/png" } })).ok()).toBe(true);
    const confirmations = await Promise.all([page.request.post(route, { data }), page.request.post(route, { data })]);
    expect(confirmations.map((response) => response.status())).toEqual([200, 200]);
    expect(await prisma.workLogAttachment.count({ where: { workLogId: workLog.id, etag: { not: null } } })).toBe(1);
    const download = await page.request.get(attachmentUrl);
    expect(download.ok()).toBe(true);
    expect(await download.body()).toEqual(png);
    await page.reload();
    await page.getByText(activity.title, { exact: true }).click();
    await expect(page.getByRole("button", { name: "Ampliar evidencia-ñ.png" })).toBeVisible();
  } finally {
    await prisma.workLog.update({ where: { id: workLog.id }, data: { status: "CANCELLED", activeKey: null } });
  }
});

test("phase 2 preserves a recorded journey when an administrator deactivates or tries to delete its customer", async ({ page }) => {
  await login(page, "admin");
  await expect(page).toHaveURL(/\/calendar/);
  await page.goto("/settings");
  await page.getByRole("tab", { name: "Clientes", exact: true }).click();
  const name = `Cliente con historial ${run}`;
  await page.getByRole("button", { name: "Nuevo cliente", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nombre", { exact: true }).fill(name);
  await dialog.getByRole("button", { name: "Guardar cliente" }).click();
  const search = page.getByRole("searchbox", { name: "Buscar clientes" });
  await search.fill(name);
  const actions = page.getByRole("button", { name: `Más acciones de ${name}` });
  await expect(actions).toBeVisible();
  const customer = await prisma.customer.findFirstOrThrow({ where: { name, isActive: true } });
  const admin = await prisma.user.findUniqueOrThrow({ where: { email: email("admin") } });
  const country = await prisma.country.findUniqueOrThrow({ where: { code: "PA" } });
  const record = await prisma.workLog.create({ data: {
    userId: admin.id, countryId: country.id, customerId: customer.id, status: "COMPLETED",
    machineReference: `REL2-${run}`, workDate: new Date("2026-12-03"),
    startedAt: new Date("2026-12-03T12:00:00Z"), endedAt: new Date("2026-12-03T13:00:00Z"), durationMinutes: 60,
  } });
  await actions.click();
  await page.getByRole("menuitem", { name: "Eliminar cliente", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Eliminar cliente", exact: true }).click();
  await expect(page.getByText("No se puede eliminar un cliente con registros históricos; desactívalo.", { exact: true })).toBeVisible();
  await actions.click();
  await page.getByRole("menuitem", { name: "Desactivar cliente", exact: true }).click();
  await expect.poll(async () => (await prisma.customer.findUniqueOrThrow({ where: { id: customer.id } })).isActive).toBe(false);
  await page.goto(`/work-logs?tab=history&reference=REL2-${run}`);
  await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
  expect(await prisma.workLog.findUniqueOrThrow({ where: { id: record.id } })).toMatchObject({
    customerId: customer.id, durationMinutes: 60, status: "COMPLETED",
  });
  await page.goto("/settings");
  await page.getByRole("tab", { name: "Clientes", exact: true }).click();
  await page.getByRole("searchbox", { name: "Buscar clientes" }).fill(name);
  await actions.click();
  await page.getByRole("menuitem", { name: "Activar cliente", exact: true }).click();
  await expect.poll(async () => (await prisma.customer.findUniqueOrThrow({ where: { id: customer.id } })).isActive).toBe(true);
  expect(await prisma.auditLog.count({ where: { entityId: customer.id, action: "ACTIVATE_CUSTOMER" } })).toBe(1);
});
