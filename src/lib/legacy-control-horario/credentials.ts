import "server-only";

import { createHmac } from "node:crypto";
import bcrypt from "bcryptjs";
import {
  CONTROL_HORARIO_SOURCE,
  normalizeLegacyPasswordHash,
  readLegacyCredentialById,
} from "./reader";

type Identity = { id?: string; source: string; legacyUserId: string };

// Accept the documented bcrypt family and cap the cost of a corrupted row.
export async function verifyLegacyPassword(hash: string | null, password: string) {
  if (!hash || !/^\$2[by]\$(0[4-9]|1[0-4])\$[./A-Za-z0-9]{53}$/.test(hash) || password.includes("\0")) {
    return false;
  }
  return bcrypt.compare(password, normalizeLegacyPasswordHash(hash));
}

export async function resolveLegacyAuthentication(identity: Identity, secret: string, password?: string) {
  if (identity.source !== CONTROL_HORARIO_SOURCE) return null;

  try {
    const credential = await readLegacyCredentialById(identity.legacyUserId);
    if (!credential?.password || (password !== undefined && !await verifyLegacyPassword(credential.password, password))) {
      return null;
    }

    return {
      mustChangePassword: credential.mustChangePassword,
      binding: createHmac("sha256", secret)
        .update(JSON.stringify(["legacy-session-v2", identity.id, identity.source, identity.legacyUserId, credential.password]))
        .digest("base64url"),
    };
  } catch {
    console.error("Unable to validate the linked account");
    return null;
  }
}
