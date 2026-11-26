import NextAuth from "next-auth";

import { createAuthOptions } from "@/lib/auth";

export const runtime = "nodejs";

function handler(
  request: Request,
  context: { params: Promise<{ nextauth: string[] }> },
) {
  return NextAuth(createAuthOptions())(request, context);
}

export { handler as GET, handler as POST };
