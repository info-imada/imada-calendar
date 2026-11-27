import { withAuth } from "next-auth/middleware";

export default withAuth(
  {
    secret: process.env.NEXTAUTH_SECRET?.trim(),
    pages: { signIn: "/login" },
    callbacks: { authorized: ({ token }) => Boolean(token) },
  },
);

export const config = {
  matcher: ["/((?!api/auth|api/health|api/jobs/notifications$|api/email/work-logs/|login|recover-password|access-pending|change-password|_next|favicon.ico|.*\\.[^/]+$).*)"],
};
