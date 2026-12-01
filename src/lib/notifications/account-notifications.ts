import "server-only";

import { type NotificationKind, type Prisma } from "@prisma/client";

import { buildRecoveryLink, getRecoveryEmailOrigin } from "@/lib/email/recovery-link";
import { sendEmail } from "@/lib/email/resend";
import { buildAccountEmail } from "@/lib/email/templates/account-email";
import { createInAppNotifications } from "@/lib/notifications/in-app-notifications";
import { composeEmailRecipients, notificationDedupeKey, resolveAccessSupervisors } from "@/lib/notifications/recipients";
import type { AccountNotificationPayload } from "@/lib/notifications/types";
import { issuePasswordRecovery } from "@/lib/security/password-recovery";

export async function sendEphemeralCredentialEmail(
  payload: AccountNotificationPayload & { temporaryPassword: string },
): Promise<"SENT" | "FAILED"> {
  try {
    const appUrl = getRecoveryEmailOrigin();
    const recovery = await issuePasswordRecovery(payload.user.email.trim().toLowerCase());
    if (!recovery) return "FAILED";
    // Keep the old call signature for managed-user actions. The supplied
    // temporary password is deliberately never rendered or persisted.
    const content = buildAccountEmail(payload, appUrl, { recoveryUrl: buildRecoveryLink(appUrl, recovery.token) });
    const result = await sendEmail({
      to: [recovery.email],
      cc: [],
      sensitive: true,
      ...content,
    });
    return result.success ? "SENT" : "FAILED";
  } catch {
    return "FAILED";
  }
}

export async function queueAccountNotification(
  transaction: Prisma.TransactionClient,
  input: {
    eventId: string;
    kind: AccountNotificationPayload["kind"];
    userId: string;
    actorId?: string | null;
    roleName?: string;
    scopeLabel?: string;
    accessStatus?: string;
    scope?: { countryId?: string | null; teamId?: string | null };
  },
) {
  const [user, actor, supervisors] = await Promise.all([
    transaction.user.findUnique({
      where: { id: input.userId },
      select: { id: true, email: true, name: true },
    }),
    input.actorId
      ? transaction.user.findUnique({ where: { id: input.actorId }, select: { name: true } })
      : null,
    resolveAccessSupervisors(transaction, input.scope),
  ]);
  if (!user?.email) return [];
  const recipients = composeEmailRecipients({
    directRecipients: [user],
    supervisors,
  });
  const payload: AccountNotificationPayload = {
    kind: input.kind,
    user: { id: user.id, email: user.email, name: user.name ?? user.email },
    actorName: actor?.name,
    roleName: input.roleName,
    scopeLabel: input.scopeLabel,
    accessStatus: input.accessStatus,
  };
  const row = await transaction.emailNotification.upsert({
    where: { dedupeKey: notificationDedupeKey(input.eventId, input.kind as NotificationKind) },
    update: {},
    create: {
      kind: input.kind as NotificationKind,
      entityType: "User",
      entityId: user.id,
      payload: JSON.parse(JSON.stringify(payload)) as Prisma.InputJsonValue,
      dedupeKey: notificationDedupeKey(input.eventId, input.kind as NotificationKind),
      toRecipients: recipients.to,
      ccRecipients: recipients.cc,
    },
    select: { id: true },
  });
  await createInAppNotifications(transaction, {
    eventId: input.eventId,
    kind: input.kind,
    entityType: "User",
    entityId: user.id,
    // Account notices are explicit confirmations for their affected user.
    actorId: null,
    recipients: [user.id],
    title: accountNotificationTitle(input.kind),
    body: accountNotificationBody(input.kind, input.roleName, input.accessStatus),
  });
  return [row.id];
}

function accountNotificationTitle(kind: AccountNotificationPayload["kind"]) {
  const titles: Record<AccountNotificationPayload["kind"], string> = {
    USER_WELCOME: "Bienvenido a Registro de Tarea IMADA",
    PASSWORD_RESET: "Contraseña restablecida",
    USER_ROLE_ASSIGNED: "Rol asignado",
    USER_ROLE_REVOKED: "Rol actualizado",
    USER_ACCESS_STATUS_CHANGED: "Acceso actualizado",
  };
  return titles[kind];
}

function accountNotificationBody(
  kind: AccountNotificationPayload["kind"],
  roleName?: string,
  accessStatus?: string,
) {
  if (kind === "USER_ROLE_ASSIGNED" && roleName) return `Se te asignó el rol ${roleName}.`;
  if (kind === "USER_ROLE_REVOKED" && roleName) return `Tu rol ${roleName} fue actualizado.`;
  if (kind === "USER_ACCESS_STATUS_CHANGED" && accessStatus) return "Tu estado de acceso fue actualizado.";
  if (kind === "PASSWORD_RESET") return "Tu contraseña fue restablecida. Inicia sesión con tus nuevas credenciales.";
  return "Tu cuenta está lista para usar Registro de Tarea IMADA.";
}
