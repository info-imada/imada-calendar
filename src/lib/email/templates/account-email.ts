import { buildBaseEmail, type EmailContent } from "@/lib/email/templates/base-email";
import type { AccountNotificationPayload } from "@/lib/notifications/types";
import { IMADA_BRAND } from "@/lib/brand/imada";

const accessStatusLabels: Record<string, string> = { ACTIVE: "Activo", PENDING: "Pendiente", SUSPENDED: "Suspendido" };

export function buildAccountEmail(
  payload: AccountNotificationPayload,
  appUrl: string,
  options?: { recoveryUrl: string },
): EmailContent {
  const loginUrl = new URL("/login", appUrl).toString();
  const variants = {
    USER_WELCOME: ["Bienvenido a Registro de Tarea IMADA", `Hola ${payload.user.name}, tu cuenta en Registro de Tarea IMADA está creada.`],
    PASSWORD_RESET: ["Elige una nueva contraseña", `Hola ${payload.user.name}, recibimos una solicitud para restablecer tu acceso.`],
    USER_ROLE_ASSIGNED: ["Acceso actualizado", `Se asignó un nuevo acceso a ${payload.user.name}.`],
    USER_ROLE_REVOKED: ["Acceso actualizado", `Se retiró un acceso de ${payload.user.name}.`],
    USER_ACCESS_STATUS_CHANGED: ["Estado de cuenta actualizado", `Cambió el estado de la cuenta de ${payload.user.name}.`],
  } as const;
  const [title, intro] = variants[payload.kind];
  const canAccess = payload.accessStatus !== "SUSPENDED";
  const base = buildBaseEmail({
    title,
    intro,
    details: [
      { label: "Correo", value: payload.user.email },
      { label: "Método de acceso", value: "Cuenta local" },
      { label: "Rol", value: payload.roleName },
      { label: "Alcance", value: payload.scopeLabel },
      { label: "Estado", value: payload.accessStatus ? (accessStatusLabels[payload.accessStatus] ?? payload.accessStatus) : undefined },
      { label: "Actualizado por", value: payload.actorName },
    ],
    actionLabel: canAccess ? options?.recoveryUrl ? "Elige tu contraseña" : "Acceder a Registro de Tarea IMADA" : undefined,
    actionUrl: canAccess ? options?.recoveryUrl ?? loginUrl : undefined,
    note: options?.recoveryUrl
      ? "Este enlace es de un solo uso y vence en 20 minutos. Si no lo solicitaste, puedes ignorar este correo. La activación de tu cuenta depende de su estado de acceso."
      : undefined,
    logoUrl: IMADA_BRAND.absoluteLogoUrl(appUrl),
  });
  return { subject: title, ...base };
}

export function buildPasswordRecoveryEmail(appUrl: string, recoveryUrl: string): EmailContent {
  const title = "Recupera tu acceso a Registro de Tarea IMADA";
  return { subject: title, ...buildBaseEmail({
    title,
    intro: "Abre este enlace para elegir una nueva contraseña.",
    details: [],
    actionLabel: "Elige tu contraseña",
    actionUrl: recoveryUrl,
    note: "Este enlace es de un solo uso y vence en 20 minutos. Si no lo solicitaste, ignora este correo.",
    logoUrl: IMADA_BRAND.absoluteLogoUrl(appUrl),
  }) };
}
