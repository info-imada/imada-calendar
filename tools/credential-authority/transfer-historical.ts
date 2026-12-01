import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "@prisma/client";
import { z } from "zod";

import { transferHistoricalAccount } from "../../src/lib/credential-authority/transfer";

const manifestSchema = z.object({
  schema: z.string().regex(/^[A-Za-z0-9_]+$/),
  userId: z.string().cuid(),
  expectedEmail: z.email(),
  legacyUserId: z.string().regex(/^\d{1,20}$/),
  retirementReference: z.string().trim().min(8).max(200),
  operator: z.string().trim().min(3).max(100),
  reviewer: z.string().trim().min(3).max(100),
}).strict();

async function main() {
  const { values } = parseArgs({ options: { manifest: { type: "string" }, sha256: { type: "string" }, apply: { type: "boolean" } } });
  if (!values.manifest || !values.sha256) throw new Error("MANIFEST_AND_DIGEST_REQUIRED");
  const bytes = readFileSync(values.manifest);
  if (createHash("sha256").update(bytes).digest("hex") !== values.sha256) throw new Error("MANIFEST_DIGEST_MISMATCH");
  const manifest = manifestSchema.parse(JSON.parse(bytes.toString("utf8")));
  if (manifest.operator.toLowerCase() === manifest.reviewer.toLowerCase()) throw new Error("SEPARATE_REVIEWER_REQUIRED");

  const url = process.env.CALENDAR_TRANSFER_DATABASE_URL;
  if (!url || new URL(url).pathname !== `/${manifest.schema}`) throw new Error("DATABASE_TARGET_MISMATCH");
  if (!values.apply) {
    process.stdout.write("Manifiesto validado. Sin conexión a base ni cambios de cuenta.\n");
    return;
  }
  if (process.env.CALENDAR_TRANSFER_APPLY !== "YES") throw new Error("EXPLICIT_APPLY_OPT_IN_REQUIRED");
  const prisma = new PrismaClient({ adapter: new PrismaMariaDb(url) });
  try {
    const [schema] = await prisma.$queryRaw<{ selected: string }[]>`SELECT DATABASE() AS selected`;
    if (schema?.selected !== manifest.schema) throw new Error("DATABASE_TARGET_MISMATCH");
    await prisma.$transaction((transaction) => transferHistoricalAccount(transaction, manifest), { timeout: 15_000 });
    process.stdout.write("Cuenta transferida. El usuario puede solicitar su enlace de recuperación en IMADA.\n");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error && /^[A-Z0-9_]+$/.test(error.message) ? error.message : "TRANSFER_FAILED";
  process.stderr.write(message + "\n");
  process.exitCode = 1;
});
