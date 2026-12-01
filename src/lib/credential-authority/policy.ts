import { CONTROL_HORARIO_SOURCE } from "@/lib/control-horario/types";

type CredentialAccount = {
  credentialAuthority: string;
  legacyIdentity: { source: string } | null;
};

/** The historical bridge remains a read key after a verified transfer. */
export function hasImadaCredentialAuthority(account: CredentialAccount) {
  return account.credentialAuthority === "NATIVE"
    ? !account.legacyIdentity
    : account.credentialAuthority === "IMADA_MIGRATED" &&
      account.legacyIdentity?.source === CONTROL_HORARIO_SOURCE;
}

export function hasControlHorarioCredentialAuthority(account: CredentialAccount) {
  return account.credentialAuthority === "CONTROL_HORARIO" && account.legacyIdentity?.source === CONTROL_HORARIO_SOURCE;
}

export function hasIndependentImadaCredential(account: CredentialAccount & {
  credential: { independentSince?: Date | null } | null;
}) {
  return Boolean(account.credential && (hasImadaCredentialAuthority(account) ||
    (hasControlHorarioCredentialAuthority(account) && account.credential.independentSince)));
}
