# Contexto maestro de Calendar IMADA

Documento autónomo para iniciar trabajo de ingeniería en Calendar sin repetir la auditoría. Resume arquitectura, reglas de negocio, persistencia, autorización e integración con Control Horario.

**Revisión:** 29 de octubre de 2026.
**Fuente:** código, Prisma schema, migraciones versionadas, package y documentación local.
**Límite:** revisión de solo lectura. No se conectó a DB, ejecutó tests ni consultó datos.
**Informe detallado:** [Auditoría integral de Calendar IMADA](2026-10-29-calendar-imada-comprehensive-audit.md).

## 1. Producto y fuentes de evidencia

Calendar es la aplicación operativa de soporte técnico LATAM de IMADA. Gestiona actividades planificadas, calendario de equipo, acceso/RBAC, Registro de Tarea, notificaciones, reportes y adjuntos.

La aplicación convive con Control Horario. La arquitectura de código dirige las nuevas jornadas compartidas a work_logs, con metadata Calendar en tablas calendar_*. Calendar conserva calendar_work_logs como writer transitorio/histórico. El estado de base viva no se verificó: el .env local apunta a un host remoto con schema controlhorario_imada, pero no confirma que sea producción, ni que el host responda o tenga las tablas esperadas.

Usar estas etiquetas:

* **Confirmado por código:** model/action/query/config en el checkout.
* **Documentado:** regla en .ai o plan/spec; puede diferir del código.
* **Inferido:** explicación probable, no reemplaza decisión de negocio.
* **No verificado:** requiere DB/runtime/datos/entorno.

Ante contradicción, describir comportamiento del código actual y citar la documentación discrepante. No convertir una observación estática en afirmación de producción.

## 2. Stack

| Área | Valor declarado por el repo | Nota |
|---|---|---|
| Node | 22.x requerido | Shell auditado usaba Node 24.18.0; no hay .node-version. |
| Package manager | pnpm 11.9.0 | packageManager en package.json. |
| UI/runtime | Next 16.2.10, React 19.2.3, TypeScript 5.9.3 | App Router; RSC/server pages y Client Features. |
| Validación | Zod 4.4 | Server-side de actions/APIs. |
| DB | Prisma 7.8, MariaDB adapter/driver 3.5.x | Datasource MySQL; Calendar está en Prisma. |
| Auth | NextAuth 4.24, Credentials, JWT, bcrypt | Cuenta Calendar. |
| UI kit | Tailwind, ShadCN/Radix | Preferir primitives existentes y accesibles. |
| Notificación | Resend 6.x, outbox Calendar | Retry y dedupe. |
| PDF | pdf-lib 1.17 | Reporte WorkLog. |
| Tests | Vitest 4.1, Testing Library, Playwright 1.61 | Playwright presente pero E2E mínimo/opt-in. |

Versiones declaradas, no runtime productivo confirmado.

## 3. Organización y arquitectura request

* src/app/: rutas App Router, Server Components, Server Actions y route handlers.
* src/app/actions/: mutations de actividad, work logs, administración y autorización.
* src/features/: componentes cliente por dominio.
* src/components/layout/: shell/navegación.
* src/components/product/: patrones compartidos de páginas, forms y data views.
* src/lib/: auth, authorization, Prisma, adapters, read models, notifications, email, PDF y storage.
* prisma/schema.prisma: modelos Calendar mapeados a calendar_*.
* prisma/migrations-mysql/: árbol de migración actual según prisma.config.ts.
* prisma/migrations/: migraciones PostgreSQL históricas.
* .ai/: reglas y contexto; algunos documentos ya no reflejan el código.

Flujo típico:

1. Una page server valida sesión y pide el read model.
2. El read model aplica scope/ownership y devuelve tipos serializables.
3. Client feature envía payload.
4. Server Action parsea Zod y vuelve a resolver sesión, permisos, ownership, referencias.
5. Prisma transaction realiza persistencia Calendar y audit. Shared SQL usa el executor de la misma transacción, solo si es la misma DB/schema.
6. Outbox/in-app se encolan como parte de la operación; envío de correo es asíncrono/reintentable.
7. RevalidatePath refresca la UI.

El navegador no es autoridad para user_id, legacyUserId, status, duración, fecha, active_key o source de una fila.

## 4. Rutas y módulos

| Ruta | Función |
|---|---|
| / y /dashboard | Entrada/agenda; dashboard redirige a /calendar?view=agenda. |
| /calendar | Agenda, mes, semana y técnicos; detalle/create de actividad. |
| /activities | Alias/redirección a la agenda. |
| /activities/[activityId] | Compatibilidad, valida activity:read y redirige a Calendar detail. |
| /work-logs | Registrar, jornada activa, historial y detalle. |
| /team | Gestión de personas, access state, roles y scopes. |
| /settings | Territorios, clientes, roles/catálogos. |
| /login, /access-pending, /change-password | Autenticación y estados de acceso. |
| /api/auth/[...nextauth] | NextAuth. |
| /api/health | SELECT 1; no valida todas las tablas de features. |
| /api/jobs/notifications | Procesa reminders/outbox con bearer secret. GET y POST tienen side effects actualmente. |
| /api/notifications | Inbox, userId de sesión. |
| Attachment APIs | Presign, descarga autenticada y link con capability de email. |
| /api/work-logs/export | Exporta el historial permitido. |
| /e2e-action-probe | Endpoint interno mutante; exige E2E_TEST_MODE=1 y ADMIN global. Mantenerlo apagado fuera de test. |

Inventario estático; no se hizo browser QA.

## 5. Dominio de Activity

Activity tiene CUID, título/description, start/end/all-day, country requerido, team/customer opcionales, tipo/status/priority, assigned user, creator, referencia, serie, comments/reminders, link WorkLog y override de estado (prisma/schema.prisma:356-399).

Reglas confirmadas:

* Create/update validan catálogos, recursos, permisos y scope en el servidor.
* Asignar es una capacidad específica.
* Conflictos usan intervalos semiabiertos; COMPLETED y CANCELLED no bloquean, BLOCKED sí (src/app/actions/activities.ts:183-203).
* Cancelación es operación específica (src/app/actions/activities.ts:578-654).
* Comments se registran con actor y audit (activities.ts:656-705).
* Recurrencia DAILY/WEEKLY/MONTHLY, con límite de 60 ocurrencias (src/lib/activities/schedule.ts:8-43).
* Editar ocurrencia no significa editar serie según .ai/BUSINESS_RULES.md.
* workLogStatusOverrideAt registra elección manual y bloquea sincronización automática hasta resync administrativa.

### Activity ↔ WorkLog status

| WorkLog | Activity |
|---|---|
| IN_PROGRESS | IN_PROGRESS |
| COMPLETION_PENDING | IN_PROGRESS |
| COMPLETED | COMPLETED |
| CANCELLED | Sin sincronización automática confirmada |

Un WorkLog es opcional para la actividad. Una actividad puede existir planificada sin jornada. Activity tiene relación unique con Calendar WorkLog y una relación aparte al bridge externo.

## 6. Registro de Tarea

| Acción | Flag false | Flag true |
|---|---|---|
| Start | Crea calendar_work_logs, modo de transición. | Inserta work_logs y crea bridge Calendar. Falla sin fallback si algo no está disponible. |
| Save | Actualiza Calendar row. | Actualiza la misma work_logs row mediante bridge. |
| Finish | Guarda end/duración, estado de cierre pendiente. | Cambia a completion_pending y calcula duración server-side. |
| Complete | Marca completada y prepara outbox/PDF. | Misma fila externa, completed_at, status completed, active_key NULL, sync Activity y notificaciones. |
| Cancel | Contrato Calendar existente. | Rechazado/no soportado; no inventar status cancelled en Laravel. |
| Attachment | Calendar metadata + R2. | work_log_attachments + R2 cuando el source y flag lo permiten. |

Las acciones validan sesión, Zod, permisos, scope, ownership y transiciones. El inicio shared resuelve identidad y mapping de cliente; una ausencia bloquea y muestra error de dominio, no crea IDs falsos.

### Identidad y mappings

Flujo obligatorio: sesión → calendar_users.id → calendar_legacy_identities → legacyUserId → SELECT users.id/is_active. Resolver server-side; nunca aceptar legacyUserId del browser. Fuente: src/lib/control-horario/identity-resolver.ts:43-80.

Calendar customer/location requieren mapping persistente a contacts.id/client_locations.id; no autocrear contactos Laravel. Si no hay mapping, error. Fuente: src/lib/control-horario/customer-resolver.ts:20-70.

IDs distintos:

* Calendar work log: CUID/string.
* Shared work_logs: BIGINT UNSIGNED, serializado a string.
* Toda referencia debe llevar source explícito, por ejemplo calendar:<id> o control_horario:<id>. El formato numérico no basta para determinar source.

## 7. Autenticación, permisos y roles

* NextAuth Credentials + JWT + bcrypt; callbacks reconsultan user en DB (src/lib/auth.ts:58-135).
* Login limiter: 5 intentos fallidos / 15 minutos (src/lib/login-attempts.ts:5-36).
* Proxy controla navegación, pero actions/layout vuelven a autorizar.
* Permisos efectivos combinan role assignment, role permission, individual overrides y GLOBAL/COUNTRY/TEAM scope; DENY aplicable prevalece (src/lib/authorization/effective-permissions.ts:38-129).
* Policies validan recurso y ownership; ADMIN no se deduce solo por nombre, la gestión global requiere rol y permiso.
* Identity legacy habilita historia/transición, pero no concede automáticamente permisos de mutación.
* Contradicción: auth considera ACTIVE si hay role assignment **o** LegacyIdentity (src/lib/auth.ts:20-25); .ai/ dice que se requiere role assignment. Probable excepción histórica, confirmar su alcance.
* Riesgo de configuración: NEXTAUTH_SECRET faltante usa string fijo de desarrollo (auth.ts:58-63). Añadir fail-closed fuera de development.
* Seed actual contiene ADMIN y TECNICO; docs también citan LIDER, COORDINADOR y AUDITOR. Roles runtime pueden ser dinámicos; no se consultaron.

Para cambios de acceso leer src/lib/permissions.ts, src/lib/authorization/, policies y .ai/PERMISSIONS.md.

## 8. Esquema y persistencia

### Base configurada en código

* prisma/schema.prisma:5-7 usa provider mysql.
* prisma.config.ts:5-20 selecciona prisma/migrations-mysql; DIRECT_DATABASE_URL tiene precedencia para CLI, DATABASE_URL fallback.
* src/lib/prisma.ts usa PrismaMariaDb y DATABASE_URL.
* Pool directo MariaDB default limit 8/minimumIdle 0; el pool adapter Prisma existe aparte, así que el total del proceso no es necesariamente ocho.
* Shared write exige mismo host/port/path que DATABASE_URL. El reader puede usar CONTROL_HORARIO_DATABASE_URL, luego LEGACY_DATABASE_URL, y luego DATABASE_URL (src/lib/control-horario/connection.ts:18-66).
* .env leído de forma estática: DATABASE_URL/DIRECT_DATABASE_URL tenían mysql, mismo host remoto y schema controlhorario_imada. Secretos ocultos. Esto no identifica producción ni certifica conexión.

### Propiedad de tablas

| Dato | Persistencia |
|---|---|
| Usuarios, credenciales, permisos, catálogos, actividades, comentarios, availability | calendar_* bajo Prisma |
| Work logs transitorios/históricos de Calendar | calendar_work_logs |
| Attachments Calendar | calendar_work_log_attachments; bytes en R2 |
| Shared work logs nuevos con flag | work_logs |
| Metadata attachments shared | work_log_attachments; bytes en R2 |
| Activity ↔ shared row | calendar_control_horario_work_log_links |
| Calendar user ↔ Laravel user | calendar_legacy_identities |
| Inbox/outbox/audit | calendar_notifications, calendar_email_notifications, calendar_audit_logs |

Prisma contiene 31 mappings @@map calendar_* por inspección estática. No se verificó el número de tablas vivas. Prisma no modela users/contacts/client_locations/work_logs/work_log_attachments Laravel.

### Migraciones

* Activo por configuración: prisma/migrations-mysql, lock provider mysql.
* Histórico: prisma/migrations, lock provider postgresql.
* Migraciones MySQL relevantes: baseline 20260901150000, audit protection, bootstrap catalogs 20260902100000, Activity sync 20260904051421, identities 20260910183232, bridge 20260924170430, inbox metadata 20260924183000.
* Bootstrap contiene inserts/upserts Calendar.
* Dockerfile corre prisma migrate deploy al iniciar; migraciones pendientes pueden aplicarse durante deploy/startup.
* No se ejecutó migración ni se consultó _prisma_migrations. Aplicado/pendiente/drift quedan desconocidos.
* No hacer Prisma DDL sobre tablas Laravel.

## 9. Contrato externo Control Horario

Tablas esperadas: work_logs, work_log_attachments, users, contacts, client_locations. Código requiere en work_logs: id, user_id, client_id, client_location_id, work_date, timezone, started_at, ended_at, duration_minutes, status, completed_at, active_key, machine_reference, location, description, created_at y updated_at. En attachments: id, work_log_id, user_id, upload_uuid, object_key, reference_url, original_name, mime_type, size_bytes, etag y timestamps. Son columnas exigidas por queries, no DDL live confirmado.

Reader:

* server-only en src/lib/legacy-control-horario/reader.ts.
* SELECT-only y queries parametrizadas.
* Joins a users, contacts, client_locations, attachments.

Writer:

* src/lib/control-horario/work-log-writer.ts.
* SQL centralizado y parametrizado.
* Usa executor de transacción interactiva Prisma: shared row y metadata Calendar pueden confirmarse o revertirse juntos si apuntan a la misma DB/schema.
* No usar dos pools para fingir atomicidad.

Estados:

| Calendar | Laravel |
|---|---|
| IN_PROGRESS | in_progress |
| COMPLETION_PENDING | completion_pending |
| COMPLETED | completed |
| CANCELLED | rechazado hasta confirmar contrato |

active_key encapsulado como user:<legacyUserId>, limpiado al completar. DDL real de unique, nullable y semantics no verificada; requiere test contra schema dev real.

## 10. Riesgos actuales de convivencia

1. **CRÍTICO:** flag false hace start en calendar_work_logs y no necesariamente detecta jornada work_logs activa sin bridge. Puede crearse segunda jornada para el mismo usuario.
2. **CRÍTICO:** save/finish/complete reconocen ID shared numérico solo si el flag está true. Rollback a false puede desactivar la mutación de jornadas compartidas existentes.
3. Guard schema no prueba cada columna/tipo requerido fuera de work_logs.
4. Falta de identity/customer mapping bloquea correctamente; completar mappings es prerequisito de adopción.
5. Cambio de active_key/status/completed_at puede romper Control Horario; no modificar sin contrato DDL.
6. Desplegar puede aplicar migraciones Calendar al startup.
7. Shared attachment metadata se inserta antes de confirmar PUT a R2; puede quedar metadata huérfana.
8. History omite legacy bajo customerId/CANCELLED y limita ventana a 1000 por fuente.
9. API job GET tiene side effects aunque use bearer secret.
10. In-app query error se camufla como inbox vacía.
11. Documentación tiene drift sobre DB, roles, inbox y E2E.

## 11. Read model, historia, export

History mezcla Calendar y legacy, conserva source, filtra permisos en servidor y ordena por start time. Los enlaces deben usar referencia source-qualified. El read model limita a min(page * pageSize, 1000) por fuente antes de ordenar/paginar. A escala grande puede haber páginas incompletas aunque total anuncie más. Filtros customerId y CANCELLED desactivan lectura legacy. Revisar ambas limitaciones si se cambia export o búsqueda.

Shared WorkLog ViewModel debe normalizar fuente, ID string, técnico, customer, location, statusLabel, dates/timezone/duration y adjuntos. Bigint solo se serializa a string. Nunca hacer que PDF/email/export lean calendar_work_logs si source es CONTROL_HORARIO.

## 12. Notifications, email y audit

* calendar_notifications: inbox por userId, readAt único read state.
* calendar_email_notifications: outbox con dedupeKey, recipients, attempts, lock, provider status.
* calendar_audit_logs: audit Calendar.
* Inbox query filtra userId de sesión. El layout convierte error en unreadCount 0/items [], confundiendo error con empty.
* Admin recipients se resuelven por permiso/scope; dedupe normaliza lowercase, elimina null y To prevalece sobre CC.
* El actor no recibe in-app por defecto.

| Evento | Email | In-app |
|---|---|---|
| Activity created | asignado TO, admins scope CC | responsable salvo actor |
| Update/status/cancel | afectados + admins relevantes CC | afectados salvo actor |
| Reassign | nuevo responsable TO, admins CC | nuevo/anterior, no actor |
| Comment | responsable/creador afectados según contrato | afectados, excluir autor |
| Reminder | responsable | responsable |
| WorkLog ordinary save | no email por autosave | audit/feedback, sin spam |
| WorkLog complete | técnico TO + admins CC; PDF obligatorio | técnico + creador aplicable |
| Admin update | técnico afectado | técnico afectado |
| Welcome/role/access | usuario afectado | usuario si puede iniciar sesión |
| Password reset | usuario, secret fuera del outbox | no persistir password/token |

La política se implementa en src/lib/notifications y notification-delivery-matrix.md. Dispatcher usa lease/retry, hasta seis intentos según código; completed no se envía sin PDF. E2E_EMAIL_RECIPIENT_OVERRIDE debe operar en el boundary final de sendEmail para cubrir retries y envíos directos. No se hicieron envíos ni se consultó outbox.

## 13. Adjuntos, storage y PDF

* R2 almacena bytes; DB conserva metadata.
* Shared metadata: work_log_attachments; histórico Calendar: calendar_work_log_attachments.
* API exige source explícito y autorización/capability; no inferir por IDs numéricos.
* Shared presign inserta metadata antes del PUT; upload fallido puede dejar huérfano.
* PDF builder src/lib/work-logs/pdf.ts, nombre esperado registro-de-tarea.pdf, status y fecha legibles, timezone de registro.
* JPEG/PNG se embeben como imágenes. PDF/DOC/video se listan con metadata y link, no se rasterizan.
* Branding se centraliza en src/lib/brand/imada.ts; logo public/imada-logo.jpg. La lectura fallida del logo puede quedar silenciosa; completed PDF debe tener un gate observable.
* R2 upload, MIME/size, email, descargas y render no fueron ejecutados.

## 14. Pruebas y herramientas

* Inventario estático: 99 archivos Vitest .test.ts/.test.tsx, sin ejecutar; cantidad de archivos no equivale a casos.
* Tres suites de integración requieren DB de test; no se conectaron.
* Playwright config y e2e/specs/environment.spec.ts existen. El test requiere E2E_BASE_URL explícito; default config es 127.0.0.1:0. No es un recorrido E2E completo.
* package incluye scripts E2E y algunos scripts DB que faltan en el árbol, como DEVELOPMENT_GUIDE ya advierte.
* Build incluye prebuild/Prisma generate. Typecheck, lint, test, build y browser no ejecutados.
* Node observado 24.18.0 frente a Node 22.x declarado.

Para verificación posterior: usar DB aislada, confirmar URL sin imprimir secrets, reportar pass/fail/skipped reales, número de casos, Node, browser y efectos. No llamar passed a una suite skipped.

## 15. Discrepancias documentales

| Tema | Documentación .ai | Código del checkout |
|---|---|---|
| Prisma DB | ARCHITECTURE menciona PrismaPg y MySQL | MariaDB adapter, datasource mysql |
| Migraciones | DATABASE conserva PostgreSQL/pendientes | prisma.config selecciona migrations-mysql |
| Roles | docs listan ADMIN/LIDER/COORDINADOR/TECNICO/AUDITOR | seed visible ADMIN/TECNICO; roles dinámicos no verificados |
| ACTIVE access | docs exigen role assignment | auth acepta assignment o identity |
| Inbox | PROJECT_CONTEXT dice no in-app inbox | notifications table/API/UI presentes |
| Playwright | DEVELOPMENT_GUIDE dice que e2e fue eliminado | Config/spec básicos existen; scripts DB faltantes |

Corregir documentación en una tarea separada, preservando registro histórico y separando decision, code path y deployment state.

## 16. Plan seguro de validación e integración

1. Identificar una DB de desarrollo con schema Laravel real, permisos mínimos y datos sintéticos/aceptados.
2. Comparar DDL de users/contacts/client_locations/work_logs/work_log_attachments contra todas las queries y schema guard.
3. Confirmar active_key unique/nullability, estados y comportamiento de finish/complete en Control Horario.
4. Unit test identity, cliente/ubicación, bigint/status/timezone mapper, flag, source, no-fallback y recipient override.
5. Integration DB aislada: start+bridge transaccional, SELECT Control Horario, save/finish/complete misma fila, duplicate active_key, doble start, rollback y attachments.
6. Coexistencia: active log sin bridge con flag off, shared existente con flag off, Calendar histórico, filtros/paginación/export.
7. Asegurar suites de DB quedan SKIPPED de forma visible si no hay URL aislada.
8. Ejecutar typecheck/lint/tests/build en Node 22 tras revisar scripts/prebuild.
9. E2E en entorno de prueba con R2 bucket aislado, email override, PDF abierto, attachments/notifications.
10. Rollout gradual y rollback que detenga nuevas altas sin perder lectura/mutación de shared existentes.

Ningún paso runtime de esta secuencia se ejecutó durante la auditoría.

## 17. Retirada futura de Control Horario

* Primero corregir routing explícito por source y detección global de jornada activa.
* Mantener Control Horario vivo durante pruebas de parity y adopción compartida.
* Habilitar shared writes de forma medida por feature flag; investigar errores sin fallback Calendar.
* Mantener lectura de las dos fuentes y WorkLog ViewModel neutral; no backfill automático de Calendar records.
* Confirmar consistencia, ownership, status, attachments, historial, export, notificaciones y retención.
* Retirar Control Horario solo con cobertura demostrada, periodo operativo acordado y aprobación.
* Schema cleanup o eliminación de histórico es otro proyecto con backup, conciliación, plan de reversa y autorización explícita.

## 18. Cómo empezar una nueva tarea

1. Leer AGENTS.md y .ai/AGENTS.md, PROJECT_CONTEXT.md, BUSINESS_RULES.md, ARCHITECTURE.md, MODULES.md.
2. Para auth/data/actions leer PERMISSIONS.md, DATABASE.md, API_GUIDE.md; UI: UI_GUIDE.md; antes de ejecutar: DEVELOPMENT_GUIDE.md y CHANGELOG_CONTEXT.md.
3. Revisar git status. Este checkout tenía muchos cambios y archivos sin seguimiento previamente; conservarlos y mantenerse en master.
4. Leer action + read model + policy + tests del dominio antes de editar.
5. No ejecutar scripts de DB, Docker, job endpoint, E2E probe, migraciones o browser contra un host que pueda ser remoto.
6. SQL externo server-only, parametrizado. Prisma solo gobierna Calendar.
7. Mutaciones autorizadas y auditadas server-side; identity/customer mapping explícito.
8. Evitar imprimir envs, secretos, tokens, emails o URLs signed en logs.
9. Ejecutar tests proporcionales en ambiente aislado y Node compatible; documentar skipped/failed.
10. Sin commit/push/deploy salvo autorización expresa.

## 19. Archivos centrales por área

| Dominio | Rutas principales |
|---|---|
| DB | prisma/schema.prisma, prisma.config.ts, src/lib/prisma.ts, src/lib/database/ |
| Auth | src/lib/auth.ts, access-policy.ts, login-attempts.ts, password.ts, src/app/(auth)/ |
| RBAC | src/lib/permissions.ts, src/lib/authorization/, src/lib/work-logs/policy.ts |
| Activity | src/app/actions/activities.ts, src/lib/activities/, src/features/activities/, calendar/, agenda/ |
| WorkLog | src/app/actions/work-logs.ts, src/lib/work-logs/, src/features/work-logs/ |
| Control Horario | src/lib/control-horario/, src/lib/legacy-control-horario/, attachment APIs |
| Notifications | src/lib/notifications/, src/features/notifications/, actions/notifications.ts |
| Email | src/lib/email/, src/lib/brand/imada.ts, notifications/dispatcher.ts |
| PDF/R2 | src/lib/work-logs/pdf.ts, src/lib/storage/, attachment route handlers |
| Shared UI | src/components/layout/, src/components/product/, src/app/globals.css |
| QA | vitest.config.ts, playwright.config.ts, e2e/, colocated tests |

## 20. Preguntas no resueltas

### Requieren acceso seguro al entorno/DDL

* ¿Qué ambiente es el host remoto de .env? ¿Dev, staging o producción?
* ¿Cuáles son tablas, columnas, tipos, índices, constraints y grants vivos?
* ¿Qué migraciones aparecen en _prisma_migrations? ¿Existe drift?
* ¿active_key es unique y nullable según contrato? ¿Control Horario acepta los estados y clear semantics actuales?
* ¿Existen jornadas activas sin bridge? ¿Cómo se presentan hoy a Calendar?
* ¿Los mappings de usuario, contacto y ubicación requeridos están completos?
* ¿R2, Resend y cron están configurados en el runtime? No se consultaron.

### Requieren decisión producto/seguridad

* ¿Qué alcance tiene un user ACTIVE sin role assignment que conserva LegacyIdentity?
* ¿Calendar debe mostrar work logs iniciados directamente por Control Horario sin Activity?
* ¿Qué ocurre con jornadas activas durante rollback del flag apagado?
* ¿Cuál es el contrato permitido para cancelar/editar/eliminar jornadas compartidas?
* ¿Cuándo y bajo qué retención pueden retirarse tablas históricas Calendar?
* ¿Un fallo de logo/attachment debe bloquear completar o solo fallar la entrega PDF/email?

## 21. Límite de este contexto

Este contexto describe código y configuración estática del checkout; no certifica producción, DB viva, migraciones aplicadas, filas, permisos efectivos del runtime, correo entregado, R2, visual QA o resultados de tests. No contiene credenciales ni autoriza operaciones.

## 22. Addendum: autenticación y rollback de work logs (29 de octubre de 2026)

### Autenticación heredada

El acceso inicial existente está implementado como activación: busca por email en `users`, exige `is_active`, compara el password con el hash usando bcryptjs y normaliza únicamente `$2y$` → `$2b$` en memoria. Después guarda la identidad estable (`legacyUserId`) y crea una credencial bcrypt Calendar nueva con el password presentado. NextAuth usa esa credencial Calendar en logins posteriores; el cambio/reset de contraseña actualiza únicamente `calendar_user_credentials`.

Por tanto, Calendar sí acepta la contraseña existente para la primera activación si su hash es compatible con la implementación observada, pero no existe autenticación legacy en cada login ni sincronización de contraseñas. Durante la convivencia, PHP y Calendar pueden aceptar hashes distintos. El hash/configuración reales no se verificaron; no implementar más algoritmos ni una autoridad única hasta confirmar formato/configuración y acordar qué ocurre cuando el password se cambia en cualquiera de los dos sistemas.

La activación ahora rechaza emails que retornan más de una cuenta (`LIMIT 2`) y devuelve error de credenciales genérico sin crear perfil ni identidad. Si Laravel devuelve el rol `admin`, Calendar conserva ese nombre y solicita `ADMIN` como metadata de revisión, pero no crea una asignación global automáticamente. Los permisos efectivos deben asignarse explícitamente en Calendar.

### Work logs y convivencia

Las mutaciones de registros shared existentes se basan ahora en el bridge server-side, incluso con el flag de nuevas altas desactivado. Un ID numérico sin bridge falla `NOT_FOUND`, sin intento contra `calendar_work_logs`. Para el start en modo transitorio, una identidad Control Horario provoca un SELECT transaccional sobre `work_logs`; si hay fila con `active_key` no nulo (o falla esa comprobación), no se crea una fila Calendar.

Este check mejora el caso de una jornada PHP ya activa, pero no hace atómica una carrera entre el SELECT de Calendar y un start simultáneo de PHP. Mientras el flag esté apagado y existan altas independientes en PHP, la única garantía completa es una transición de altas compartidas a `work_logs` con sus constraints reales. No se afirma garantía cross-app basada solo en tests mock.

### Cambios y evidencia

- Plan de trabajo: `docs/superpowers/plans/2026-10-29-registro-tarea-unification.md`.
- Pruebas focalizadas después de los cambios: 44 passed en 6 archivos de test. Suite completa: 406 passed, 3 skipped, 100 archivos. Las integraciones DB se mantuvieron apagadas; no equivale a validación de DB ni de runtime.
- El mapeo de roles legacy no otorga privilegio global durante activación; acceso administrativo requiere asignación/scope en Calendar.
- TypeScript, lint y `git diff --check`: PASS. Build no ejecutado. Node 24.18.0; repo requiere 22.x.
- Sin acceso a DB, migraciones, seeds, datos reales, cambios de contraseñas, deploy, commit o push.
- Siguiente paso seguro: obtener un dump/fixture de desarrollo sanitizado o instancia aislada del esquema Laravel, confirmar hash/roles/DDL y ejecutar pruebas cruzadas allí antes de habilitar writes en cualquier entorno compartido.
