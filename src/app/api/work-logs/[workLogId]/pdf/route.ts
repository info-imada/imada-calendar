import { getCurrentUser } from "@/lib/auth";
import { buildWorkLogPdf } from "@/lib/work-logs/pdf";
import { getWorkLogHistoryModel } from "@/lib/work-logs/read-model";

export async function GET(request: Request, { params }: { params: Promise<{ workLogId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ errorCode: "UNAUTHORIZED" }, { status: 401 });

  const { workLogId } = await params;
  const source = new URL(request.url).searchParams.get("source");
  const isShared = source === "CONTROL_HORARIO" && /^[1-9]\d{0,19}$/.test(workLogId)
    && (workLogId.length < 20 || workLogId <= "18446744073709551615");
  const isCalendar = source === "CALENDAR" && /^c[a-z0-9]{1,40}$/.test(workLogId);
  if (!isShared && !isCalendar) return Response.json({ errorCode: "NOT_FOUND" }, { status: 404 });

  const history = await getWorkLogHistoryModel(user.id, {}, {
    pageSize: 1,
    highlightedRecord: { source: isShared ? "CONTROL_HORARIO" : "CALENDAR", id: workLogId },
  });
  const workLog = history.highlightedItem;
  if (!workLog) return Response.json({ errorCode: "NOT_FOUND" }, { status: 404 });
  if (workLog.status !== "COMPLETED") return Response.json({ errorCode: "NOT_COMPLETED" }, { status: 409 });

  const appUrl = new URL(process.env.NEXTAUTH_URL ?? request.url);
  const attachments = workLog.attachments.map((item) => ({
    originalName: item.originalName,
    mimeType: item.mimeType,
    sizeBytes: item.sizeBytes,
    url: new URL(`/api/work-logs/${encodeURIComponent(workLogId)}/attachments/${encodeURIComponent(item.id)}?source=${source}`, appUrl.origin).href,
  }));
  const pdf = await buildWorkLogPdf(workLog, attachments);
  return new Response(Buffer.from(pdf), { headers: {
    "Content-Type": "application/pdf",
    "Content-Disposition": 'attachment; filename="registro-de-tarea.pdf"',
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  } });
}
