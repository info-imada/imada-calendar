import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "@prisma/client";

const url = process.env.CALENDAR_CLASSIFICATION_DATABASE_URL;
if (!url) throw new Error("CALENDAR_CLASSIFICATION_DATABASE_URL_REQUIRED");
const database = new URL(url).pathname.slice(1);
if (!database) throw new Error("DATABASE_NAME_REQUIRED");
const prisma = new PrismaClient({ adapter: new PrismaMariaDb(url) });

type Row = {
  id: string; email: string | null; accessStatus: string;
  hasCalendarCredential: number; legacyUserId: string | null; legacySource: string | null;
  nativeCreationAuditId: string | null; hasHistoricalAudit: number; globalAdmin: number;
  credentialAuthority?: string;
};

async function main() {
  const [schema] = await prisma.$queryRaw<{ selected: string }[]>`SELECT DATABASE() AS selected`;
  if (schema?.selected !== database) throw new Error("DATABASE_TARGET_MISMATCH");
  const [column] = await prisma.$queryRaw<{ present: bigint }[]>`
    SELECT COUNT(*) AS present FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'calendar_users' AND COLUMN_NAME = 'credentialAuthority'
  `;
  const authorityColumn = Number(column?.present) === 1 ? ", u.credentialAuthority" : "";
  let cursor = "";
  do {
    const rows = await prisma.$queryRawUnsafe<Row[]>(`
      SELECT u.id, u.email, u.accessStatus${authorityColumn},
        EXISTS(SELECT 1 FROM calendar_user_credentials c WHERE c.userId = u.id) AS hasCalendarCredential,
        i.legacyUserId, i.source AS legacySource,
        (SELECT a.id FROM calendar_audit_logs a WHERE a.entityType = 'User' AND a.entityId = u.id
          AND a.action = 'CREATE_MANAGED_USER' ORDER BY a.createdAt ASC LIMIT 1) AS nativeCreationAuditId,
        EXISTS(SELECT 1 FROM calendar_audit_logs a WHERE a.entityId = u.id AND a.action IN
          ('ACTIVATE_LEGACY_ACCOUNT','LINK_HISTORICAL_IDENTITY','REASSIGN_HISTORICAL_IDENTITY','UNLINK_HISTORICAL_IDENTITY')) AS hasHistoricalAudit,
        EXISTS(SELECT 1 FROM calendar_user_role_assignments r
          JOIN calendar_roles cr ON cr.id = r.roleId
          WHERE r.userId = u.id AND r.scopeType = 'GLOBAL' AND cr.key = 'ADMIN') AS globalAdmin
      FROM calendar_users u LEFT JOIN calendar_legacy_identities i ON i.userId = u.id
      WHERE u.id > ? ORDER BY u.id LIMIT 200`, cursor);
    for (const row of rows) {
      const classification = row.legacyUserId ? "LINKED_HISTORICAL"
        : Number(row.hasHistoricalAudit) ? "HISTORICAL_EVIDENCE_WITHOUT_LINK"
        : row.nativeCreationAuditId && Number(row.hasCalendarCredential) ? "AUDITED_NATIVE_CANDIDATE"
        : Number(row.globalAdmin) && Number(row.hasCalendarCredential) ? "BOOTSTRAP_REVIEW_REQUIRED"
        : "AMBIGUOUS";
      // Never print password hashes, token digests, or role permissions.
      process.stdout.write(`${JSON.stringify({ id: row.id, email: row.email, accessStatus: row.accessStatus,
        credentialAuthority: row.credentialAuthority ?? null, hasCalendarCredential: Boolean(row.hasCalendarCredential),
        legacyUserId: row.legacyUserId, nativeCreationAuditId: row.nativeCreationAuditId,
        hasHistoricalAudit: Boolean(row.hasHistoricalAudit), globalAdmin: Boolean(row.globalAdmin), classification })}\n`);
    }
    cursor = rows.at(-1)?.id ?? "";
    if (rows.length < 200) break;
  } while (true);
}

main().finally(() => prisma.$disconnect());
