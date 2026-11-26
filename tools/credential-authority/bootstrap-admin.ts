import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "@prisma/client";
import { z } from "zod";

import { classifyVerifiedNativeAccount } from "../../src/lib/credential-authority/reconcile";

const args = process.argv.slice(2);
const manifestPath = args[args.indexOf("--manifest") + 1];
const expectedDigest = args[args.indexOf("--sha256") + 1];
const apply = args.includes("--apply");
if (!manifestPath || !expectedDigest || !/^[0-9a-f]{64}$/.test(expectedDigest)) {
  throw new Error("MANIFEST_PATH_AND_SHA256_REQUIRED");
}
const bytes = readFileSync(manifestPath);
if (createHash("sha256").update(bytes).digest("hex") !== expectedDigest) {
  throw new Error("MANIFEST_DIGEST_MISMATCH");
}
const manifest = z.object({
  schema: z.string().min(1), userId: z.string().cuid(), expectedEmail: z.email(),
  reference: z.string().trim().min(8).max(200),
  operator: z.string().trim().min(3).max(100), reviewer: z.string().trim().min(3).max(100),
}).strict().parse(JSON.parse(bytes.toString("utf8")));
if (manifest.operator.toLowerCase() === manifest.reviewer.toLowerCase()) {
  throw new Error("SEPARATE_REVIEWER_REQUIRED");
}
const url = process.env.CALENDAR_CLASSIFICATION_DATABASE_URL;
if (!url || new URL(url).pathname !== `/${manifest.schema}`) throw new Error("DATABASE_TARGET_MISMATCH");
if (!apply) {
  process.stdout.write("DRY_RUN_MANIFEST_VALIDATED; no database writes or account classification performed\n");
  process.exit(0);
}
if (process.env.CALENDAR_CLASSIFICATION_APPLY !== "YES") throw new Error("EXPLICIT_APPLY_OPT_IN_REQUIRED");
const prisma = new PrismaClient({ adapter: new PrismaMariaDb(url) });

async function main() {
  const [schema] = await prisma.$queryRaw<{ selected: string }[]>`SELECT DATABASE() AS selected`;
  if (schema?.selected !== manifest.schema) throw new Error("DATABASE_TARGET_MISMATCH");
  await prisma.$transaction(async (tx) => {
    await classifyVerifiedNativeAccount(tx, {
      userId: manifest.userId, expectedEmail: manifest.expectedEmail.toLowerCase(), actorId: null,
      evidence: { kind: "BOOTSTRAP_ATTESTATION", reference: manifest.reference,
        operator: manifest.operator, reviewer: manifest.reviewer },
    });
  });
  process.stdout.write(`CLASSIFIED_ONE_SUSPENDED_ADMIN ${manifest.userId}\n`);
}

main().finally(() => prisma.$disconnect());
