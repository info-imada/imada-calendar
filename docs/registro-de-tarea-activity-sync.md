# Registro de tarea y sincronización con Actividades

## Alcance

`Activity` representa el trabajo planificado y `WorkLog` el trabajo ejecutado. Una actividad puede tener, como máximo, un registro; el registro puede existir sin actividad. Calendar conserva sus capacidades propias en tablas `calendar_*`; cuando están habilitadas las escrituras compartidas, la jornada y sus adjuntos se guardan en la estructura compartida `work_logs` y `work_log_attachments` mediante un adaptador SQL parametrizado.

## Flujo de la jornada

1. El técnico selecciona una actividad de Calendar asignada mediante el combobox buscable de **Actividad programada**. No se inician jornadas no planificadas ni se elige el territorio manualmente: país y equipo se heredan y se vuelven a autorizar en servidor.
2. `startWorkLog` toma la hora del servidor, captura la zona del técnico y crea el registro `IN_PROGRESS`. Si hay una actividad, copia país, equipo, cliente y número de parte como valores editables.
3. El borrador puede guardarse mientras la jornada sigue en curso. Guarda progreso y auditoría, pero no genera correo ni aviso in-app para evitar ruido operativo.
4. `finishWorkLog` vuelve a tomar la hora del servidor, calcula la duración y pasa a `COMPLETION_PENDING`; las horas quedan congeladas.
5. `completeWorkLog` valida cliente, ubicación, referencia y descripción, pasa a `COMPLETED` y libera `activeKey`.
6. `cancelWorkLog` solo acepta registros no completados. Exige un motivo, conserva datos y adjuntos, libera `activeKey`, guarda `cancelledAt` y corta el vínculo con la actividad.

## Regla de sincronización de estado

Cada cambio se ejecuta dentro de la misma transacción que modifica el `WorkLog`:

| Evento del registro | Estado automático de la actividad |
| --- | --- |
| Inicio (`IN_PROGRESS`) | `IN_PROGRESS` |
| Finalización marcada (`COMPLETION_PENDING`) | permanece `IN_PROGRESS` |
| Completado (`COMPLETED`) | `COMPLETED` |
| Cancelación o desvinculación de un registro no completado | restaura el estado previo al inicio |

La restauración se realiza únicamente cuando se conserva el vínculo automático. Si hay un override manual, Calendar preserva el estado elegido por administración y deja traza en `AuditLog`.

## Override manual persistente

Un cambio manual de estado en una actividad enlazada fija `Activity.workLogStatusOverrideAt`. Es un **gate persistente**, no solo un dato para mostrar un badge:

- Mientras el campo no sea `null`, ningún evento automático del `WorkLog` —inicio, finalización, completado, cancelación o desvinculación— puede cambiar el `statusId` de la actividad.
- Si ambos estados coinciden, el indicador visual de **Desincronizada** puede ocultarse, pero el gate sigue activo.
- Solo la acción administrativa explícita **Resincronizar** limpia el campo y vuelve a aplicar el estado derivado del registro enlazado.
- Cada sincronización, bloqueo por override, restauración y resincronización queda auditada.

## Notificaciones e interfaz

Los eventos de dominio se resuelven en la misma transacción que su auditoría: pueden crear una fila durable de `EmailNotification`, una notificación in-app en `calendar_notifications` o ambas. La campana del encabezado consulta exclusivamente las notificaciones del usuario de sesión, se actualiza al abrirse, recuperar foco y cada 60 segundos mientras la pestaña está visible. `readAt` es la única fuente de verdad para leído/no leído.

- Inicio y cancelación de una jornada avisan in-app al creador de la actividad si no es el actor; no generan correo.
- Un borrador no genera notificaciones, aunque queda auditado.
- Una jornada completada notifica in-app al técnico y al creador de la actividad si procede; el correo se dirige al técnico y copia a administradores efectivos del alcance. El PDF es obligatorio: un fallo de generación deja el outbox en estado reintentable y no entrega un correo incompleto.
- Una corrección administrativa avisa al técnico por email e in-app.

La matriz completa de eventos, audiencias y deduplicación se encuentra en [`notification-delivery-matrix.md`](./notification-delivery-matrix.md).

Agenda y Calendario muestran un indicador discreto para un registro en curso, completado o desincronizado. El historial enlaza de vuelta a la actividad y el detalle de actividad permite crear, abrir o resincronizar el registro según las capacidades efectivas.

## Migración y seguridad de la base compartida

La migración asociada es estrictamente aditiva y solo puede modificar `calendar_activities` y `calendar_work_logs`: agrega el estado `CANCELLED`, columnas nullable de auditoría/sincronización y un índice de lectura del combobox. Para futuros entornos, se genera mediante `prisma migrate dev --create-only` usando una `SHADOW_DATABASE_URL` vacía y desechable; su SQL debe revisarse y aprobarse antes de ejecutar `prisma migrate deploy` contra una base compartida.

La bandeja incorpora una migración pendiente adicional, `20260924183000_add_notification_inbox_metadata`, que solo agrega metadatos nullable e índices a `calendar_notifications`. No contiene `DROP`, `MODIFY` ni referencias a tablas Laravel y no se ha aplicado desde este entorno.

## Historial de Control Horario y cuentas heredadas

Control Horario sigue siendo la fuente de verdad de sus tablas Laravel. Para lectura, Calendar no copia ni importa registros: el lector `src/lib/legacy-control-horario/reader.ts` acepta únicamente un único `SELECT` parametrizado por operación y se conecta por `CONTROL_HORARIO_DATABASE_URL`, `LEGACY_DATABASE_URL` o la conexión compartida de Calendar. Para nuevas jornadas, solo cuando `CONTROL_HORARIO_WORK_LOG_WRITES_ENABLED=true`, el adaptador `src/lib/control-horario/` escribe el contrato confirmado de `work_logs` y `work_log_attachments` dentro de la misma transacción que la metadata `calendar_*`. Con la bandera apagada no intenta escribir tablas Laravel; con la bandera encendida un schema, identidad o mapping ausente falla explícitamente y nunca hace fallback a `calendar_work_logs`.

El historial siempre combina los registros nativos (`source: CALENDAR`) y los leídos en vivo (`source: CONTROL_HORARIO`), sin filtro de origen. El origen se conserva únicamente como discriminador técnico para evitar confundir un `BIGINT` con un CUID; no se muestra en la interfaz. Los registros externos son visibles solo a su propietario vinculado mediante `calendar_legacy_identities` o a un administrador global y siempre son de solo lectura. El navegador refresca el historial cada 30 segundos mientras la pestaña está visible y dispone de una actualización manual.

`calendar_legacy_identities` solo enlaza una cuenta Calendar con el ID, correo y rol detectado de Laravel. Durante **Activar mi cuenta**, Calendar lee y verifica una vez el hash bcrypt legacy (normalizando `$2y$` en memoria), crea un hash nuevo en `calendar_user_credentials` y nunca persiste el hash de Laravel. Un `admin` legacy recibe el rol global `ADMIN`; un `tecnico` queda activo para consultar su propio historial hasta recibir alcance operativo explícito. La tabla puente `calendar_control_horario_work_log_links` enlaza una actividad con un `work_logs.id` bigint sin crear una FK de Prisma hacia Laravel. Las filas históricas de `calendar_work_logs` permanecen legibles durante la transición; no se copian ni se eliminan automáticamente.

La migración `add_legacy_identities` crea exclusivamente `calendar_legacy_identities` y una FK a `calendar_users`; no toca ninguna tabla Laravel.

## Experiencia de registro y evidencia

El formulario prioriza dos bloques: **Jornada** y **Datos y evidencia**. En escritorio, los campos de cliente, ubicación, serie y ubicación manual ocupan una cuadrícula de dos columnas; en móvil se apilan sin overflow y las acciones quedan persistentes al final. El selector de actividad usa `Popover + Command`; los demás controles visibles usan el sistema de componentes de la aplicación.

Los adjuntos permiten arrastrar, seleccionar archivos o abrir la cámara. La hoja de cámara ofrece **Tomar foto** y **Grabar vídeo** mediante inputs ocultos con captura ambiental. Se admiten JPEG, PNG, WEBP, HEIC, MP4, MOV, WEBM y PDF, hasta cinco archivos de 100 MB. Las imágenes se muestran como miniaturas y, cuando pueden convertirse, en la galería de correo/PDF; los vídeos y documentos se representan como enlaces seguros. El PDF añade una anotación URI real, no una URL en texto plano. Ninguna URL firmada temporal se persiste en el outbox: se emite al abrir un enlace de capacidad.

## Borrado seguro de territorios

La administración global puede eliminar un equipo o un país de manera permanente solo si no hay actividades, jornadas, asignaciones de rol ni overrides de permisos relacionados. Al eliminar un país, sus equipos vacíos se eliminan dentro de la misma transacción. Nunca se desasignan usuarios, no se reescriben actividades o jornadas y no se eliminan datos históricos. Si una relación bloquea la operación, la acción devuelve `CONFLICT` con el recuento de dependencias y registra el borrado exitoso en `AuditLog`.

## Hallazgos para una fase futura (sin acciones destructivas)

- `calendar_accounts`, `calendar_sessions` y `calendar_verification_tokens` permanecen por compatibilidad genérica con NextAuth, aunque Calendar ya no ofrece proveedores OAuth. No se deben eliminar ni modificar durante el retiro de OAuth.
- La aplicación debería disponer de una credencial MySQL dedicada con permisos de solo lectura para `LEGACY_DATABASE_URL`. El lector actual hace cumplir `SELECT` en código, pero la restricción a nivel de base de datos aporta defensa adicional.
