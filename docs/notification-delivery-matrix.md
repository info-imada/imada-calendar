# Matriz de entrega de notificaciones

`calendar_notifications` es la fuente de verdad de la bandeja in-app. `calendar_email_notifications` es el outbox durable del correo. Ambos canales comparten eventos de dominio, pero no necesariamente la misma audiencia. Cada destinatario de la bandeja se filtra en servidor por `userId`; `readAt` representa el estado leído.

| Evento | Email | In-app | Audiencia email | Audiencia in-app | Dedupe |
| --- | --- | --- | --- | --- | --- |
| Actividad creada | Sí | Sí | Responsable; administradores efectivos en CC | Responsable, excepto si es el actor | `eventId:ACTIVITY_CREATED` |
| Actividad actualizada / estado / cancelación | Sí | Sí | Responsable; creador si aporta contexto; administradores efectivos en CC | Responsable y creador, excluyendo actor | `eventId:<kind>` |
| Reasignación | Sí | Sí | Nuevo responsable; administradores efectivos en CC | Nuevo y anterior responsable, excluyendo actor | `eventId:ACTIVITY_REASSIGNED` |
| Comentario | Sí | Sí | Usuarios afectados según responsable/creador y alcance | Responsable y creador, excluyendo actor | `eventId:ACTIVITY_COMMENTED` |
| Recordatorio | Sí | Sí | Responsable | Responsable | `eventId:ACTIVITY_REMINDER` |
| Jornada iniciada | No | Sí | — | Creador de la actividad, excluyendo técnico actor | `eventId:WORK_LOG_STARTED:<userId>` |
| Borrador / guardar progreso | No | No | — | —; queda `AuditLog` | — |
| Jornada completada | Sí, con PDF obligatorio | Sí | Técnico; administradores efectivos en CC | Técnico y creador de actividad si no es el actor | `eventId:WORK_LOG_COMPLETED:<userId>` |
| Jornada cancelada | No | Sí | — | Creador de la actividad, excluyendo actor | `eventId:WORK_LOG_CANCELLED:<userId>` |
| Corrección administrativa | Sí | Sí | Técnico afectado | Técnico afectado, excluyendo administrador actor | `eventId:WORK_LOG_ADMIN_UPDATED:<userId>` |
| Bienvenida, contraseña, rol o acceso | Sí | Sí cuando la cuenta puede iniciar sesión | Usuario afectado; supervisores cuando aplica | Usuario afectado | `eventId:<kind>:<userId>` |

## Reglas de seguridad y entrega

- `dedupeRecipients()` normaliza correos, elimina valores inválidos y garantiza que un destinatario en **Para** no aparezca en **CC**.
- `E2E_EMAIL_RECIPIENT_OVERRIDE`, si está configurado en servidor, se aplica en el límite final de `sendEmail()`: fuerza `to` a la única dirección configurada y vacía `cc`/`bcc`, incluso durante reintentos o correos directos.
- El correo de finalización no se envía si el PDF no puede generarse; el outbox queda en `FAILED` para reintento.
- Los adjuntos visuales usan enlaces de capacidad renovables. Los vídeos y documentos no se descargan ni se incrustan durante la generación de correo/PDF.
- La presentación usa los helpers centrales de fecha, duración, cliente y estado; no expone enums internos ni etiquetas de implementación.
