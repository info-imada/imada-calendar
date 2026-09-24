import "server-only";

import { AccessStatus } from "@prisma/client";
import { getServerSession, type NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";

import { getAccessDecision } from "@/lib/access-policy";
import { assertLoginAllowed, recordLoginAttempt } from "@/lib/login-attempts";
import { verifyPassword } from "@/lib/password";
import { getPrisma } from "@/lib/prisma";
import { credentialsInputSchema } from "@/lib/validations/authentication";

async function findAuthorizedUser(email: string) {
  return getPrisma().user.findUnique({
    where: { email },
    include: { credential: true, legacyIdentity: true, roleAssignments: { select: { id: true } } },
  });
}

function hasActiveAccess(user: Awaited<ReturnType<typeof findAuthorizedUser>>): boolean {
  return Boolean(
    user
    && user.accessStatus === AccessStatus.ACTIVE
    && (user.roleAssignments.length > 0 || user.legacyIdentity),
  );
}

function canEstablishCredentialsSession(
  user: Awaited<ReturnType<typeof findAuthorizedUser>>,
): boolean {
  if (!user) return false;
  if (user.accessStatus === AccessStatus.PENDING) return true;
  return hasActiveAccess(user);
}

type AuthenticationStateUser = {
  email: string | null;
  accessStatus: AccessStatus;
  credential: { mustChangePassword: boolean } | null;
  roleAssignments: { id: string }[];
  legacyIdentity?: { id: string } | null;
};

export function buildAuthenticationState(
  user: AuthenticationStateUser,
  fallbackEmail: string,
) {
  return {
    accessDecision: getAccessDecision(
      user.accessStatus,
      user.roleAssignments.length > 0 || Boolean(user.legacyIdentity),
    ),
    email: user.email ?? fallbackEmail,
    mustChangePassword: user.credential?.mustChangePassword ?? false,
  };
}

export function createAuthOptions(): NextAuthOptions {
  const secret = process.env.NEXTAUTH_SECRET;

  return {
    secret: secret ?? "local-development-secret-not-for-production",
    session: { strategy: "jwt" },
    pages: { signIn: "/login" },
    providers: [
      CredentialsProvider({
        name: "Credenciales",
        credentials: {
          email: { label: "Correo electrónico", type: "email" },
          password: { label: "Contraseña", type: "password" },
        },
        async authorize(credentials) {
          const parsedCredentials = credentialsInputSchema.safeParse(credentials);
          if (!parsedCredentials.success) return null;

          const { email, password } = parsedCredentials.data;
          const lockout = await assertLoginAllowed(email);
          if (lockout.locked) return null;

          const user = await findAuthorizedUser(email);
          const validPassword = Boolean(user?.credential && await verifyPassword(user.credential.passwordHash, password));

          if (
            !validPassword ||
            !canEstablishCredentialsSession(user) ||
            !user?.credential
          ) {
            await recordLoginAttempt(email, false);
            return null;
          }

          await recordLoginAttempt(email, true);
          return {
            id: user.id,
            email: user.email,
            name: user.name,
            image: user.image,
            mustChangePassword: user.credential.mustChangePassword,
          };
        },
      }),
    ],
    callbacks: {
      async jwt({ token, user }) {
        if (user) token.sub = user.id;

        const email = user?.email ?? token.email;
        const databaseUser = email ? await findAuthorizedUser(email) : null;
        token.mustChangePassword = databaseUser?.credential?.mustChangePassword ?? false;
        token.accessDecision = databaseUser
          ? getAccessDecision(
              databaseUser.accessStatus,
              databaseUser.roleAssignments.length > 0 || Boolean(databaseUser.legacyIdentity),
            )
          : "DENIED";
        return token;
      },
      async session({ session, token }) {
        if (session.user) {
          session.user.id = token.sub ?? "";
          session.user.mustChangePassword = Boolean(token.mustChangePassword);
          session.user.accessDecision = token.accessDecision ?? "DENIED";
        }
        return session;
      },
    },
  };
}

export async function getCurrentUser() {
  const session = await getServerSession(createAuthOptions());
  if (!session?.user?.email) return null;

  const user = await findAuthorizedUser(session.user.email);
  return hasActiveAccess(user) ? user : null;
}

export async function getAuthenticationState() {
  const session = await getServerSession(createAuthOptions());
  if (!session?.user?.email) return null;

  const databaseUser = await findAuthorizedUser(session.user.email);
  if (!databaseUser) {
    return {
      accessDecision: "DENIED" as const,
      email: session.user.email,
      mustChangePassword: false,
    };
  }

  return buildAuthenticationState(databaseUser, session.user.email);
}
