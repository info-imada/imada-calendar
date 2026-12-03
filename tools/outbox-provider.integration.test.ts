import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { describe, expect, it, vi } from "vitest";
import { dispatchNotificationIds } from "@/lib/notifications/dispatcher";
import { getPrisma } from "@/lib/prisma";

const isolatedUrl = "mysql://fixture:fixture@127.0.0.1:33317/imada_qa_disposable";
const enabled = process.env.IMADA_ISOLATED_QA === "1" && process.env.IMADA_ISOLATED_DATABASE_QA === "1";

describe.skipIf(!enabled)("outbox with a synthetic HTTP provider", () => {
  it.each(["429", "500", "missing-id", "blank-id", "invalid-json", "disconnect", "timeout", "exhausted",
    "concurrent-response", "conflict", "expired-window", "legacy", "recipient-change", "provider-change", "untouched"] as const)("handles %s with persisted acceptance and retry limits", async (failure) => {
    if (process.env.DATABASE_URL !== isolatedUrl || process.env.NEXTAUTH_URL !== "http://127.0.0.1:39261") {
      throw new Error("Refusing to use a non-fixture database or application");
    }
    const db = getPrisma();
    expect(await db.$queryRaw`SELECT marker FROM imada_isolated_fixture WHERE marker = 'calendar-isolated-qa-v1'`).toHaveLength(1);
    const run = randomUUID();
    const recipient = `outbox-${run}@example.invalid`;
    const messages: { to: string[]; subject: string; text: string }[] = [];
    const accepted = new Map<string, string>();
    const wire: { key: string; raw: string }[] = [];
    let recover = failure === "untouched";
    const provider = createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(Buffer.from(chunk));
      const raw = Buffer.concat(chunks).toString();
      const body = JSON.parse(raw);
      if (req.url !== "/emails" || req.method !== "POST" || body.to?.[0] !== recipient) {
        res.writeHead(400).end();
        return;
      }
      messages.push(body);
      const key = req.headers["idempotency-key"];
      if (typeof key !== "string" || !key) {
        res.writeHead(400, { "Content-Type": "application/json" }).end(JSON.stringify({ name: "invalid_idempotency_key" }));
        return;
      }
      wire.push({ key, raw });
      if (accepted.has(key)) {
        const same = accepted.get(key) === raw;
        res.writeHead(same ? 200 : 409, { "Content-Type": "application/json" })
          .end(JSON.stringify(same ? { id: `qa-${run}` } : { name: "invalid_idempotent_request" }));
        return;
      }
      if (!recover && failure === "timeout") return;
      if (!recover && failure === "disconnect") {
        accepted.set(key, raw);
        req.socket.destroy();
        return;
      }
      if (!recover && (failure === "concurrent-response" || failure === "conflict")) {
        res.writeHead(409, { "Content-Type": "application/json" }).end(JSON.stringify({
          name: failure === "conflict" ? "invalid_idempotent_request" : "concurrent_idempotent_requests",
        }));
        return;
      }
      const code = recover || failure === "missing-id" || failure === "blank-id" || failure === "invalid-json" ? 200
        : failure === "429" ? 429 : 500;
      res.writeHead(code, { "Content-Type": "application/json" });
      if (!recover && failure === "invalid-json") {
        res.end("not JSON");
        return;
      }
      if (recover) accepted.set(key, raw);
      res.end(JSON.stringify(recover ? { id: `qa-${run}` }
        : failure === "missing-id" ? {}
        : failure === "blank-id" ? { id: "  " }
        : { message: "Fallo sintético del proveedor" }));
    });
    await new Promise<void>((resolve, reject) => {
      provider.once("error", reject);
      provider.listen(39318, "127.0.0.1", resolve);
    });
    vi.stubEnv("IMADA_ISOLATED_EMAIL_QA", "1");
    vi.stubEnv("RESEND_TEST_BASE_URL", "http://127.0.0.1:39318");
    vi.stubEnv("RESEND_API_KEY", "qa-synthetic-outbox-key");
    vi.stubEnv("RESEND_FROM_EMAIL", "calendar@example.invalid");
    vi.stubEnv("E2E_EMAIL_RECIPIENT_OVERRIDE", "");
    const timeout = AbortSignal.timeout.bind(AbortSignal);
    if (failure === "timeout") vi.spyOn(AbortSignal, "timeout").mockImplementation(() => timeout(800));
    try {
      const payload = failure === "disconnect" ? {
        kind: "WORK_LOG_COMPLETED", workLog: {
          id: run, technician: "Técnico sintético", country: "Panamá", workDate: "2026-07-01",
          timezone: "America/Panama", startedAt: "2026-07-01T12:00:00Z", endedAt: "2026-07-01T13:00:00Z",
          status: "COMPLETED", durationMinutes: 60, description: "Documento sintético", attachments: [],
        },
      } : { kind: "ACTIVITY_CREATED", activity: {
        id: run, title: "Revisión QA", startsAt: "2026-07-01T12:00:00Z", endsAt: "2026-07-01T13:00:00Z",
        allDay: false, country: "Panamá", type: "Visita técnica", status: "Planificada", priority: "Media",
      } };
      const row = await db.emailNotification.create({
        data: {
          kind: failure === "disconnect" ? "WORK_LOG_COMPLETED" : "ACTIVITY_CREATED",
          entityType: failure === "disconnect" ? "WorkLog" : "Activity", entityId: run, dedupeKey: run,
          toRecipients: [recipient], ccRecipients: [],
          payload,
          ...(failure === "legacy" ? { status: "FAILED" as const, attemptCount: 1 } : {}),
          ...(failure === "untouched" ? { createdAt: new Date("2026-01-01T00:00:00Z") } : {}),
        },
      });
      async function storedRequest() {
        const [result] = await db.$queryRaw<{ snapshot: string | null }[]>`
          SELECT TO_BASE64(providerRequest) AS snapshot FROM calendar_email_notifications WHERE id = ${row.id}
        `;
        return result.snapshot;
      }
      const first = await dispatchNotificationIds([row.id, row.id]);
      if (failure === "untouched") {
        expect(first).toMatchObject({ sent: 1 });
        expect(accepted.size).toBe(1);
        expect(await storedRequest()).toBeNull();
        expect(await dispatchNotificationIds([row.id])).toMatchObject({ claimed: 0 });
        return;
      }
      expect(first).toEqual({ claimed: 1, sent: 0, failed: 1, skipped: 0 });
      const failed = await db.emailNotification.findUniqueOrThrow({ where: { id: row.id }, omit: { providerRequest: true } });
      if (failure === "legacy" || failure === "conflict") {
        expect(failed).toMatchObject({ status: "REVIEW_REQUIRED", providerId: null });
        expect(wire).toHaveLength(failure === "legacy" ? 0 : 1);
        expect(await storedRequest()).toBeNull();
        expect(await dispatchNotificationIds([row.id])).toMatchObject({ claimed: 0 });
        return;
      }
      expect(failed).toMatchObject({ status: "KEYED_RETRY", attemptCount: 1, lockedAt: null, providerId: null });
      expect(failed.providerFirstAttemptAt).toBeInstanceOf(Date);
      const snapshot = await storedRequest();
      expect(snapshot).not.toBeNull();
      expect(Buffer.from(snapshot!, "base64").includes(Buffer.from(recipient))).toBe(false);
      const oldBinaryCandidates = { OR: [
        { status: { in: ["PENDING", "FAILED"] as ("PENDING" | "FAILED")[] } },
        { status: "PROCESSING" as const },
      ] };
      expect(await db.emailNotification.count({ where: { id: row.id, ...oldBinaryCandidates } })).toBe(0);
      expect(failed.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());
      expect(await dispatchNotificationIds([row.id])).toMatchObject({ claimed: 0 });
      if (failure === "timeout") expect(failed.lastError).toBe("EMAIL_PROVIDER_TIMEOUT");
      if (failure === "exhausted") {
        for (let attempt = 2; attempt <= 6; attempt += 1) {
          await db.emailNotification.updateMany({ where: { id: row.id }, data: { nextAttemptAt: new Date(0) } });
          expect(await dispatchNotificationIds([row.id])).toMatchObject({ claimed: 1, sent: 0, failed: 1 });
        }
        expect(await dispatchNotificationIds([row.id])).toMatchObject({ claimed: 0 });
        expect(await db.emailNotification.findUniqueOrThrow({ where: { id: row.id }, omit: { providerRequest: true } })).toMatchObject({
          status: "REVIEW_REQUIRED", attemptCount: 6, lockedAt: null, providerId: null,
        });
        expect(messages).toHaveLength(6);
        expect(await storedRequest()).toBeNull();
        return;
      }
      recover = true;
      if (failure === "expired-window" || failure === "recipient-change" || failure === "provider-change") {
        if (failure === "provider-change") vi.stubEnv("RESEND_API_KEY", "another-qa-provider-key");
        await db.emailNotification.updateMany({
          where: { id: row.id },
          data: {
            nextAttemptAt: new Date(0),
            ...(failure === "expired-window" ? { providerFirstAttemptAt: new Date(Date.now() - 23 * 3600_000) } : {}),
            ...(failure === "recipient-change" ? { toRecipients: ["changed@example.invalid"] } : {}),
          },
        });
        const reasons = {
          "expired-window": "EMAIL_PROVIDER_WINDOW_EXPIRED",
          "recipient-change": "EMAIL_RECIPIENTS_CHANGED",
          "provider-change": "EMAIL_PROVIDER_CHANGED",
        };
        expect(await dispatchNotificationIds([row.id])).toMatchObject({ sent: 0, failed: 1 });
        expect(await db.emailNotification.findUniqueOrThrow({ where: { id: row.id }, omit: { providerRequest: true } }))
          .toMatchObject({ status: "REVIEW_REQUIRED", lastError: reasons[failure] });
        expect(wire).toHaveLength(1);
        expect(await storedRequest()).toBeNull();
        return;
      }
      if (failure === "disconnect") {
        const request = JSON.parse(wire[0].raw);
        expect(request.attachments.map(({ content_type }: { content_type: string }) => content_type))
          .toEqual(["application/pdf", "image/png", "image/png"]);
        expect(Buffer.from(request.attachments[0].content, "base64").subarray(0, 5).toString()).toBe("%PDF-");
        vi.stubEnv("RESEND_FROM_NAME", "Nombre cambiado para QA");
        await db.emailNotification.updateMany({
          where: { id: row.id },
          data: {
            payload: { ...payload, workLog: { ...payload.workLog!, description: "Versión posterior" } },
            status: "KEYED_PROCESSING", lockedAt: new Date(Date.now() - 11 * 60_000),
          },
        });
        const child = await promisify(execFile)(process.execPath, [
          "--conditions=react-server", "-r", "tsx/cjs", "-e",
          `(async () => {
            const { dispatchNotificationIds } = require("./src/lib/notifications/dispatcher.ts");
            const { getPrisma } = require("./src/lib/prisma.ts");
            try { console.log(JSON.stringify(await dispatchNotificationIds([process.argv[1]]))); }
            finally { await getPrisma().$disconnect(); }
          })().catch(() => { process.exitCode = 1; });`, row.id,
        ], { timeout: 8_000 });
        expect(JSON.parse(child.stdout)).toMatchObject({ sent: 1 });
        expect(wire).toEqual([wire[0], wire[0]]);
        expect(accepted.size).toBe(1);
        expect(await storedRequest()).toBeNull();
        expect(await db.emailNotification.findUniqueOrThrow({ where: { id: row.id }, omit: { providerRequest: true } }))
          .toMatchObject({ status: "SENT", providerId: `qa-${run}`, attemptCount: 2 });
        return;
      }
      await db.emailNotification.updateMany({ where: { id: row.id }, data: { nextAttemptAt: new Date(0) } });
      const recovered = await Promise.all([dispatchNotificationIds([row.id]), dispatchNotificationIds([row.id])]);
      expect(recovered.map(({ sent }) => sent).sort()).toEqual([0, 1]);
      expect(await db.emailNotification.findUniqueOrThrow({ where: { id: row.id }, omit: { providerRequest: true } })).toMatchObject({
        status: "SENT", attemptCount: 2, lockedAt: null, providerId: `qa-${run}`,
      });
      expect(await dispatchNotificationIds([row.id])).toMatchObject({ claimed: 0 });
      expect(messages.at(-1)).toMatchObject({ to: [recipient], subject: expect.stringContaining("Revisión QA") });
      expect(messages.at(-1)?.text).toContain("Panamá");
      expect(messages).toHaveLength(2);
      expect(accepted.size).toBe(1);
        expect(await storedRequest()).toBeNull();
      expect(wire).toEqual([wire[0], wire[0]]);
    } finally {
      provider.closeAllConnections();
      await new Promise<void>((resolve) => provider.close(() => resolve()));
      vi.restoreAllMocks();
      vi.unstubAllEnvs();
      await db.$disconnect();
    }
  }, 20_000);
});
