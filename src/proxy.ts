import { withAuth } from "next-auth/middleware";
import { getToken } from "next-auth/jwt";

export default withAuth(
  {
    secret: process.env.NEXTAUTH_SECRET?.trim(),
    pages: { signIn: "/login" },
    callbacks: {
      authorized: async ({ req, token }) => {
        if (!token && req.cookies.has("__Secure-next-auth.session-token")) {
          const secret = process.env.NEXTAUTH_SECRET?.trim();
          const [raw, decoded] = await Promise.all([
            getToken({ req, secret, secureCookie: true, raw: true }),
            getToken({ req, secret, secureCookie: true }),
          ]);
          console.error("AUTH_PROXY_SESSION_REJECTED", {
            secretConfigured: Boolean(secret),
            rawCookieReadable: Boolean(raw),
            tokenDecoded: Boolean(decoded),
          });
        }
        return Boolean(token);
      },
    },
  },
);

export const config = {
  matcher: ["/((?!api/auth|api/health|api/jobs/notifications$|api/email/work-logs/|login|recover-password|access-pending|change-password|_next|favicon.ico|.*\\.[^/]+$).*)"],
};
