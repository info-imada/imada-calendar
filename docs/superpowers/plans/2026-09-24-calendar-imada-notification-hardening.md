# Calendar IMADA Notification Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Unificar presentación, bandeja in-app, email, PDF y adjuntos de Calendar IMADA sin alterar el esquema Laravel compartido.

**Architecture:** Helpers puros generan modelos y labels legibles; un servicio de notificaciones escribe outbox e inbox Calendar en la misma transacción; email y PDF consumen el modelo neutral de jornadas. La única migración agrega metadata a `calendar_notifications`.

**Tech Stack:** Next.js App Router, React, TypeScript, Prisma/MariaDB, Base UI/shadcn, Vitest, pdf-lib, Resend y R2.

**Spec:** `docs/superpowers/specs/2026-09-24-calendar-imada-notification-hardening-design.md`

## Global Constraints

- Sólo modificar tablas `calendar_*`; no crear ni alterar tablas Laravel.
- No commit, push ni deploy.
- No aplicar la migración a producción; mostrar el SQL antes de cualquier aplicación productiva.
- `work_logs` y `work_log_attachments` son fuente de verdad de jornadas compartidas.
- Nunca mostrar enums, CUIDs, bigints internos ni “Control Horario” en presentación de producto.
- Toda mutación sensible conserva autorización servidor y AuditLog.

## Review Focus

- Un reintento de outbox debe conservar el override E2E y no filtrar un destinatario previo.
- Una jornada compartida con ID `71` no puede consultarse como jornada Calendar CUID.
- Fallar la generación de PDF debe reintentar el correo final sin revertir la jornada.
- Un usuario no puede leer, marcar ni navegar notificaciones de otro usuario.
- Adjuntos vídeo/documento no se cargan en memoria para generar PDF o correo.

### Task 1: Helpers de presentación y política de destinatarios

**Files:**
- Create: `src/lib/presentation/formatters.ts`, `src/lib/presentation/formatters.test.ts`
- Modify: `src/lib/notifications/recipients.ts`, `src/lib/notifications/recipients.test.ts`, `src/lib/email/resend.ts`

**Interfaces:**
- Produces `formatActivityStatus`, `formatWorkLogStatus`, `formatDate`, `formatDateTime`, `formatDuration`, `normalizeCustomerDisplayName`, `dedupeRecipients`.

- [ ] Escribir tests fallidos para estados, fechas, duración, cliente y dedupe TO/CC.
- [ ] Ejecutar `pnpm exec vitest run src/lib/presentation/formatters.test.ts src/lib/notifications/recipients.test.ts` y confirmar RED.
- [ ] Implementar helpers puros y aplicar el override E2E dentro de `sendEmail`.
- [ ] Ejecutar el mismo comando y confirmar GREEN.

### Task 2: Contrato de bandeja y migración Calendar aditiva

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations-mysql/<timestamp>_notification_inbox_metadata/migration.sql`, `src/lib/notifications/in-app.ts`, `src/lib/notifications/in-app.test.ts`

**Interfaces:**
- Produces `queueInAppNotifications(transaction, input)`, `getNotificationInbox(userId)`, `markNotificationRead`, `markAllNotificationsRead`.

- [ ] Escribir tests fallidos de destinatario, dedupe, read/read-all y aislamiento por usuario.
- [ ] Generar la migración en desarrollo, revisar que sólo agrega columnas/índices `calendar_notifications` y capturar su SQL.
- [ ] Implementar el servicio y acciones con `userId` resuelto desde sesión.
- [ ] Ejecutar `pnpm exec vitest run src/lib/notifications/in-app.test.ts` y confirmar GREEN.

### Task 3: Eventos de dominio y audiencias

**Files:**
- Modify: `src/lib/notifications/{activity-notifications,work-log-notifications,account-notifications,types,recipients}.ts`
- Modify: `src/app/actions/{activities,work-logs,authorization}.ts`
- Test: archivos `*.test.ts` equivalentes.

**Interfaces:**
- Consumes `queueInAppNotifications`, formatter y `dedupeRecipients`.
- Produces filas inbox/outbox/audit coherentes por evento.

- [ ] Escribir tests fallidos para creación, reasignación, comentario, completado y eventos de cuenta con audiencias distintas por canal.
- [ ] Ejecutar las pruebas focalizadas y confirmar RED.
- [ ] Encolar in-app dentro de las transacciones existentes, excluir actor y conservar dedupe por evento/destinatario.
- [ ] Ejecutar las pruebas focalizadas y confirmar GREEN.

### Task 4: Campana responsive y API protegida

**Files:**
- Create: `src/app/api/notifications/route.ts`, `src/features/notifications/notification-inbox.tsx`, pruebas asociadas.
- Modify: `src/components/layout/app-shell.tsx`, `src/app/(app)/layout.tsx`.

**Interfaces:**
- Consumes el inbox del usuario actual y expone conteo/lista sin aceptar `userId` de cliente.

- [ ] Escribir tests fallidos para badge, vacío, navegación, read/read-all, foco y aislamiento.
- [ ] Ejecutar pruebas RTL y confirmar RED.
- [ ] Implementar dropdown desktop, Drawer móvil, loading/error y refresco de conteo visible cada 60 s.
- [ ] Ejecutar pruebas RTL y confirmar GREEN.

### Task 5: Templates IMADA y outbox seguro

**Files:**
- Modify: `src/lib/email/templates/{base-email,activity-email,work-log-email,account-email}.ts`
- Modify: `src/lib/notifications/dispatcher.ts`, tipos y pruebas.

**Interfaces:**
- Consumes formatters, modelo neutral y capability URL.
- Produces correos con branding IMADA, estados legibles y PDF obligatorio al completar.

- [ ] Escribir tests fallidos para copy de borrador, subjects, cliente normalizado, ausencia de textos prohibidos y override en envío directo.
- [ ] Ejecutar tests de template/dispatcher y confirmar RED.
- [ ] Implementar layout compacto, galerías metadata, destinatarios finales y fallo reintentable de PDF.
- [ ] Ejecutar tests de template/dispatcher y confirmar GREEN.

### Task 6: Modelo neutral, adjuntos y exportación

**Files:**
- Modify: `src/lib/work-logs/{shared-view-model,read-model,export}.ts`, `src/lib/validations/work-log-attachments.ts`
- Modify: rutas de attachment/presign y sus pruebas.

**Interfaces:**
- Produces `WorkLogViewModel` con labels y adjuntos fuente-explícitos, tamaño y URL capability efímera.

- [ ] Escribir tests fallidos para ID numérico, nombre normalizado, PDF/video allowlist y export sin origen visible.
- [ ] Ejecutar tests focalizados y confirmar RED.
- [ ] Completar metadata shared, allowlist, export y presentación sin nombres técnicos.
- [ ] Ejecutar tests focalizados y confirmar GREEN.

### Task 7: PDF profesional y multipágina

**Files:**
- Modify: `src/lib/work-logs/pdf.ts`, `src/lib/work-logs/pdf.test.ts`

**Interfaces:**
- Consumes `WorkLogDocumentView` y metadata/bytes de imágenes únicamente.
- Produces `registro-de-tarea.pdf` con enlaces URI y páginas seguras.

- [ ] Escribir tests fallidos para fechas no ISO, status, múltiples imágenes, descripción larga, vídeo/documento y nombre de archivo.
- [ ] Ejecutar `pnpm exec vitest run src/lib/work-logs/pdf.test.ts` y confirmar RED.
- [ ] Implementar paginador, secciones, galería y links.
- [ ] Ejecutar el test focalizado y confirmar GREEN.

### Task 8: Limpieza de UI y documentación

**Files:**
- Modify: `src/features/work-logs/{work-log-detail,work-log-history,work-log-form,work-log-attachments}.tsx`
- Modify: `src/features/authentication/login-form.tsx`, `docs/e2e-calendar-imada-validation.md`, `.env.example`, documentos `.ai/` aplicables.

- [ ] Escribir tests fallidos para textos de producto, estados y tarjetas de imagen/vídeo.
- [ ] Implementar presentación neutral y documentación de la matriz de eventos.
- [ ] Ejecutar tests focalizados y confirmar GREEN.

### Task 9: Verificación integral y revisión

- [ ] Ejecutar `pnpm exec tsc --noEmit`, `pnpm lint`, `pnpm test`, `pnpm build` y `git diff --check` bajo Node 22.
- [ ] Ejecutar Playwright sólo si su configuración existe realmente; registrar un skip explícito si no.
- [ ] Revisar SQL de la migración y confirmar que no toca tablas Laravel.
- [ ] Actualizar evidencia con resultados reales, fallos preexistentes y bloqueos.
