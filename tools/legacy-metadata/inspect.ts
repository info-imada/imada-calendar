import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "@prisma/client";

const url = process.env.LEGACY_METADATA_REPLICA_URL;
const expectedSchema = process.env.LEGACY_METADATA_REPLICA_SCHEMA;
if (!url || !expectedSchema || process.env.LEGACY_METADATA_REPLICA_CONFIRMED !== "YES") {
  throw new Error("EXPLICIT_AUTHORIZED_REPLICA_REQUIRED");
}
const target = new URL(url);
if (!/^mysql:/.test(target.protocol) || target.pathname !== `/${expectedSchema}`) {
  throw new Error("REPLICA_SCHEMA_MISMATCH");
}

const prisma = new PrismaClient({ adapter: new PrismaMariaDb(url) });
const tables = ["extratime", "approvals", "approval_types", "compensations"] as const;

async function main() {
  const [{ readOnly }] = await prisma.$queryRaw<{ readOnly: bigint | number }[]>`
    SELECT @@global.read_only AS readOnly
  `;
  if (Number(readOnly) !== 1) throw new Error("AUTHORIZED_READ_ONLY_REPLICA_REQUIRED");
  const [{ selected }] = await prisma.$queryRaw<{ selected: string }[]>`SELECT DATABASE() AS selected`;
  if (selected !== expectedSchema) throw new Error("REPLICA_SCHEMA_MISMATCH");
  // Only information_schema metadata is read. No application rows are selected.
  const columns = await prisma.$queryRaw<{
    TABLE_NAME: string; COLUMN_NAME: string; COLUMN_TYPE: string; IS_NULLABLE: string;
    COLUMN_KEY: string; EXTRA: string;
  }[]>`
    SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_KEY, EXTRA
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = ${expectedSchema}
      AND TABLE_NAME IN ('extratime', 'approvals', 'approval_types', 'compensations')
    ORDER BY TABLE_NAME, ORDINAL_POSITION
  `;
  const keys = await prisma.$queryRaw<{
    TABLE_NAME: string; CONSTRAINT_NAME: string; COLUMN_NAME: string;
    REFERENCED_TABLE_NAME: string | null; REFERENCED_COLUMN_NAME: string | null;
  }[]>`
    SELECT TABLE_NAME, CONSTRAINT_NAME, COLUMN_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME
    FROM information_schema.KEY_COLUMN_USAGE
    WHERE TABLE_SCHEMA = ${expectedSchema}
      AND TABLE_NAME IN ('extratime', 'approvals', 'approval_types', 'compensations')
    ORDER BY TABLE_NAME, CONSTRAINT_NAME, ORDINAL_POSITION
  `;
  const indexes = await prisma.$queryRaw<{
    TABLE_NAME: string; INDEX_NAME: string; NON_UNIQUE: bigint; COLUMN_NAME: string;
  }[]>`
    SELECT TABLE_NAME, INDEX_NAME, NON_UNIQUE, COLUMN_NAME
    FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = ${expectedSchema}
      AND TABLE_NAME IN ('extratime', 'approvals', 'approval_types', 'compensations')
    ORDER BY TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX
  `;
  process.stdout.write(JSON.stringify({ schema: selected, tables: tables.map((name) => ({
    name, columns: columns.filter((row) => row.TABLE_NAME === name),
    keys: keys.filter((row) => row.TABLE_NAME === name),
    indexes: indexes.filter((row) => row.TABLE_NAME === name).map((row) => ({
      ...row, NON_UNIQUE: Number(row.NON_UNIQUE),
    })),
  })) }, null, 2) + "\n");
}

main().finally(() => prisma.$disconnect());
