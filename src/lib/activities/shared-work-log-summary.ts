import {
  readLegacyWorkLogSummaries,
  type LegacyWorkLogSummary,
} from "@/lib/legacy-control-horario/reader";

type SummaryReader = (ids: string[]) => Promise<Map<string, LegacyWorkLogSummary>>;

/** A read failure must not hide activities or reopen an existing shared link. */
export async function loadSharedWorkLogSummaries(
  ids: string[],
  reader: SummaryReader = readLegacyWorkLogSummaries,
): Promise<Map<string, LegacyWorkLogSummary>> {
  if (!ids.length) return new Map();

  try {
    return await reader(ids);
  } catch (error) {
    console.error("Calendar shared work-log summary unavailable", {
      count: ids.length,
      errorType: error instanceof Error ? error.name : typeof error,
    });
    return new Map();
  }
}
