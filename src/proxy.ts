import { withAuth, type NextRequestWithAuth } from "next-auth/middleware";
import type { NextFetchEvent } from "next/server";

const secureSessionCookie = "__Secure-next-auth.session-token";
const sessionCookie = "next-auth.session-token";

export default function proxy(req: NextRequestWithAuth, event: NextFetchEvent) {
  const hasSecureSessionCookie = req.cookies
    .getAll()
    .some(
      ({ name }) =>
        name === secureSessionCookie ||
        name.startsWith(`${secureSessionCookie}.`),
    );

  return withAuth({
    secret: process.env.NEXTAUTH_SECRET?.trim(),
    cookies: {
      sessionToken: {
        name: hasSecureSessionCookie ? secureSessionCookie : sessionCookie,
      },
    },
    pages: { signIn: "/login" },
    callbacks: {
      authorized: ({ token }) => Boolean(token),
    },
  })(req, event);
}

export const config = {
  matcher: [
    "/((?!api/auth|api/health|api/jobs/notifications$|api/email/work-logs/|login|recover-password|access-pending|change-password|_next|favicon.ico|.*\\.[^/]+$).*)",
  ],
};
