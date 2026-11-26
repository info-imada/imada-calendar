import { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: DefaultSession["user"] & {
      id: string;
      mustChangePassword: boolean;
      passwordManagedExternally?: boolean;
      accessDecision: "ACTIVE" | "PENDING" | "DENIED";
    };
  }

  interface User {
    credentialBinding?: string;
    mustChangePassword?: boolean;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    credentialBinding?: string;
    mustChangePassword?: boolean;
    accessDecision?: "ACTIVE" | "PENDING" | "DENIED";
  }
}
