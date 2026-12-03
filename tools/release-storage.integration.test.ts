import { randomUUID } from "node:crypto";
import { GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { describe, expect, it } from "vitest";

import { getPrisma } from "@/lib/prisma";
import { createEmailAttachmentCapability, verifyEmailAttachmentCapability } from "@/lib/storage/email-attachment-capability";
import { deleteR2Objects, getR2ObjectBytes, headR2Object } from "@/lib/storage/r2";

const enabled = process.env.IMADA_ISOLATED_QA === "1" && process.env.IMADA_RELEASE_STORAGE_QA === "1";

describe.skipIf(!enabled)("release storage fixtures", () => {
  it("inventories only a private QA prefix and collects one unreferenced object after grace", async () => {
    const endpoint = "http://127.0.0.1:39317";
    if (process.env.DATABASE_URL !== "mysql://fixture:fixture@127.0.0.1:33317/imada_qa_disposable" ||
        process.env.R2_ENDPOINT !== endpoint || process.env.R2_BUCKET !== "fixture" ||
        process.env.R2_ACCESS_KEY_ID !== "fixture" || process.env.R2_SECRET_ACCESS_KEY !== "fixture") {
      throw new Error("Release storage checks require the explicit isolated fixture");
    }
    const db = getPrisma();
    expect(await db.$queryRaw`SELECT marker FROM imada_isolated_fixture WHERE marker = 'calendar-isolated-qa-v1'`).toHaveLength(1);
    const client = new S3Client({ endpoint, region: "auto", forcePathStyle: true, credentials: {
      accessKeyId: "fixture", secretAccessKey: "fixture",
    } });
    const prefix = `release-qa/${randomUUID()}/`;
    const keys = ["orphan", "in-progress", "confirmed", "historical"].map(name => prefix + name);
    const [orphan, inProgress, confirmed, historical] = keys;
    const body = Buffer.from("Evidencia sintética");
    const journey = await db.workLog.findFirstOrThrow({ where: { status: "COMPLETED" } });

    try {
      for (const Key of keys) await client.send(new PutObjectCommand({ Bucket: "fixture", Key, Body: body }));
      await db.workLogAttachment.createMany({ data: [inProgress, confirmed, historical].map((objectKey, index) => ({
        workLogId: journey.id, userId: journey.userId, objectKey, uploadUuid: randomUUID(),
        sizeBytes: body.length, mimeType: "text/plain", originalName: "evidencia-sintetica.txt",
        etag: index === 0 ? null : "fixture", ...(index === 2 ? { legacySource: "control_horario" } : {}),
      })) });

      async function candidates(now: Date) {
        const result = await client.send(new ListObjectsV2Command({ Bucket: "fixture", Prefix: prefix }));
        const referenced = await db.workLogAttachment.findMany({ where: { objectKey: { startsWith: prefix } }, select: { objectKey: true } });
        const protectedKeys = new Set(referenced.map(x => x.objectKey));
        return (result.Contents ?? []).flatMap(object =>
          object.Key?.startsWith(prefix) && object.LastModified &&
          now.getTime() - object.LastModified.getTime() >= 24 * 3600_000 && !protectedKeys.has(object.Key)
            ? [object.Key] : []);
      }

      expect(await candidates(new Date())).toEqual([]);
      const clockAfterGrace = new Date(Date.now() + 25 * 3600_000);
      const dryRun = await candidates(clockAfterGrace);
      expect(dryRun).toEqual([orphan]);
      expect(await getR2ObjectBytes(orphan, 100)).toEqual(body);
      // Re-read references immediately before applying this fixture-only plan.
      const eligible = await candidates(clockAfterGrace);
      await deleteR2Objects(dryRun.filter(key => eligible.includes(key)));
      await expect(headR2Object(orphan)).rejects.toThrow();
      expect(await candidates(clockAfterGrace)).toEqual([]);
      for (const key of [inProgress, confirmed, historical]) expect(await getR2ObjectBytes(key, 100)).toEqual(body);

      const signingDate = new Date(Date.now() - 5 * 60_000);
      const url = await getSignedUrl(client, new GetObjectCommand({ Bucket: "fixture", Key: confirmed }), { signingDate, expiresIn: 60 });
      const response = await fetch(url, { redirect: "error" });
      await response.arrayBuffer();
      console.info("S3Mock expired presign HTTP status", response.status);
      const issued = new Date("2026-12-03T00:00:00Z");
      const lease = createEmailAttachmentCapability(journey.id, "fixture-attachment", issued);
      const capability = { workLogId: journey.id, attachmentId: "fixture-attachment", expiresAt: String(lease.expiresAt), token: lease.token };
      expect(verifyEmailAttachmentCapability(capability, issued)).toBe(true);
      expect(verifyEmailAttachmentCapability(capability, new Date(lease.expiresAt * 1000))).toBe(false);
    } finally {
      await db.workLogAttachment.deleteMany({ where: { objectKey: { in: [inProgress, confirmed, historical] } } });
      await deleteR2Objects(keys);
      client.destroy();
    }
  }, 20_000);
});
