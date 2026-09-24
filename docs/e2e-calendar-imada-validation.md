# Evidencia E2E controlada — Calendar IMADA

> Plantilla operacional. No incluir secretos, tokens, cadenas de conexión, claves R2 ni URLs firmadas.

## Entorno y guardas

| Campo | Valor |
| --- | --- |
| Entorno | Producción, preflight read-only completado el 2026-09-24 |
| Aplicación / revisión desplegada | Health `200`; no se validó que la revisión desplegada contenga las protecciones locales pendientes |
| Base de datos | Producción compartida (sin secretos) |
| `CONTROL_HORARIO_WORK_LOG_WRITES_ENABLED` inicial/final | `false` / `false` |
| `E2E_EMAIL_RECIPIENT_OVERRIDE` | Deshabilitado salvo durante el despacho controlado |
| Destinatario efectivo permitido | `it1@combilift.es` |
| CC / BCC efectivo | Vacío |

## Procedimiento reversible

1. Confirmar que la revisión **ya desplegada** contiene el override final de destinatarios y el writer compartido. No ejecutar correo real si no lo contiene.
2. Con `SELECT` únicamente, capturar el estado de la identidad Calendar↔Control Horario, mappings de cliente/ubicación, jornada activa y conteos de filas marcadas `[E2E CALENDAR IMADA]`.
3. Habilitar temporalmente, únicamente en el runtime desplegado, `E2E_EMAIL_RECIPIENT_OVERRIDE=it1@combilift.es` y `CONTROL_HORARIO_WORK_LOG_WRITES_ENABLED=true`.
4. Ejecutar una única actividad y jornada marcadas; procesar exclusivamente los IDs E2E de outbox. Verificar que el dispatcher efectivo sustituyó `to`, vació `cc` y no emitió `bcc`.
5. Leer de nuevo las filas, PDF y estado del proveedor. Conservar evidencia marcada; no borrar automáticamente.
6. Restaurar ambos flags a deshabilitados y verificarlo mediante configuración/runtime antes de cerrar.

## Identificadores y filas E2E

| Entidad | ID | Acción | Resultado |
| --- | --- | --- | --- |
| Actividad Calendar | Ninguno creado | INSERT / actualizaciones E2E | Bloqueado antes de side effects |
| `work_logs` | Ninguno creado | start → save → finish → complete | Bloqueado antes de side effects |
| `work_log_attachments` | Pendiente | JPEG y, si aplica, vídeo | Pendiente |
| `calendar_control_horario_work_log_links` | Pendiente | Link de actividad | Pendiente |
| `calendar_audit_logs` | Pendiente | Auditoría E2E | Pendiente |
| `calendar_email_notifications` | Pendiente | Outbox E2E | Pendiente |

## Matriz de validación

| Área | Resultado | Evidencia / observación |
| --- | --- | --- |
| Login y autorización | Pendiente | |
| Actividad / comentario / sincronización | Pendiente | |
| Jornada compartida | Pendiente | |
| Adjuntos R2 | Pendiente | |
| PDF IMADA | Pendiente | |
| Correo y contención de destinatarios | Pendiente | |
| Historial y exportación | Pendiente | |
| Outbox, retry y deduplicación | Pendiente | |
| Health, settings y team | Pendiente | |
| Responsive / accesibilidad básica | Pendiente | |

## Matriz de correos

| Evento | Kind | Destinatario efectivo | PDF | Adjuntos | Estado proveedor |
| --- | --- | --- | --- | --- | --- |
| Borrador E2E | `WORK_LOG_DRAFT` | Pendiente | N/A | Enlaces seguros | Pendiente |
| Completado E2E | `WORK_LOG_COMPLETED` | Pendiente | Pendiente | Enlaces seguros / política vigente | Pendiente |

## Bloqueos y riesgos abiertos

- Producción responde en health, pero no se desplegó este árbol local; por tanto no se pudo demostrar que el dispatcher desplegado imponga `E2E_EMAIL_RECIPIENT_OVERRIDE` antes de enviar correo.
- `it1@combilift.es` está ACTIVE y enlazado con `users.id=1`, sin jornada activa y con cliente/ubicación Calendar↔Control Horario válidos; no tiene `calendar_user_credentials`. No se inició E2E de navegador porque crear o restablecer credenciales no está autorizado.
- La preflight encontró cero actividades y cero jornadas previamente marcadas `[E2E CALENDAR IMADA]`; no se creó ninguna fila nueva.
- El formato vigente admite imágenes y vídeos; PDF/DOC no forman parte del MIME permitido para adjuntos de Registro de Tarea.
- La validación E2E de navegador exige una credencial existente y autorizada; no crear ni restablecer contraseñas durante el ensayo.
