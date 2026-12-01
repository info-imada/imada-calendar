import { NextResponse } from "next/server";

import { getCurrentUser } from "@/lib/auth";
import { getNotificationInbox } from "@/lib/notifications/in-app-notifications";
import { getPrisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const url = new URL(request.url);
  const requestedLimit = Number(url.searchParams.get("limit") ?? "8");
  const page = Number(url.searchParams.get("page") ?? "1");
  if (!Number.isSafeInteger(page) || page < 1 || page > 1000) return NextResponse.json({ error: "INVALID_PAGE" }, { status: 400 });
  if (url.searchParams.get("mode") === "count") {
    const unreadCount = await getPrisma().notification.count({ where: { userId: user.id, readAt: null } });
    return NextResponse.json({ unreadCount });
  }
  const inbox = await getNotificationInbox(
    getPrisma(),
    user.id,
    Number.isSafeInteger(requestedLimit) ? requestedLimit : 8,
    page,
  );
  return NextResponse.json(inbox);
}
