import { z } from "zod";

import { readCalendarPeriod } from "@/lib/activities/read-model";
import { getCurrentUser } from "@/lib/auth";

const periodSchema = z.object({ start: z.iso.datetime(), end: z.iso.datetime() });
const noStore = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const period = periodSchema.safeParse({ start: params.get("start"), end: params.get("end") });
  if (!period.success) return Response.json({ errorCode: "VALIDATION" }, { status: 400, headers: noStore });

  const start = new Date(period.data.start);
  const end = new Date(period.data.end);
  const duration = +end - +start;
  if (duration <= 0 || duration > 43 * 86_400_000) {
    return Response.json({ errorCode: "VALIDATION" }, { status: 400, headers: noStore });
  }

  const user = await getCurrentUser();
  if (!user) return Response.json({ errorCode: "UNAUTHORIZED" }, { status: 401, headers: noStore });
  return Response.json({ activities: await readCalendarPeriod(user.id, start, end) }, { headers: noStore });
}
