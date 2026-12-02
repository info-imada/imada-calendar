// Calendar renders several read-only workspaces with bounded Promise.all
// branches. Eight connections cover the observed route concurrency while
// remaining below the provider's per-user limit when direct pools are shared.
const DEFAULT_CONNECTION_LIMIT = 8;
const DEFAULT_MINIMUM_IDLE = 0;

function parsePoolNumber(
  value: string | undefined,
  fallback: number,
  name: string,
  minimum: number,
) {
  if (value === undefined || value.trim() === "") return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < minimum || parsed > 32) {
    throw new Error(`${name} must be an integer between ${minimum} and 32.`);
  }
  return parsed;
}

export function getCalendarMariaDbPoolConfig(
  values: Record<string, string | undefined> = process.env,
) {
  const connectionLimit = parsePoolNumber(
    values.CALENDAR_MARIADB_POOL_LIMIT,
    DEFAULT_CONNECTION_LIMIT,
    "CALENDAR_MARIADB_POOL_LIMIT",
    1,
  );
  const minimumIdle = parsePoolNumber(
    values.CALENDAR_MARIADB_POOL_MINIMUM_IDLE,
    DEFAULT_MINIMUM_IDLE,
    "CALENDAR_MARIADB_POOL_MINIMUM_IDLE",
    0,
  );
  if (minimumIdle > connectionLimit) {
    throw new Error("CALENDAR_MARIADB_POOL_MINIMUM_IDLE cannot exceed CALENDAR_MARIADB_POOL_LIMIT.");
  }
  return { connectionLimit, minimumIdle };
}

/** The mariadb driver requires the mariadb:// URL scheme. */
export function normalizeCalendarMariaDbConnectionUrl(value: string) {
  return value.replace(/^mysql:/i, "mariadb:");
}

export function withCalendarMariaDbPoolOptions(
  connectionUrl: string,
  values: Record<string, string | undefined> = process.env,
) {
  const url = new URL(normalizeCalendarMariaDbConnectionUrl(connectionUrl));
  const { connectionLimit, minimumIdle } = getCalendarMariaDbPoolConfig(values);
  url.searchParams.set("timezone", "+00:00");
  url.searchParams.set("connectionLimit", String(connectionLimit));
  url.searchParams.set("minimumIdle", String(minimumIdle));
  return url.toString();
}
