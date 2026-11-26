# Auditoría integral de Calendar IMADA

**Fecha:** 29 de octubre de 2026
**Alcance:** código, reglas de negocio, persistencia, autorización, Registro de Tarea, convivencia con Control Horario, notificaciones, archivos y operación.
**Modo:** solo lectura. No se conectó a MySQL/MariaDB, no se ejecutaron tests/build/lint, no se modificó el esquema ni se consultaron datos remotos.
**Estado inicial:** rama master, HEAD 9f22291, con cambios rastreados y archivos nuevos preexistentes. Este informe no atribuye esos cambios a la auditoría.

## 1. Resumen ejecutivo

Calendar es una aplicación Next.js con autenticación propia basada en credenciales y NextAuth, permisos RBAC persistidos en tablas Calendar, Prisma como acceso principal a MySQL/MariaDB y Server Actions como límite de mutación. El producto reúne planificación de actividades, administración/accesos, Registro de Tarea y metadatos de integración/notificación.

La decisión de persistencia para nuevas jornadas compartidas existe en código: con CONTROL_HORARIO_WORK_LOG_WRITES_ENABLED=true, Calendar inserta la jornada en work_logs y la relaciona con la actividad mediante calendar_control_horario_work_log_links. El SQL parametrizado y los metadatos Calendar participan en una transacción Prisma interactiva cuando la URL externa coincide con el host, puerto y esquema de DATABASE_URL. Con el flag apagado, el start conserva temporalmente el writer propio de Calendar que inserta en calendar_work_logs. El historial combina ambos orígenes y sus enlaces transportan un discriminador explícito.

**No fue posible verificar el estado vivo de la base de datos.** El archivo local .env apunta estáticamente a un host remoto y al esquema controlhorario_imada; no se abrió conexión ni se leyeron tablas, índices o _prisma_migrations. Por tanto, esta auditoría confirma arquitectura y contratos exigidos por el código, pero no confirma que la base configurada sea producción, que contenga las tablas mencionadas ni que las migraciones activas estén aplicadas.

### Hallazgos prioritarios

1. **CRÍTICO / P1 — coexistencia con flag apagado:** el start en modo transición comprueba jornadas activas en calendar_work_logs, no en work_logs. Una persona con jornada abierta en Control Horario puede iniciar otra jornada Calendar-only, creando fuentes paralelas. Además, el read model de jornada activa solo muestra el registro externo si existe un bridge Calendar.
2. **CRÍTICO / P1 — rollback detiene mutaciones de jornadas compartidas existentes:** save, finish y complete clasifican como shared un ID numérico solo cuando el flag está activo. Apagar el flag puede enviar una jornada externa por la ruta Calendar, que espera un CUID. Separar selección de origen de la autorización para nuevas altas.
3. **P1 — secreto NextAuth con fallback fijo:** si falta NEXTAUTH_SECRET, el código usa un valor constante de desarrollo sin una guardia visible que falle cerrada fuera de desarrollo. Riesgo de configuración en el código; no se verificó el valor real del entorno.
4. **P2 — error de inbox se presenta como estado vacío:** el layout convierte cualquier fallo de lectura de notificaciones en unreadCount=0 e items=[], ocultando errores de DB/servicio.
5. **P2 — estado live de migraciones/schema desconocido:** el repo tiene un árbol MySQL activo y otro histórico PostgreSQL. Docker aplica prisma migrate deploy al iniciar; la migración bootstrap contiene DML de catálogos Calendar. No se ejecutó migración ni se consultó historial aplicado.
6. **P2 — schema guard incompleto:** verifica tablas Laravel y algunas columnas/índices de work_logs, no todas las columnas requeridas por los demás resolvers/readers/writer. El contrato comentado no se revalidó con DDL actual.
7. **P2 — contexto de ingeniería con deriva:** existen contradicciones sobre adapter Prisma, migraciones, roles seed e inbox/E2E.

### Hechos y límites

| Afirmación | Estado | Evidencia / límite |
|---|---|---|
| Prisma declara MySQL y el repo incluye migraciones MySQL activas | Confirmado por código | prisma/schema.prisma:5-7; prisma.config.ts:5-20 |
| El .env local apunta a host remoto y base controlhorario_imada | Confirmado solo por lectura estática | Secretos ocultos. El ambiente no se pudo identificar como producción. |
| La DB remota responde y contiene el schema esperado | No verificado | No hubo conexión de red. |
| work_logs es la tabla externa consultada/escrita por el adapter | Confirmado por SQL del código | Existencia y DDL actual no verificados. |
| Migraciones activas aplicadas o pendientes | No verificado | No se consultó _prisma_migrations. |
| Shared writes usa una transacción real | Confirmado bajo condición | SQL usa executor de transacción Prisma; no se probó la conexión real. |

## 2. Método, límites y estado inicial

- Inspección estática de AGENTS, documentos .ai, package.json, src/, prisma/, Docker, tests y configuración E2E.
- Lectura de presencia/nombres de variables, ocultando todos los valores secretos.
- Revisión de rutas, acciones, modelos Prisma, queries, migraciones versionadas y contradicciones documentales.
- No se ejecutó SQL, migraciones, seed, tests, lint, typecheck, build, servidor ni navegador.
- No se consultaron datos de usuarios ni se hizo ninguna operación de DB.

El checkout ya tenía modificaciones en páginas, acciones, features, tests, pool/conexión, modelos de lectura y documentación nueva. Se preservaron. Las referencias de línea de este documento corresponden al checkout inspeccionado y pueden desplazarse.

## 3. Construcción de la aplicación

| Capa | Dependencias/config observadas | Responsabilidad |
|---|---|---|
| Runtime/UI | Next 16.2.10, React 19.2.3, TypeScript 5.9.3 | App Router; RSC y Server Components para lectura; Client Components bajo src/features. |
| Persistencia | Prisma 7.8, @prisma/adapter-mariadb, MariaDB driver 3.5.x | Prisma gobierna tablas Calendar. El SQL de Control Horario queda en un adapter explícito. |
| Auth | NextAuth 4.24, Credentials, JWT, bcrypt | Autenticación Calendar; reconsulta del usuario en callbacks/acciones. |
| Validación | Zod 4.4 | Validación server-side de payloads. |
| UI | Tailwind y primitives ShadCN/Radix | Calendar, actividades, Registro de Tarea, team, settings, auth y notificaciones. |
| Email/PDF | Resend 6.x; pdf-lib 1.17 | Outbox con retry; PDF de registro completado. |
| Tests | Vitest 4.1, Testing Library, Playwright 1.61 | Unit/componentes, DB opt-in y una prueba Playwright de ambiente opt-in. |

Las versiones son lo declarado en package/lockfile, no una verificación del runtime desplegado.

Estructura:

- src/app/: rutas App Router, páginas, Server Actions y route handlers.
- src/app/actions/: mutaciones de actividad, work logs, administración y autorización.
- src/features/: componentes cliente por dominio.
- src/components/: shell y primitives/patrones de producto compartidos.
- src/lib/: auth, permisos, Prisma, adapters SQL, read models, notificaciones, correo, PDF, storage y reglas.
- prisma/schema.prisma: modelos Calendar con mapeos físicos calendar_*.
- prisma/migrations-mysql/: migraciones activas según config.
- prisma/migrations/: árbol histórico PostgreSQL.
- .ai/: instrucciones y contexto con contradicciones señaladas más adelante.

### Flujo de request y mutación

1. Página server obtiene sesión y usuario Calendar.
2. Read model filtra por scope y prepara datos serializables.
3. Client feature envía payload a Server Action.
4. Action valida Zod, sesión, permiso efectivo, scope/ownership y referencias.
5. Prisma ejecuta mutación y auditoría en transacción. SQL shared puede participar solo si la DB es compatible.
6. Outbox/in-app se encolan desde la transacción; dispatch de correo puede reintentarse.
7. Se revalidan rutas y UI recibe resultado visible.

## 4. Rutas y módulos

| Ruta | Función observada | Protección/origen |
|---|---|---|
| / | Entrada a agenda. | Layout autenticado. |
| /dashboard | Redirige a /calendar?view=agenda. | Layout y permiso de agenda. |
| /calendar | Agenda, mes, semana, técnicos, creación y detalle contextual. | Server page + read model. |
| /activities | Alias que redirige a agenda. | Layout autenticado. |
| /activities/[activityId] | Comprueba activity:read y redirige al detalle Calendar. | Handler server. |
| /work-logs | Registro, activa, historial y detalle source-qualified. | Permisos WorkLog y ownership. |
| /team | Usuarios, roles, acceso, scopes y disponibilidad. | Permisos efectivos. |
| /settings | Territorios, clientes y roles/catálogos. | Acceso administrativo. |
| /login, /access-pending, /change-password | Auth, acceso pendiente y contraseña. | Auth/proxy y validación server. |
| /api/auth/[...nextauth] | Sesión y Credentials. | NextAuth. |
| /api/health | SELECT 1; no prueba todos los schemas. | No se invocó. |
| /api/jobs/notifications | Procesa recordatorios/outbox con bearer secret; GET y POST tienen efectos. | Internal/job. No se invocó. |
| /api/notifications | Inbox del usuario actual. | userId sale de la sesión. |
| APIs de adjuntos | Presign, descarga autenticada y capability de email. | Source/ownership explícitos; no invocadas. |
| /api/work-logs/export | Exporta historial permitido. | Auth/permisos; no ejecutado. |
| /e2e-action-probe | Herramienta interna que puede mutar. Requiere E2E_TEST_MODE=1 y ADMIN global. | No es módulo de producto; no se probó. Mantener apagada fuera de entorno E2E autorizado. |

El inventario deriva del código; no demuestra disponibilidad en browser/runtime.

## 5. Reglas de negocio

### Actividades

- La actividad tiene título, start/end, país, tipo, estado, prioridad y creador; team, cliente, asignado, descripción y referencia pueden ser opcionales conforme al schema/validación.
- Actions de create/update comprueban referencias, permisos, scope, asignación y conflictos.
- El conflicto temporal usa intervalos semiabiertos; COMPLETED y CANCELLED se excluyen; BLOCKED sigue ocupando intervalo (src/app/actions/activities.ts:183-203).
- Cancelación tiene action explícita, no debe tratarse como update de estado genérico (src/app/actions/activities.ts:578-654).
- Comentarios tienen actor y audit (src/app/actions/activities.ts:656-705).
- Recurrencia DAILY/WEEKLY/MONTHLY expande hasta 60 ocurrencias (src/lib/activities/schedule.ts:8-43); la guía documenta edición individual de ocurrencia como distinta de editar la serie (.ai/BUSINESS_RULES.md:160).
- workLogStatusOverrideAt registra una intervención que frena el sync automático; action administrativa explícita puede resincronizar (prisma/schema.prisma:387-389).

### Activity ↔ WorkLog

- Una actividad puede no tener jornada.
- Calendar WorkLog usa activityId opcional unique; la jornada externa se une con bridge independiente.
- Start valida estado, permiso, absence de link/worklog, identidad y mapping; crea la fila, bridge, audit, sync y notificaciones.
- Transición automática: IN_PROGRESS/COMPLETION_PENDING de jornada → Activity IN_PROGRESS; COMPLETED → Activity COMPLETED; CANCELLED sin mapping automático confirmado.
- Override administrativo bloquea cambios automáticos hasta resincronización explícita.

### Registro de Tarea

| Acción | Calendar-only con flag false | Shared con flag true |
|---|---|---|
| Start | Inserta calendar_work_logs; modo transición. | Inserta work_logs y bridge Calendar. No fallback ante error. |
| Save | Actualiza la fila Calendar. | Actualiza la fila shared por bridge. Mismo ID. |
| Finish | Graba end/duración y estado pendiente. | Actualiza work_logs, completion_pending y duración calculada server-side. |
| Complete | Actualiza Calendar, actividad y outbox. | Misma work_logs, completed_at, status completed, active_key null, sync y PDF/outbox. |
| Cancel | Contrato soportado en Calendar. | Rechazado/no soportado; no inventar estado Laravel cancelled. |
| Attachment | metadata calendar_work_log_attachments + R2. | metadata work_log_attachments + R2 cuando source/flag lo permiten. |

Server calcula identidad, estado, duración y timestamps. El navegador no debe autorizar user_id, legacyUserId, active_key, status, work_date ni duración.

## 6. Autenticación y RBAC

- Credentials Calendar con JWT y bcrypt; login attempts bloquea tras 5 fallos en 15 min (src/lib/auth.ts:58-135; src/lib/login-attempts.ts:5-36).
- Callbacks reconsultan al usuario y estado; Server Actions también vuelven a verificar permiso.
- El proxy comprueba sesión/redirect; no reemplaza autorización de recurso.
- Effective permissions combinan role assignments, permisos de rol, overrides y scope GLOBAL/COUNTRY/TEAM; DENY aplicable prevalece (src/lib/authorization/effective-permissions.ts:38-129).
- Listados filtran por alcance antes de serializar; acciones comprueban permiso/resource y ownership (src/lib/permissions.ts:53-141; src/lib/work-logs/policy.ts:11-64).
- La gestión administrativa exige rol ADMIN y permiso global, no solo una etiqueta.
- La documentación exige assignment para ACTIVE; el código permite ACTIVE con assignment o LegacyIdentity (src/lib/auth.ts:20-25,44-55). Intención probable: transición histórica de lectura; aclarar permisos reales antes de cambiar.
- El layout da acceso a navegación de Work Logs al usuario con LegacyIdentity; eso no equivale a permiso de mutación (src/app/(app)/layout.tsx:21-25).
- El código tiene NEXTAUTH_SECRET con fallback fijo local-dev (src/lib/auth.ts:58-63). Confirmar fail-closed en entornos no development.
- Seed define ADMIN/TECNICO; docs nombran LIDER/COORDINADOR/AUDITOR. Roles personalizados en DB son posibles; no se inspeccionaron datos.

## 7. Persistencia real según código

### Configuración

- prisma/schema.prisma:5-7 selecciona MySQL.
- prisma.config.ts:5-20 selecciona prisma/migrations-mysql para migración; DIRECT_DATABASE_URL y luego DATABASE_URL. Shadow DB es para operaciones de generación/verificación, no es la DB compartida runtime.
- src/lib/prisma.ts:1-30 usa PrismaMariaDb y DATABASE_URL con singleton de proceso.
- mariadb-pool-config.ts:1-56: default pool limit 8, minimum idle 0. mariadb-pool.ts mantiene pool del driver por DSN/proceso. Prisma adapter tiene su propio pool; 8 no es necesariamente el total.
- ControlHorario URL de reader: CONTROL_HORARIO_DATABASE_URL → LEGACY_DATABASE_URL → DATABASE_URL (connection.ts:18-40).
- Shared write comprueba mismo host/port/path que DATABASE_URL (connection.ts:43-66).
- La lectura estática de .env encontró DATABASE_URL y DIRECT_DATABASE_URL con host remoto/schema controlhorario_imada. Se ocultaron credenciales. No se afirmó que sea producción ni se conectó.

### Qué persiste dónde

| Datos | Tabla | Propietario |
|---|---|---|
| Usuario Calendar, credenciales, RBAC, catálogos, actividades, comentarios, availability | calendar_* | Calendar/Prisma |
| Jornada Calendar transitoria | calendar_work_logs (CUID) | Calendar histórico/transición |
| Attachments Calendar | calendar_work_log_attachments | Calendar metadata; bytes en R2 |
| Jornadas compartidas nuevas con flag activo | work_logs (BIGINT UNSIGNED) | Contrato compartido Laravel/Control Horario |
| Attachments compartidos | work_log_attachments | Laravel metadata; bytes en R2 |
| Activity → external work log | calendar_control_horario_work_log_links | Bridge Calendar, sin FK Laravel |
| Calendar user → external user | calendar_legacy_identities | Mapping Calendar |
| Inbox/outbox/audit | calendar_notifications, calendar_email_notifications, calendar_audit_logs | Calendar |

### Migraciones

- Árbol MySQL activo: prisma/migrations-mysql y migration lock provider mysql.
- Árbol prisma/migrations conserva PostgreSQL histórico, no seleccionado por el config del checkout.
- Migraciones relevantes: baseline 20260901150000, audit protection, bootstrap 20260902100000, activity sync 20260904051421, identities 20260910183232, link 20260924170430, notification metadata 20260924183000.
- Bootstrap contiene INSERT/UPSERT en catálogos Calendar.
- Dockerfile corre prisma migrate deploy antes de iniciar app; deploy puede aplicar pendientes.
- Ninguna migración se ejecutó. _prisma_migrations no se consultó. No se afirma applied/pending/drift.
- Prisma modela 31 nombres calendar_* según @@map estático; no es conteo de tablas vivas.
- Prisma no gobierna users/contacts/client_locations/work_logs/work_log_attachments Laravel.

## 8. Modelos y relaciones principales

| Modelo | Campos/relaciones | Evidencia |
|---|---|---|
| User | CUID, email, name, accessStatus, timezone; roles, identity, activities, notifications, work logs | prisma/schema.prisma:71-96 |
| LegacyIdentity | userId unique; source + legacy ID/email unique; ID externo almacenado como string | :111-129 |
| Activity | título/fechas/all-day/país; team/cliente; type/status/priority; assignee/creator; series/comments/reminders; WorkLog/bridge; override | :356-399 |
| Calendar WorkLog | CUID; user/activity/territorio/customer; workDate/timezone/start/end/duration/status/activeKey; reference/location/description; attachments/legacy fields | :402-444 |
| Calendar WorkLogAttachment | CUID y metadata R2 | :447-466 |
| ControlHorarioWorkLogLink | activity unique; workLogId BigInt Unsigned unique; FK solo a Activity | :469-482 |
| Notification | userId, kind/entity/href/dedupe, text, readAt | :545-563 |
| EmailNotification | outbox, dedupe, recipients, retry, provider/status | :566-587 |
| AuditLog | actor, entidad, acción, metadata, fecha | :590-600 |

## 9. Adapter Control Horario

### Resolver identity/customer

Flujo identity obligatorio: sesión Calendar → calendar_users.id → calendar_legacy_identities → legacyUserId → validar users.id/is_active por SQL parametrizado. No se acepta legacyUserId desde cliente y nunca se usa CUID Calendar como user_id Laravel (identity-resolver.ts:43-80).

Cliente/ubicación requiere mapping explícito desde datos Calendar a contacts.id/client_locations.id. No crea contactos legacy automáticamente; sin mapping se rechaza inicio con error claro (customer-resolver.ts:20-70).

### Reader/writer

- Reader server-only, SQL SELECT-only, parámetros ?; lee work_logs y joins users, contacts, client_locations, adjuntos. Schema guard no ejecuta DDL.
- Writer central en src/lib/control-horario/work-log-writer.ts; SQL parametrizado; no se distribuye en Server Actions.
- Writer usa transaction executor Prisma interactivo; el mismo transaction abarca external work_logs y metadata Calendar cuando connection compatibility pasa.
- Esquema requerido por work_logs según SELECT/INSERT/UPDATE: id, user_id, client_id, client_location_id, work_date, timezone, started_at, ended_at, duration_minutes, status, completed_at, active_key, machine_reference, location, description, created_at, updated_at.
- work_log_attachments requiere id, work_log_id, user_id, upload_uuid, object_key, reference_url, original_name, mime_type, size_bytes, etag y timestamps usados.
- Son columnas requeridas por código, no DDL inspeccionado.

### Contrato status / active_key

Calendar IN_PROGRESS → legacy in_progress; COMPLETION_PENDING → completion_pending; COMPLETED → completed. CANCELLED se rechaza sin contrato confirmado.

active_key builder produce user:<legacyUserId>; al complete se limpia. El unique index, nullable real, semántica de clear y estado permitido no se comprobaron en servidor. El guard debe comprobar la DDL exacta en DB development autorizada.

### Flag y rollback

- CONTROL_HORARIO_WORK_LOG_WRITES_ENABLED server-only; unset false; acepta true/false solamente (connection.ts:18-40; src/lib/env.ts:7).
- False: start Calendar transitorio.
- True: nuevos starts van work_logs. Si schema/identity/mapping/SQL/transaction falla, error explícito; sin fallback Calendar.
- Apagar flag detiene nuevos shared starts y no copia filas hacia Calendar.
- Riesgo actual: el flag también forma parte de la selección shared para save/finish/complete de IDs numéricos; rollback degrada mutación de las filas ya creadas.

## 10. Lecturas e historial

Los links de detalle usan referencias explícitas calendar:<id> / control_horario:<id>. El view model mantiene source y sourceId, de manera que ID numérico 71 no se confunda con CUID Calendar.

El historial combina Calendar y legacy; aplica scope/ownership server-side; serializa y ordena. Límites observados:

- filtros customerId y CANCELLED deshabilitan inclusión legacy (src/lib/work-logs/read-model.ts:463-466);
- ventana por fuente max 1000 antes de merge/pagination (líneas 460-462), con posibilidad de páginas vacías aunque el total anuncie más registros;
- solo se deduplica el legacy record repetido entre resultado/highlight, no se cotejan semánticamente filas entre almacenes;
- error por schema ausente reconocido puede representarse como ausencia de fuente; otros errores deben propagarse.

Export/historial no se ejecutaron. No asumir que cada filtro tiene equivalencia completa entre los dos sistemas.

## 11. Notifications, email y audit

- calendar_notifications es inbox; readAt es autoridad de leído/no leído; cada query filtra userId de sesión.
- calendar_email_notifications es outbox con dedupeKey, TO/CC, status, intentos, nextAttemptAt, lease, providerId y error.
- calendar_audit_logs captura cambios de dominio.
- In-app normalmente excluye actor y va a usuarios afectados; Email tiene TO/CC diferente. Admins se resuelven con RBAC/scope y dedupe; no hardcodear direcciones.
- Activity created: responsable TO y admins relevantes CC; responsable in-app, excluyendo actor.
- Updated/status/cancel: usuarios afectados y admins scope por email; in-app a afectado no-actor.
- Reassign: nuevo responsable TO; admins scope CC; inbox al nuevo/anterior no actor.
- Comment: responsable/creador afectados; no al autor; admin solo cuando contrato lo requiere.
- Reminder: responsable, dedupe/timezone.
- WorkLog autosave/draft no genera correo por cada save. Completed: técnico + admins relevantes CC; in-app técnico y creador aplicable; PDF requerido.
- Admin update al técnico. Welcome/role/access al usuario; password reset nunca deja secreto persistido en outbox/log.
- Dispatcher hace claim/lease y retries hasta seis intentos con backoff; completed necesita PDF antes de enviar (src/lib/notifications/dispatcher.ts:22-24,42-111,114-220).
- E2E override de destinatarios se aplica en boundary de envío final (src/lib/email/resend.ts:39-76); no hubo correo real en esta auditoría.
- Layout traga errores de inbox como cero no leídas (src/app/(app)/layout.tsx:18-27), riesgo de observabilidad.

## 12. Adjuntos, R2 y PDF

- DB persiste metadata; R2 almacena bytes.
- Calendar metadata: calendar_work_log_attachments. Shared metadata: work_log_attachments.
- Presign y download usan source explícito, auth/ownership/capability; no inferir source por forma numérica del id.
- En la ruta shared se inserta metadata antes de confirmar PUT en R2; una carga fallida puede dejar metadata huérfana.
- PDF: src/lib/work-logs/pdf.ts, branded IMADA, fechas formateadas y estados legibles; JPEG/PNG embebidos si se proporcionan bytes. PDF/documento/video se describen/enlazan; no se renderizan como imagen.
- Filename de completed PDF: registro-de-tarea.pdf.
- El builder puede continuar sin logo si falla la lectura del asset; hacer el fallo observable o rechazar PDF de completed con branding incompleto.
- R2, MIME, límites reales, descarga, PDF y visualización no se probaron.
- formatters.ts normaliza IMADA — Control Horario a IMADA en presentación sin tocar fila histórica.

## 13. Discrepancias documentales

| Tema | Documentos .ai | Código actual |
|---|---|---|
| Adapter/DB | ARCHITECTURE nombra PrismaPg junto con MySQL | datasource mysql y MariaDB adapter |
| Migraciones | DATABASE conserva instrucciones PostgreSQL / pendientes | config activa migrations-mysql |
| Roles | docs describen ADMIN/LIDER/COORDINADOR/TECNICO/AUDITOR | seed contiene ADMIN/TECNICO; roles dinámicos posibles |
| Login ACTIVE | docs requieren role assignment | auth acepta assignment o LegacyIdentity |
| Inbox | PROJECT_CONTEXT dice que no existe inbox in-app | tabla, endpoint, UI y layout existen |
| Playwright | DEVELOPMENT_GUIDE afirma e2e borrado | config y environment.spec existen; parte de scripts DB no está presente |

Actualizar contexto como trabajo separado, preservando historia y verificando deployment cuando proceda.

## 14. Riesgos/prioridades

| Nivel | Riesgo | Siguiente paso |
|---|---|---|
| **CRÍTICO P1** | Flag false puede crear Calendar work log aunque existe jornada activa Control Horario sin link. | Consultar active shared para identity válida antes de permitir nueva jornada, también en modo de transición. |
| **CRÍTICO P1** | Flag false dirige shared numeric IDs a writer CUID para save/finish/complete. | Source explícito para cada action; flag solo decide nuevas altas; test rollback con fila shared. |
| P1 | NEXTAUTH_SECRET tiene fallback fijo. | Fail-fast en no-development y test de configuración. |
| P2 | Inbox SQL error es indistinguible de empty. | Estado de error + log/telemetría segura. |
| P2 | Schema guard no valida contrato completo. | Checks read-only de columnas/tipos/índices en DB dev real. |
| P2 | DDL active_key/status no verificada. | Obtener DDL oficial y test de concurrencia fuera de producción. |
| P2 | Upload falla después de insertar metadata. | Estados de upload/compensación idempotente. |
| P2 | Historial filtros/paginación source incompletos para volumen. | Cursor/merge incremental y filtro equivalente; test >1000. |
| P2 | GET de job endpoint también procesa mutaciones. | POST-only para procesamiento; GET 405/health sin efectos. |
| P2 | N+1 de permisos en read models grandes. | Medir con dataset dev y batch/query count. |
| P2 | docs con drift. | Corregir fuente maestra tras validar el runtime. |
| P3 | Logo PDF puede fallar silenciosamente. | Gate de asset y prueba de render. |
| P3 | Node activo 24.18 frente a 22.x requerido. | Repetir validaciones en Node 22 disponible, sin cambiar entorno aquí. |

No ejecutar DDL, backfill, reconciliación o cambios de producción a partir de esta auditoría.

## 15. Dependencias de convivencia

- Cambio de columnas/estado/index en tablas Laravel puede afectar Control Horario y Calendar; Prisma no debe gobernarlas.
- No usar Calendar CUID para users.id, contacts.id, client_locations.id ni work_logs.id.
- Identidad/mappings incompletos deben bloquear, no inventar IDs ni crear contacto.
- active_key, status y completed_at deben coincidir con DDL y comportamiento Control Horario.
- Cambiar o cerrar URL, grants o pool puede romper lectura/escritura compartida.
- Apagar flag no debe hacer que shared rows se vuelvan inmutables; el código actual requiere corrección.
- Migraciones de startup pueden ejecutarse al despliegue; revisar SQL y estado aplicado antes del rollout.
- Cambios en identity/roles pueden afectar acceso legacy a historial incluso sin tocar tablas Laravel.

## 16. Plan seguro de validación y retiro futuro

1. Conseguir una DB de desarrollo con el esquema real Laravel y credenciales mínimas; identificar target sin exponer secretos.
2. Comparar DDL oficial contra las columnas/índices requeridos por reader/writer; verificar active_key unique/nullable y estados.
3. Ejecutar schema guard solo read-only.
4. Unit tests: identity válido/ausente/duplicado/inactivo; mapping customer/location; mapper bigint/estados/timezone; flag; source discriminator; no fallback.
5. Integration en DB aislada: insert+bridge en transacción; query compatible desde Control Horario; save/finish/complete misma fila; rollback/error; doble start/unique key; adjunto metadata.
6. Casos coexistencia: jornada activa iniciada desde Control Horario sin bridge y flag off; shared existente con rollback; historial de ambas tablas; filtros, paginación y export.
7. Comprobar que tests DB quedan SKIPPED explícitamente si falta URL de DB aislada; no reportarlos pass.
8. Preflight Node 22: test/typecheck/lint/build con scripts revisados para descartar seeds/migraciones implícitas.
9. E2E en ambiente de test: email containment, R2 de test, PDF abierto, attachment routes y UI. No usar producción por inferencia del .env.
10. Rollout gradual con flag; métricas/conflictos; rollback solo detiene nuevas altas shared, preserva datos y permite seguir leyendo/actualizando los existentes.
11. Retirar Control Horario después de demostrar cobertura/parity, aprobar periodo operativo y resolver retención. Mantener lectura de histórico Calendar y auditoría; borrado/reconciliación sería otro proyecto con backup, autorización y reversa.

Ninguno de estos pasos de validación runtime se ejecutó en esta auditoría.

## 18. Seguimiento focalizado: identidad y convivencia (29 de octubre de 2026)

Este apartado corrige y amplía la fotografía estática anterior después de contrastar la autenticación y el ciclo de work logs directamente con el checkout. No se conectó a ninguna base de datos.

### Autenticación legacy: comportamiento confirmado

1. `activateLegacyAccount` localiza `users` por email, comprueba `is_active` y verifica el password contra `users.password` mediante `bcryptjs.compare`; la única compatibilidad explícita es normalizar en memoria el prefijo PHP bcrypt `$2y$` a `$2b$`.
2. Tras la activación se crea/actualiza `calendar_users`, se guarda `calendar_legacy_identities.legacyUserId` y se crea una nueva fila `calendar_user_credentials` con un hash bcrypt generado por Calendar a partir del password presentado. El hash legacy no se copia como hash de Calendar.
3. Los logins posteriores de NextAuth validan únicamente `calendar_user_credentials`; no consultan de nuevo Laravel. `changePassword` y `resetTemporaryPassword` modifican únicamente esa credencial Calendar.

Consecuencia: la activación permite entrar con la contraseña existente, pero desde ese momento hay dos hashes/autoridades que pueden divergir mientras PHP siga operativo. Un cambio de password en PHP no se refleja en Calendar; un cambio/reset en Calendar no se refleja en PHP. La compatibilidad real del algoritmo, configuración/cost y formato de la instalación no queda demostrada por el adaptador ni por unit tests. No se cambió este contrato por falta de evidencia suficiente para elegir una autoridad sin romper uno de los sistemas.

La búsqueda legacy por email ahora limita a dos resultados y falla de forma cerrada cuando hay más de una cuenta; la Server Action responde con error genérico de credenciales y no provisiona usuario/identidad. Esto evita seleccionar silenciosamente un `users.id` arbitrario, pero la resolución de duplicados sigue siendo administrativa.

### Roles de activación y acceso

Antes de este seguimiento, el código mapeaba cualquier rol legacy llamado `admin` a `ADMIN` global. Esta ejecución eliminó esa asignación automática porque no se verificó la semántica del RBAC Laravel: ahora se conserva `legacyRoleKey` y `requestedRoleKey=ADMIN` como indicio para revisión, pero no se crea una asignación privilegiada. El usuario puede establecer sesión por su identidad legacy y deberá recibir rol/scope Calendar explícitos para funciones protegidas. Las cuentas inactivas se rechazan antes de crear una identidad durante la activación.

### Persistencia y fixes locales de work logs

- La actividad es Calendar (`calendar_activities` vía Prisma); agendarla no crea automáticamente una jornada.
- Los nuevos registros comparten `work_logs` cuando se habilita el flag. Con el flag apagado se conserva el writer Calendar transitorio.
- Save/finish/complete ahora resuelven cualquier ID con forma numérica por `calendar_control_horario_work_log_links` dentro de la transacción y verifican ownership antes de escribir. El flag solo controla nuevas altas shared; al apagarlo, una fila shared ya enlazada sigue usando su writer. Sin bridge no se cae al writer Calendar.
- El start transitorio, para usuarios con identidad Control Horario, vuelve a resolver y validar la identidad y consulta `work_logs` dentro de la transacción antes del insert Calendar. Si encuentra `active_key` no nulo, bloquea la nueva jornada; un fallo de consulta también bloquea el insert.
- El SELECT usa el `legacyUserId` resuelto server-side y parámetros. El bloqueo evita la coexistencia simple con una jornada activa sin bridge, pero no serializa una creación simultánea iniciada desde PHP mientras el flag esté apagado. La garantía cross-app exige que las altas compartan la misma fila/constraint de `work_logs`.

Las correcciones se validaron con pruebas unitarias/mocks; no se validó el DDL, la concurrencia real ni la convivencia en runtime. No se ejecutaron migraciones, DML, operaciones de cuenta, ni despliegue.

### Estado de verificación de este seguimiento

- Vitest focalizado de activación, reader, configuración, writer y Server Actions: **44/44 passed**.
- Suite completa, con flags de integración forzados a apagado: **406 passed, 3 skipped; 100 archivos (97 passed, 3 skipped)**. No se conectó a DB.
- TypeScript (`pnpm exec tsc --noEmit`): **PASS**.
- Lint de archivos cambiados y `pnpm lint`: **PASS**.
- `git diff --check`: **PASS**.
- Node observado: **v24.18.0**; el proyecto requiere Node 22.x. No se cambió el entorno.
- Build: **no ejecutado**; este seguimiento se limitó a pruebas, chequeo estático y revisión de diff; no se afirma que esté validado.
- Los casos de ID numérico sin bridge, save/finish/complete con flag apagado, jornada shared activa e identidad ambigua tienen cobertura mock.
- La activación de una cuenta con rol legacy `admin` ya no crea `ADMIN` global automáticamente; el rol solicitado queda en metadata para una asignación administrativa explícita.
- Base real, hash/configuración PHP, duplicados/inactivos reales, esquema, índices, active key único y lecturas que PHP haría tras cada mutación: no verificados.
- Documento de implementación: `docs/superpowers/plans/2026-10-29-registro-tarea-unification.md`.

## 17. Estado de verificaciones y documentos

- Node observado: 24.18.0; proyecto declara 22.x; no se repitieron pruebas.
- Vitest: no ejecutado. Inventario estático: 99 archivos *.test.ts / *.test.tsx; no es conteo de casos.
- Integration DB: no ejecutado para evitar conexión/side effects.
- TypeScript, lint, build: no ejecutados. Build incluye prebuild/Prisma generate.
- Playwright: no ejecutado. La config default usa 127.0.0.1:0 y la prueba environment depende de E2E_BASE_URL explícita; no es recorrido E2E completo.
- DB schema/migration status: no verificados.
- Documentos nuevos esperados: este informe y docs/superpowers/audits/2026-10-29-calendar-imada-master-context.md.
- La lista de trabajo previo del checkout se conservó; no se editó ningún archivo existente.

## Referencias de código/documentos

- .ai/AGENTS.md, PROJECT_CONTEXT.md, BUSINESS_RULES.md, ARCHITECTURE.md, MODULES.md, PERMISSIONS.md, DATABASE.md, API_GUIDE.md, UI_GUIDE.md, DEVELOPMENT_GUIDE.md, CHANGELOG_CONTEXT.md.
- package.json, prisma/schema.prisma, prisma.config.ts, prisma/migrations-mysql/, prisma/migrations/, Dockerfile.
- src/lib/auth.ts, permissions.ts, authorization/effective-permissions.ts, prisma.ts, database/mariadb-pool*.ts.
- src/app/actions/activities.ts, work-logs.ts; src/lib/activities/, work-logs/, control-horario/, legacy-control-horario/.
- src/lib/notifications/, email/, work-logs/pdf.ts, storage/, src/app/api/, playwright.config.ts, e2e/.
