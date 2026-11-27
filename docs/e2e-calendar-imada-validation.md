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

## Validación local de hardening — 2026-09-24

| Comprobación | Resultado | Evidencia |
| --- | --- | --- |
| TypeScript | PASS | `pnpm exec tsc --noEmit` sin errores. |
| Lint | PASS | `pnpm lint` sin errores ni advertencias. |
| Unitarias / integración local | PASS | `pnpm test`: 316 pruebas aprobadas; 2 omitidas de integración compartida por no haber una base Control Horario de pruebas configurada. |
| Build | PASS | `pnpm build` completó con Next.js 16.2.10. |
| Diff | PASS | `git diff --check` sin errores de whitespace. |
| PDF sintético | PASS | Se generó y renderizó localmente un PDF multipágina de prueba: logo IMADA, estado legible, fechas formateadas y enlaces seguros para archivos no visuales. |
| Playwright | SKIPPED | La configuración histórica referenciaba archivos eliminados. Se sustituyó por una suite opt-in: sin `E2E_BASE_URL` no inicia servidor ni toca la base de datos; la corrida queda omitida explícitamente. |

La validación se ejecutó con Node 24.18.0 porque Node 22 no está instalado en el host, aunque el proyecto declara Node 22.x. Antes de un despliegue debe repetirse con Node 22.

## Validación final en desarrollo — 2026-09-24

> Esta sección sustituye el estado anterior de "migración pendiente". Se
> ejecutó exclusivamente contra `sys_control_horario_calendar_dev`; producción
> no fue consultada para escribir ni recibió migraciones, datos o despliegues.

| Campo | Resultado |
| --- | --- |
| Runtime | Node `v22.23.2`, obtenido temporalmente sin modificar dependencias del proyecto. |
| URLs usadas | Valores locales comentados de desarrollo, inyectados solo al proceso de validación. No se modificó `.env`. |
| Flag shared writes | `false` durante todas las pruebas. |
| Override de correo | Solo presente en el proceso de la prueba de contención; no se despachó ningún correo. |
| Estado Prisma posterior | 7 migraciones detectadas; schema de desarrollo sincronizado. |

### Revisión de migración y SQL exacto

Archivo revisado: `prisma/migrations-mysql/20260924183000_add_notification_inbox_metadata/migration.sql`.

```sql
-- Additive Calendar-only metadata for the in-app notification inbox.
-- No Laravel table or existing column is altered or removed.

-- AlterTable
ALTER TABLE `calendar_notifications`
    ADD COLUMN `kind` VARCHAR(64) NULL,
    ADD COLUMN `entityType` VARCHAR(64) NULL,
    ADD COLUMN `entityId` VARCHAR(191) NULL,
    ADD COLUMN `href` VARCHAR(2048) NULL,
    ADD COLUMN `dedupeKey` VARCHAR(191) NULL;

-- CreateIndex
CREATE UNIQUE INDEX `calendar_notifications_dedupeKey_key` ON `calendar_notifications`(`dedupeKey`);

-- CreateIndex
CREATE INDEX `calendar_notifications_userId_createdAt_idx` ON `calendar_notifications`(`userId`, `createdAt`);
```

Conclusión: la migración es aditiva y reversible mediante eliminación manual
de los dos índices y las cinco columnas nuevas **solo si una futura revisión lo
autoriza**. No contiene `DROP`, `DELETE`, `UPDATE`, `TRUNCATE`, cambio de tipo,
FK ni referencia a tablas Laravel.

Antes de aplicarla, `calendar_notifications` tenía 0 filas, sus seis columnas
originales y los índices `PRIMARY` y `calendar_notifications_userId_readAt_createdAt_idx`.
Después de `prisma migrate deploy` en desarrollo se verificaron las cinco
columnas nullable con `DEFAULT NULL`, el índice único de `dedupeKey`, el índice
`userId, createdAt` y el registro aplicado en `_prisma_migrations`. MariaDB
permite múltiples `NULL` en el índice único, por lo que las filas históricas
con metadata ausente siguen siendo compatibles.

### Flujo funcional controlado de la bandeja

La prueba `tools/notification-inbox.integration.test.ts` se ejecuta en MariaDB
desechable con `IMADA_ISOLATED_QA=1` e `IMADA_ISOLATED_DATABASE_QA=1`.
Verifica la URL local y el marcador del esquema antes de crear cuentas
`@example.invalid`. Reproduce los eventos, el aislamiento de la bandeja,
la lectura individual y masiva y la deduplicación del outbox. La prueba no
envía correo ni escribe en tablas Laravel. La tabla siguiente conserva el
resultado histórico de la ejecución en desarrollo.

| Entidad | ID de desarrollo | Resultado |
| --- | --- | --- |
| Actividad | `cmug2t4sw0000v6ocsmqsrtbq` | Creada, actualizada, puesta en progreso y comentada. |
| Notificaciones in-app | `cmug2t6ue0003v6ocn642bvat`, `cmug2t9n60006v6octbpy1xrr`, `cmug2tcae0009v6ocl3k9e4ds`, `cmug2tf0b000dv6ocxhbxr7cf` | Creadas para el responsable, enlazadas internamente y marcadas leídas. |
| Outbox | `cmug2t6jw0002v6oclmivyb5f`, `cmug2t9cx0005v6och5i8cf9s`, `cmug2tc0a0008v6oc4enj0kp1`, `cmug2tepw000cv6ocwim9dt3r` | Se verificaron primero como `PENDING` y luego se dejaron `SKIPPED` con nota E2E para impedir que un worker de desarrollo los envíe posteriormente. |
| Auditorías | `cmug2t5390001v6ocbjx7k85e`, `cmug2t7u60004v6octdeb479o`, `cmug2tamb0007v6ocak0po27r`, `cmug2td5h000bv6octzasyfv9` | Una por crear, actualizar, cambiar estado y comentar. |
| Notificaciones visuales | `c5576d4c0c96a42ef92fe4be7`, `c8012f427703045159223a5f7`, `c690bea15242f43088ece860e` | Se crearon solo en desarrollo para comprobar badge, abrir, navegar, leer una y leer todas. Todas quedaron leídas. |

Comprobaciones aprobadas: badge/unread mediante el read model, aislamiento
server-side (el actor no ve ni puede actualizar la notificación del
responsable), lectura individual, lectura de todas, enlaces internos de
actividad y deduplicación. Se añadieron dos defensas de enlace: los valores
nuevos se limitan a rutas Calendar permitidas y las filas históricas se
sanitizan de nuevo al leerlas; no se permite `javascript:`, origen externo ni
rutas arbitrarias.

La comprobación de navegador local autenticada con `it1@combilift.es` confirmó
además: campana con contador `1` y después `2`, dropdown de escritorio con
fecha legible y contenido de los eventos, navegación interna de una actividad
(`activities/<id>` redirige de forma intencional al panel de Agenda), descenso
del contador al abrir una notificación y el estado **Todo al día** tras usar
**Marcar todas como leídas**. La interfaz móvil/Drawer está cubierta por la
prueba del componente; no se realizó navegación móvil en un navegador externo.

### Matriz funcional de desarrollo

| Paso | Resultado | Evidencia |
| --- | --- | --- |
| Crear actividad | PASS | Actividad E2E y auditoría creadas en Calendar. |
| Email de actividad | PASS (outbox) | Cuatro filas `PENDING`; proveedor no invocado. |
| In-app de actividad | PASS | Cuatro notificaciones y aislamiento por `userId`. |
| Actualización / estado / comentario | PASS | Eventos, auditorías, outbox e inbox verificados. |
| Leer una / leer todas | PASS | `readAt` actualizado solo para el propietario. |
| Responsive dropdown/drawer | PASS (tests de componente) | La UI usa menú en escritorio y Drawer en móvil; la prueba de navegador externa permanece opt-in. |
| Inicio / guardado / finalización / completado compartido | BLOCKED | La base dev no contiene `users`, `contacts`, `client_locations`, `work_logs` ni `work_log_attachments` de Laravel. No se simularon ni recrearon. |
| Imagen, documento y vídeo shared / R2 | BLOCKED | Depende del esquema shared real y de un runtime autorizado de almacenamiento. |
| PDF y correo final shared | PASS (unitario) / BLOCKED (integración) | El PDF sintético y los templates pasan; no hay jornada shared real en dev. |
| Historial / export shared | BLOCKED | Requiere una fila real de `work_logs`. |

### Verificaciones Node 22 posteriores a migración

| Comando | Resultado |
| --- | --- |
| `pnpm test` | PASS — 321 aprobadas, 3 omitidas (incluye pruebas que requieren un entorno integrado explícito). |
| `pnpm exec tsc --noEmit` | PASS |
| `pnpm lint` | PASS |
| `pnpm build` | PASS — Next.js 16.2.10 |
| `pnpm test:e2e` | SKIPPED — 1 prueba opt-in; no se proporcionó `E2E_BASE_URL`. |
| `git diff --check` | PASS |
| `prisma migrate status` | PASS — schema de desarrollo actualizado. |

## Preparación de rollout — pendiente de autorización de producción

Estado: **NOT READY para certificar escrituras compartidas**. La bandeja y la
migración Calendar fueron validadas en desarrollo, pero falta una base de
desarrollo que contenga el esquema Laravel real para comprobar el ciclo
`start → save → finish → complete`, adjuntos shared, lectura desde ambas apps y
PDF/correo sobre una fila `work_logs` real.

Cuando exista esa base, el rollout debe seguir este orden:

1. Crear restore point/backup lógico de producción y confirmar ventana de bajo tráfico.
2. Revisar de nuevo el SQL anterior y aplicar únicamente esta migración Calendar con `prisma migrate deploy`.
3. Ejecutar `prisma migrate status`, inspeccionar `calendar_notifications` y hacer smoke test autenticado de la campana.
4. Desplegar el código ya verificado con `CONTROL_HORARIO_WORK_LOG_WRITES_ENABLED=false`.
5. En una prueba E2E posterior y autorizada, activar temporalmente el flag shared y el override final de correo, validar una sola jornada marcada y volver ambos flags a deshabilitados.
6. Verificar health, outbox, logs estructurados y ausencia de escrituras nuevas en `calendar_work_logs` durante el flujo shared.

No se realizó commit, push, despliegue ni modificación de producción durante
esta validación.

## Cierre de migración de producción — 2026-09-25 UTC

> Esta sección sustituye solamente la afirmación anterior de que producción no
> había recibido la migración de la bandeja. No se desplegó código ni se
> ejecutó el E2E de producción.

### Pre-flight y aplicación

Se ejecutó una preflight de solo lectura contra la base compartida de
producción configurada para Calendar. Prisma informó una única migración
pendiente: `20260924183000_add_notification_inbox_metadata`. No había ninguna
otra migración pendiente, por lo que se aplicó exclusivamente esa migración
mediante `prisma migrate deploy` con Node `v22.23.2`.

| Comprobación | Resultado |
| --- | --- |
| Base activa | Producción compartida `controlhorario_imada` (no es una base `*_dev`). |
| Tabla modificada | Solo `calendar_notifications`. |
| Filas existentes antes/después | `0` / `0`; no hubo backfill ni DML. |
| Columnas agregadas | `kind`, `entityType`, `entityId`, `href`, `dedupeKey`; todas nullable. |
| Índices agregados | Único `calendar_notifications_dedupeKey_key` y no único `calendar_notifications_userId_createdAt_idx`. |
| Estado final Prisma | `Database schema is up to date!`. |
| Tablas Laravel modificadas | `0`. Se inspeccionaron solo metadatos; no se ejecutó SQL de escritura contra ellas. |

El registro de Prisma confirma la aplicación de la migración a las
`2026-09-25T03:18:52.140Z`. La revisión manual del SQL confirma que no incluye
`DROP`, `TRUNCATE`, `DELETE`, `UPDATE`, `RENAME`, cambios de tipo, foreign keys
ni ninguna referencia a una tabla Laravel. Por ser un cambio aditivo, las filas
históricas —incluidas las que puedan tener metadata `NULL`— son compatibles.
El rollback es **lógico y manual**, solo si fuese excepcionalmente autorizado:
eliminar los dos índices y las cinco columnas de `calendar_notifications`; no
se preparó ni ejecutó un rollback destructivo.

### Hardening adicional de la ruta E2E

`/e2e-action-probe` ya estaba oculta salvo `E2E_TEST_MODE=1`. Como defensa
adicional, ahora también exige una sesión autenticada con administración global
antes de resolver cualquier fixture o exponer IDs de prueba. Con el flag
apagado, sin sesión o sin permiso, responde como ruta inexistente. La prueba
`src/lib/e2e/probe-access.test.ts` cubre los tres casos.

### Estado listo para el E2E posterior al despliegue

El E2E real de producción sigue **bloqueado intencionalmente hasta desplegar
esta revisión**, ya que el runtime actual no contiene necesariamente la campana,
el límite final de destinatarios ni el writer compartido implementados aquí. El
orden aprobado tras un despliegue autorizado es:

1. Confirmar health y login de la revisión desplegada con ambos flags apagados.
2. En una ventana controlada, configurar temporalmente
   `E2E_EMAIL_RECIPIENT_OVERRIDE` con la única dirección aprobada y
   `CONTROL_HORARIO_WORK_LOG_WRITES_ENABLED=true` en el runtime, nunca en el
   cliente.
3. Crear una sola actividad y jornada marcadas, verificar la misma fila de
   `work_logs`, el bridge Calendar, adjuntos, PDF, outbox e inbox.
4. Volver ambos flags a `disabled` / `false`, verificar outbox y conservar la
   evidencia marcada.

El valor por defecto versionado permanece `false` para shared writes y vacío
para el override de correo. No se modificó configuración persistente de Vercel,
no se hizo commit, push ni deploy.

### Verificación final posterior al cierre

| Comando (Node `v22.23.2`) | Resultado |
| --- | --- |
| `prisma migrate status` — desarrollo | PASS — schema al día. |
| `prisma migrate status` — producción | PASS — schema al día. |
| `pnpm test` | PASS — 321 aprobadas, 3 omitidas. |
| `pnpm exec tsc --noEmit` | PASS. |
| `pnpm lint` | PASS. |
| `pnpm build` | PASS — Next.js `16.2.10`. |
| `pnpm test:e2e` | SKIPPED — 1 prueba opt-in sin `E2E_BASE_URL`; no tocó datos. |
| `git diff --check` | PASS. |

La suite incluye la nueva cobertura del gate administrativo de
`/e2e-action-probe`; no quedan overrides de correo ni shared writes configurados
en el `.env` local.
