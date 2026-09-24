# Hardening de Registro de Tarea, Notificaciones y PDF — Diseño

## Objetivo

Calendar IMADA debe presentar una experiencia coherente para actividades y Registro de Tarea: datos compartidos sin nombres técnicos visibles, estados humanos, notificaciones fiables por email e in-app, y documentos profesionales. Las jornadas compartidas siguen teniendo como fuente de verdad `work_logs` y sus adjuntos `work_log_attachments`.

## Límites no negociables

- No se modifica, migra ni gobierna con Prisma ninguna tabla Laravel.
- Las migraciones son exclusivamente aditivas sobre tablas `calendar_*`; no se aplicará ninguna a producción dentro de esta tarea.
- No habrá commit, push ni despliegue.
- Los identificadores numéricos de una jornada compartida siempre viajan con `source: "CONTROL_HORARIO"`; nunca se infiere la fuente por el formato del ID.
- Las URLs firmadas de R2 no se persisten en el outbox. Se crean al abrir una capability URL validada.

## Arquitectura

```text
Acción de dominio
  └─ transacción Calendar
       ├─ AuditLog
       ├─ EmailNotification (outbox deduplicado)
       └─ Notification (bandeja del destinatario)

WorkLogDocumentView
  ├─ historial/detalle
  ├─ exportación
  ├─ email
  └─ PDF
```

La presentación se centraliza en helpers puros: estado, fecha/hora, duración y cliente. Los modelos de lectura mantienen el discriminador de fuente, pero ninguna etiqueta de producto muestra `Control Horario` ni el sufijo `IMADA — Control Horario`.

## Presentación

- Actividades: `PLANNED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED` y `BLOCKED` se presentan como Planificada, En progreso, Completada, Cancelada y Bloqueada.
- Jornadas: `IN_PROGRESS`, `COMPLETION_PENDING`, `COMPLETED` y `CANCELLED` se presentan como En progreso, Pendiente de completar, Completada y Cancelada.
- Las fechas usan la zona horaria registrada por la jornada. Las actividades usan el timezone operativo existente de Calendar; no se añadirá un campo de zona horaria a Activity.
- `normalizeCustomerDisplayName` elimina únicamente el sufijo visual exacto ` — Control Horario`, sin escribir la base de datos.

## In-app notifications

`calendar_notifications` es la única fuente de verdad. Se amplía de forma aditiva con `kind`, `entityType`, `entityId`, `href` y `dedupeKey`. `readAt` continúa siendo la única señal de lectura.

La UI será una campana en el header: contador de no leídas, dropdown en escritorio, Drawer en móvil, lista de recientes, acciones de lectura y navegación. El servidor siempre deriva el usuario de sesión. El contador se consulta al abrir, al recuperar foco y cada 60 segundos mientras la pestaña sea visible; la lista completa no se sondea.

## Audiencias por canal

El actor se excluye de las notificaciones in-app salvo que exista una razón explícita. Email e in-app no comparten obligatoriamente la misma audiencia.

| Evento | Email | In-app |
| --- | --- | --- |
| Actividad creada | responsable; admins de scope en CC | responsable |
| Actualizada, estado o cancelación | responsable; creador solo cuando aporta valor; admins relevantes en CC | responsable y creador distintos del actor |
| Reasignación | nuevo responsable; admins relevantes en CC | nuevo y anterior responsable si no son actor |
| Comentario | responsable/creador afectados; sin admin por defecto | responsable/creador afectados |
| Recordatorio | responsable | responsable |
| Borrador explícito | no correo; el audit y feedback UI son suficientes | no notificación |
| Jornada completada | técnico; admins de scope en CC; PDF obligatorio | técnico y creador de actividad si aplica |
| Actualización administrativa de jornada | técnico | técnico |
| Welcome, rol, acceso, reset | usuario afectado | usuario afectado cuando pueda iniciar sesión |

Inicio y finalización de jornada generan AuditLog y sincronización de actividad cuando aplique, pero no una alerta adicional: evita ruido y duplicar el evento de actividad.

## Email, PDF y archivos

- `sendEmail` es el límite final de destinatarios y aplica `E2E_EMAIL_RECIPIENT_OVERRIDE` incluso para credenciales temporales y reintentos.
- `WORK_LOG_COMPLETED` no se envía sin `registro-de-tarea.pdf`. Un fallo de PDF hace fallar la fila de outbox para reintento, sin revertir la jornada.
- El PDF será multipágina con resumen, trabajo realizado, imágenes proporcionadas y enlaces anotados para documentos o vídeos. Nunca mostrará ISO ni enums.
- Imagen en email: tarjeta con preview, nombre, tamaño y enlace capability. Vídeo/documento: tarjeta de metadata y enlace capability. Sólo se descargan bytes de imágenes para PDF.
- La allowlist se centraliza: JPEG, PNG, WEBP, HEIC, PDF, MP4, MOV y WEBM. El cliente y presign comparten límites; el servidor valida MIME, extensión, tamaño y key de R2.
- Los adjuntos originales pequeños pueden viajar adjuntos bajo límites conservadores configurables; el PDF siempre viaja adjunto. Los demás usan enlace seguro. La política deja margen ante el límite de 40 MB de Resend.

## Branding

`IMADA_BRAND` provee nombre, logo, alt y footer. Los emails usan una URL absoluta de `public/imada-logo.jpg`; el PDF incrusta el mismo archivo local. Se elimina todo branding visible de Combilift y el nombre de la fuente compartida.

## Pruebas y documentación

Se añade cobertura de helpers, recipient dedupe y scope, outbox/PDF, bandeja, enlaces/adjuntos, fuentes explícitas y presentación. La documentación incluirá una matriz de eventos y los resultados reales de las verificaciones. Si la migración se genera, su SQL se revisará antes de cualquier aplicación fuera de desarrollo.
