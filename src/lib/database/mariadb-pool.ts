import "server-only";

import { createPool, type Pool } from "mariadb";

import {
  normalizeCalendarMariaDbConnectionUrl,
  withCalendarMariaDbPoolOptions,
} from "@/lib/database/mariadb-pool-config";

type MariaDbPoolRegistry = Map<string, Pool>;

const globalForMariaDb = globalThis as typeof globalThis & {
  calendarMariaDbPools?: MariaDbPoolRegistry;
};

const mariaDbPools = globalForMariaDb.calendarMariaDbPools ??= new Map();

function getPoolKey(
  connectionUrl: string,
  values: Record<string, string | undefined> = process.env,
) {
  return withCalendarMariaDbPoolOptions(normalizeCalendarMariaDbConnectionUrl(connectionUrl), values);
}

/**
 * Returns one physical MariaDB pool per normalized DSN in this Node process.
 * Prisma's MariaDB adapter owns a separate internal pool; direct SQL callers
 * (legacy reader and Control Horario adapter) must share this registry.
 */
export function getCalendarMariaDbPool(
  connectionUrl: string,
  values: Record<string, string | undefined> = process.env,
) {
  const poolKey = getPoolKey(connectionUrl, values);
  const existing = mariaDbPools.get(poolKey);
  if (existing) return existing;

  const pool = createPool(poolKey);
  mariaDbPools.set(poolKey, pool);
  return pool;
}

/** Test-only lifecycle hook; production callers never close shared pools per request. */
export async function closeCalendarMariaDbPoolForTests(
  connectionUrl: string,
  values: Record<string, string | undefined> = process.env,
) {
  const poolKey = getPoolKey(connectionUrl, values);
  const pool = mariaDbPools.get(poolKey);
  if (!pool) return;

  mariaDbPools.delete(poolKey);
  await pool.end();
}
