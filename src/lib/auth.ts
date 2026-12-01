import "server-only";

import { cache } from "react";
import { AccessStatus } from "@prisma/client";
import { getServerSession, type NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";

import { getAccessDecision } from "@/lib/access-policy";
import { assertLoginAllowed, recordLoginAttempt } from "@/lib/login-attempts";
import { resolveLegacyAuthentication } from "@/lib/legacy-control-horario/credentials";
import { verifyPassword } from "@/lib/password";
import { hasImadaCredentialAuthority } from "@/lib/credential-authority/policy";
import { getPrisma } from "@/lib/prisma";
import { isNativeSessionBinding, nativeSessionBinding } from "@/lib/security/credential-binding";
import { credentialsInputSchema } from "@/lib/validations/authentication";

async function findAuthorizedUser(where: { email: string } | { id: string }) {
  return getPrisma().user.findUnique({
    where,
    include: { credential: true, legacyIdentity: true, roleAssignments: { select: { id: true } } },
  }).catch((error: unknown) => {
    const code = typeof error === "object" && error !== null && "code" in error ? error.code : null;
    if (code === "P2022" || code === "P2021") {
      console.error("AUTHENTICATION_SCHEMA_UNAVAILABLE", {
        action: "Verify Calendar migrations before serving authentication",
        migration: "20261126120000_credential_authority_and_recovery",
      });
      throw new Error("AUTHENTICATION_SCHEMA_UNAVAILABLE");
    }
    throw error;
  });
}

function hasActiveAccess(user: Awaited<ReturnType<typeof findAuthorizedUser>>): boolean {
  return Boolean(
    user
    && user.accessStatus === AccessStatus.ACTIVE
    && (user.roleAssignments.length > 0 || (user.credentialAuthority === "CONTROL_HORARIO" && user.legacyIdentity)),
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
  credentialAuthority?: string;
};

export function buildAuthenticationState(
  user: AuthenticationStateUser,
  fallbackEmail: string,
) {
  return {
    accessDecision: getAccessDecision(
      user.accessStatus,
      user.roleAssignments.length > 0 || (user.credentialAuthority !== "IMADA_MIGRATED" && Boolean(user.legacyIdentity)),
    ),
    email: user.email ?? fallbackEmail,
    mustChangePassword: user.credential?.mustChangePassword ?? false,
  };
}

const findSessionUser = cache((id: string) => findAuthorizedUser({ id }));

export function createAuthOptions(): NextAuthOptions {
  const secret = process.env.NEXTAUTH_SECRET?.trim();
  if (!secret || (process.env.NODE_ENV !== "development" && secret === "local-development-secret-not-for-production")) {
    throw new Error("NEXTAUTH_SECRET_REQUIRED");
  }

  return {
    secret,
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
          const parsed = credentialsInputSchema.safeParse(credentials);
          if (!parsed.success) return null;
          const { email, password } = parsed.data;
          if ((await assertLoginAllowed(email)).locked) return null;

          const user = await findAuthorizedUser({ email });
          const legacy = user?.credentialAuthority === "CONTROL_HORARIO" && user.legacyIdentity && canEstablishCredentialsSession(user)
            ? await resolveLegacyAuthentication(user.legacyIdentity, secret, password)
            : null;
          const valid = user && canEstablishCredentialsSession(user) && (user.credentialAuthority === "CONTROL_HORARIO"
            ? Boolean(legacy)
            : hasImadaCredentialAuthority(user) &&
              Boolean(user.credential && await verifyPassword(user.credential.passwordHash, password)));

          await recordLoginAttempt(email, Boolean(valid));
          if (!user || !valid) return null;
          return {
            id: user.id,
            email: user.email,
            name: user.name,
            image: user.image,
            mustChangePassword: legacy?.mustChangePassword ?? user.credential?.mustChangePassword ?? false,
            credentialBinding: legacy?.binding ?? nativeSessionBinding(user.id, user.email ?? "", user.credential!.passwordHash, secret),
          };
        },
      }),
    ],
    callbacks: {
      async jwt({ token, user }) {
        if (user) {
          token.sub = user.id;
          token.credentialBinding = user.credentialBinding;
        }
        token.accessDecision = "DENIED";
        token.mustChangePassword = false;
        const account = token.sub && token.credentialBinding ? await findSessionUser(token.sub) : null;
        if (!account || account.accessStatus === AccessStatus.SUSPENDED) return token;

        const legacy = account.credentialAuthority === "CONTROL_HORARIO" && account.legacyIdentity
          ? await resolveLegacyAuthentication(account.legacyIdentity, secret)
          : null;
        const binding = account.credentialAuthority === "CONTROL_HORARIO" ? legacy?.binding
          : hasImadaCredentialAuthority(account) && account.credential
            ? nativeSessionBinding(account.id, account.email ?? "", account.credential.passwordHash, secret) : null;
        if (!binding || binding !== token.credentialBinding) return token;

        token.email = account.email;
        token.mustChangePassword = legacy?.mustChangePassword ?? account.credential?.mustChangePassword ?? false;
        token.accessDecision = buildAuthenticationState(account, account.email ?? "").accessDecision;
        return token;
      },
      async session({ session, token }) {
        if (session.user) {
          session.user.id = token.sub ?? "";
          session.user.mustChangePassword = Boolean(token.mustChangePassword);
          session.user.accessDecision = token.accessDecision ?? "DENIED";
          session.user.passwordManagedExternally = Boolean(token.credentialBinding && !isNativeSessionBinding(token.credentialBinding));
        }
        return session;
      },
    },
  };
}

const getValidatedSession = cache(() => getServerSession(createAuthOptions()));

export async function getCurrentUser({ allowPasswordChange = false } = {}) {
  const session = await getValidatedSession();
  if (!session?.user?.id || session.user.accessDecision !== "ACTIVE") return null;
  if (session.user.mustChangePassword && !allowPasswordChange) return null;
  const user = await findSessionUser(session.user.id);
  return hasActiveAccess(user) ? user : null;
}

export async function getAuthenticationState() {
  const session = await getValidatedSession();
  if (!session?.user?.id) return null;
  return {
    accessDecision: session.user.accessDecision,
    email: session.user.email ?? "",
    mustChangePassword: session.user.mustChangePassword,
    passwordManagedExternally: session.user.passwordManagedExternally,
  };
}
