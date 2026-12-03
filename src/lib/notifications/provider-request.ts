import "server-only";

import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

const snapshotVersion = 1;
const maximumRequestBytes = 8 * 1024 * 1024;

type FrozenEmailRequest = {
  body: string;
  transportIdentity: string;
  to: string[];
  cc: string[];
};

function snapshotKey() {
  const secret = process.env.NEXTAUTH_SECRET?.trim();
  if (!secret) throw new Error("EMAIL_OUTBOX_ENCRYPTION_KEY_UNAVAILABLE");
  return Buffer.from(hkdfSync("sha256", secret, "IMADA", "email-outbox-request-v1", 32));
}

export function sealProviderRequest(id: string, request: FrozenEmailRequest) {
  const payload = Buffer.from(JSON.stringify(request));
  if (payload.length > maximumRequestBytes) throw new Error("EMAIL_PROVIDER_REQUEST_TOO_LARGE");
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", snapshotKey(), nonce);
  cipher.setAAD(Buffer.from(`calendar-email:${snapshotVersion}:${id}`));
  const ciphertext = Buffer.concat([cipher.update(payload), cipher.final()]);
  return Buffer.concat([Buffer.from([snapshotVersion]), nonce, cipher.getAuthTag(), ciphertext]);
}

export function openProviderRequest(id: string, snapshot: Uint8Array): FrozenEmailRequest {
  if (snapshot[0] !== snapshotVersion || snapshot.length <= 29) throw new Error("EMAIL_PROVIDER_SNAPSHOT_INVALID");
  const decipher = createDecipheriv("aes-256-gcm", snapshotKey(), snapshot.subarray(1, 13));
  decipher.setAAD(Buffer.from(`calendar-email:${snapshotVersion}:${id}`));
  decipher.setAuthTag(snapshot.subarray(13, 29));
  const plaintext = Buffer.concat([decipher.update(snapshot.subarray(29)), decipher.final()]);
  return JSON.parse(plaintext.toString());
}
