import { NextResponse } from "next/server";

import { getCurrentUser } from "@/lib/auth";
import { getNotificationInbox } from "@/lib/notifications/in-app-notifications";
import { getPrisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const url = new URL(request.url);
  const requestedLimit = Number(url.searchParams.get("limit") ?? "8");
  const inbox = await getNotificationInbox(
    getPrisma(),
    user.id,
    Number.isFinite(requestedLimit) ? requestedLimit : 8,
  );
  if (url.searchParams.get("mode") === "count") {
    return NextResponse.json({ unreadCount: inbox.unreadCount });
  }
  return NextResponse.json(inbox);
}
