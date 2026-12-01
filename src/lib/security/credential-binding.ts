import "server-only";

import { createHmac } from "node:crypto";

export function nativeCredentialVersion(userId: string, email: string, passwordHash: string, secret: string) {
  if (!secret.trim()) throw new Error("NEXTAUTH_SECRET_REQUIRED");
  return createHmac("sha256", secret)
    .update(JSON.stringify(["native-credential-v2", userId, email, passwordHash]))
    .digest("hex");
}

export function nativeSessionBinding(userId: string, email: string, passwordHash: string, secret: string) {
  return `native-v2:${nativeCredentialVersion(userId, email, passwordHash, secret)}`;
}

export function isNativeSessionBinding(binding: unknown): binding is string {
  return typeof binding === "string" && /^native-v2:[a-f0-9]{64}$/.test(binding);
}
