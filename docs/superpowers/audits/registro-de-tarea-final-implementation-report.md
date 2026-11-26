# Registro de Tarea IMADA — informe técnico vigente

Fecha: 26/11/2026. Referencia operativa única: [release readiness](registro-de-tarea-release-readiness.md) y [estado de publicación](registro-de-tarea-production-release.md). La implementación consolidada se confirmó en Git local como `f0e9cc530f3cc6b3d42d16ad911c6214f6659d7c`; el despliegue productivo sigue detenido por preflights. Ninguna prueba de escritura usó producción.

## Resumen final vigente

| Área | Resultado actual |
|---|---|
| Autenticación y acceso | Autoridad durable `NATIVE`/`CONTROL_HORARIO`/`UNCLASSIFIED`, sin fallback histórico; sesión revocada ante cambio de credencial/bridge/acceso; RBAC y scopes probados. Alias de actividad corregido y probado con sesión, login de retorno, DENY, recurso inexistente y fuera de alcance. |
| Registro de Tarea | Lifecycle shared en `work_logs`, adjuntos en `work_log_attachments`, source explícito, PDF, historial y export probados en aislamiento. |
| Recuperación | Token de un solo uso y correo HTTP sintético probados E2E, incluida no enumeración, expiración y revocación. Contrato bcrypt del PHP desplegado pendiente antes de habilitar escrituras históricas reales. |
| Administración | Asignación/revocación GLOBAL, COUNTRY y TEAM, DENY, creación/edición/reasignación/cancelación/recurrencia de actividades probadas con datos sintéticos. El validador de IDs de catálogo fue corregido. |
| Verificaciones | Node 22.23.5: **463 Vitest PASS, 4 omitidas; 7 integraciones MariaDB; 12 Playwright PASS; 1 bcrypt Illuminate/Node PASS**. TypeScript, ESLint, Prisma validate/generate, build y diff-check PASS. |
| Externos | R2 y Resend de staging, worker coordinado, DDL histórico, clasificación nominal, backup/restauración y piloto **sin ejecutar**. Migración de autoridad aplicada en la base compartida tras backup/restauración aislada; Prisma real PASS. El inspector de metadata exige réplica con `read_only=1`; se probó su rechazo ante falta de autorización y ante la MariaDB sintética primaria. La estructura de las cuatro tablas históricas todavía no permite declarar paridad con PHP. |

**IMPLEMENTACIÓN LOCAL PRINCIPAL: PASS. INTEGRACIÓN AISLADA: PASS. STAGING VALIDADO: NO. LISTO PARA DESPLEGAR: NO. LISTO PARA RETIRAR PHP: NO.** Los pasos, autorizaciones y bloqueantes concretos están en el release readiness. No queda abierta la incidencia del alias ni la cobertura administrativa/recuperación de la fase anterior.

<details>
<summary>Historial de implementación y pruebas previas — no usar cifras ni pendientes de esta sección como estado vigente</summary>

Las fases siguientes se conservan como evidencia cronológica. Sus conteos y pendientes fueron superados por el resumen final anterior.

## Estado actualizado

| Pendiente | Estado | Evidencia y límite |
|---|---|---|
| Autoridad durable de credenciales | Corregido y probado en aislamiento | `credentialAuthority` en `calendar_users`; login y JWT exigen `CONTROL_HORARIO` con bridge vigente o `NATIVE` sin bridge. `UNCLASSIFIED` falla cerrado. Prueba MariaDB de eliminación de vínculo, credencial Calendar antigua y JWT previo. |
| Clasificación de cuentas existentes | Parcial, bloqueado para producción | La migración solo marca histórico con bridge o auditoría positiva `ACTIVATE_LEGACY_ACCOUNT`. La ausencia de bridge nunca clasifica nativo. Las cuentas ambiguas permanecen `UNCLASSIFIED`; hay que reconciliarlas con evidencia antes del rollout. |
| Reconciliación de identidad | Corregido y probado parcialmente | Acción server-side exige administrador global efectivo, impide autooperación, objetivo suspendido y nativo, lee Laravel por ID, transacción y auditoría. Integración verifica rechazo a un no administrador. Falta prueba operativa del procedimiento humano de verificación y aprobación. |
| Cambio de contraseña histórica | Implementado y probado en MariaDB sintética | Verifica contraseña vigente, escribe `users.password` en la misma transacción, limpia `must_change_password`, invalida grant, revoca JWT mediante binding HMAC y audita sin secretos. Guard `CONTROL_HORARIO_PASSWORD_WRITE_CONTRACT` vacío bloquea producción. |
| Recuperación histórica | Implementada y probada en MariaDB sintética | Token aleatorio, solo digest SHA-256 persistido, validez de 20 minutos, cooldown de 5 minutos por cuenta, vínculo a ID y versión de credencial, consumo serializado de una vez, respuesta pública genérica, entrega diferida al email histórico coincidente con Calendar. El correo no contiene contraseñas. Falta ensayo del proveedor real en entorno autorizado. |
| Hash Laravel ↔ Node | Probado en entorno aislado | `Illuminate\Hashing\BcryptHasher` 12.19.3 a coste 12 creó un hash aceptado por Node y verificó el hash `$2y$` creado por Node. No equivale a confirmar la configuración ni la distribución de hashes del despliegue PHP. |
| Lifecycle compartido | Probado en MariaDB sintética y navegador | Un solo start ante dos solicitudes simultáneas; unique `active_key`; save, reset único, finish, complete, liberación de clave, transacción revertida, BIGINT, UTC/timezone, owner, sin actividad y sin bridge después de crear la fila. Apagar el flag detiene nuevas altas shared y permite continuar la fila shared existente. |
| Duplicado SQL | Corregido y probado | El `P2010` real de Prisma/MariaDB anida `UniqueConstraintViolation`. Solo el índice `active_key` se traduce a conflicto de jornada; otro índice único conserva fallo de escritura. Prueba RED→GREEN y carrera real. |
| Historial y exportación | Corregido y probado en aislamiento | Cursor por fecha, instante, origen explícito e ID; 1.151 filas de ambas fuentes sin omisiones ni duplicados, navegación hacia atrás, exportación acotada a 2.000. DENY territorial se aplica en SQL antes del conteo Calendar y shared. Lecturas repetidas cuentan el total en cada página; medir coste en el volumen real antes del rollout. |
| Adjuntos | Probado contra S3 sintético | Presign emite `requiresConfirmation: true`; PUT, HEAD, ETag, confirmación, descarga, rechazo previo a confirmar, propiedad y prueba cruzada. Cinco reservas expiradas sintéticas se limpian solo cuando HEAD confirma objeto ausente. No se borra ningún objeto histórico. Cloudflare R2 real requiere preflight separado. |
| PDF | Probado en navegador aislado | Descarga autorizada de PDF Calendar y shared, MIME y parseo real de páginas. El otro usuario no puede descargar el PDF. Galería y contenido visual aún requieren revisión con R2 y datos de piloto. |
| Notificaciones | Parcial | Inbox/outbox y dedupe existentes, job POST autenticado. `CONTROL_HORARIO_COMPLETION_EMAIL_OWNER=php` omite email shared de Calendar y conserva in-app; el entorno sintético fija `calendar` para probar outbox. La coordinación real de los schedulers y la entrega Resend no se verificaron. |
| Horas extras, aprobaciones, compensaciones | Bloqueado por contrato insuficiente | Las auditorías disponibles confirman nombres de tablas y algunas rutas PHP, pero no columnas, claves, estados ni relaciones suficientes para una lectura/exportación segura. No se inventaron consultas SQL ni se tocó producción. No hay paridad funcional para retirar PHP. |
| E2E autenticado | Parcial, recorrido principal probado | 6 Playwright PASS: login nativo, pendiente, suspendido, login histórico, Calendar, actividad sintética asignada, start/save/finish/complete, S3 sintético, historial, PDF de ambas fuentes, acceso ajeno denegado y logout nativo. No cubre creación/reasignación de actividad desde UI, cambio de rol, recovery por email, R2 o correo real. |

## Arquitectura resultante

- **Identidad y contraseña históricas:** `users.id` es estable; `users.password` es la única autoridad. `calendar_legacy_identities` establece el puente; `calendar_users.credentialAuthority` conserva la procedencia aunque desaparezca el puente. La credencial Calendar antigua nunca autentica una cuenta histórica o ambigua. El JWT queda vinculado por HMAC a identidad, bridge y hash actual; rotación, suspensión o pérdida del vínculo lo deniegan.
- **Cuentas nativas:** `calendar_users` + `calendar_user_credentials`; solo `NATIVE` explícito y sin bridge permite este método. La migración no eleva cuentas ambiguas.
- **Roles y acceso:** RBAC Calendar y permisos efectivos con scopes GLOBAL, COUNTRY y TEAM y DENY. Reconciliación y lecturas sensibles se comprueban en servidor.
- **Actividades:** `calendar_activities` y auditoría Calendar. El vínculo opcional `calendar_control_horario_work_log_links` conecta la actividad con el BIGINT de `work_logs`.
- **Jornadas:** nuevas shared en `work_logs` cuando el flag de altas está activo; `calendar_work_logs` mantiene historial/transición. La fuente de una mutación existente se resuelve por discriminador y no cambia al apagar el flag.
- **Evidencia:** `work_log_attachments` para shared; metadata de reservas y objetos S3/R2, con confirmación HEAD. Las evidencias históricas se conservan.
- **Notificaciones:** Calendar outbox/inbox, dedupe, worker POST; coordinación explícita del propietario de email shared durante convivencia.
- **Exportación:** vista de historial con source e ID explícitos, cursor acotado y XLSX con límite visible.

## Archivos del cierre y alcance del árbol

El árbol ya contenía cambios amplios de UI, autenticación y Registro de Tarea al retomar esta ejecución. Se conservaron. Los archivos centrales de este cierre son:

| Área | Archivos |
|---|---|
| Autoridad y migración | `prisma/schema.prisma`, `prisma/migrations-mysql/20261126120000_credential_authority_and_recovery/migration.sql`, `prisma/seed.ts`, `src/lib/auth.ts`, `src/app/actions/authorization.ts`, `src/app/actions/legacy-activation.ts` |
| Contraseñas | `src/lib/legacy-control-horario/password-management.ts`, `src/app/actions/password-recovery.ts`, `src/features/authentication/password-recovery-form.tsx`, `src/app/(auth)/recover-password/page.tsx`, `src/features/authentication/change-password-form.tsx`, `src/proxy.ts` |
| Jornadas y evidencia | `src/app/actions/work-logs.ts`, `src/lib/control-horario/work-log-writer.ts`, `src/app/api/work-logs/attachments/presign/route.ts`, `src/app/api/work-logs/[workLogId]/attachments/[attachmentId]/route.ts`, `src/app/api/work-logs/[workLogId]/pdf/route.ts`, `src/components/ui/sonner.tsx` |
| Historial y avisos | `src/lib/work-logs/history-cursor.ts`, `src/lib/work-logs/read-model.ts`, `src/lib/legacy-control-horario/reader.ts`, `src/app/api/work-logs/export/route.ts`, `src/lib/notifications/work-log-notifications.ts`, `.env.example` |
| Pruebas y reproducción | `src/lib/database/imada-isolated.integration.test.ts`, `src/lib/control-horario/work-log-writer.test.ts`, `src/lib/notifications/work-log-notifications.test.ts`, `e2e/specs/isolated-authenticated.spec.ts`, `tests/isolated/*`, este informe. |

Los demás archivos modificados o sin seguimiento del rediseño y fases anteriores siguen intactos en el árbol; no se hizo una restauración masiva ni se agregó un commit.

## Migración Calendar preparada

`prisma/migrations-mysql/20261126120000_credential_authority_and_recovery/migration.sql` añade solo `calendar_users.credentialAuthority` y `calendar_password_recoveries`. No altera tablas Laravel. Se ejecutó **solo** en el esquema desechable. Es aditiva; el rollback operativo consiste en detener el código nuevo y preservar la columna y grants hasta planificar su retirada. Volver a un binario antiguo que admita fallback de credenciales Calendar para cuentas históricas sería inseguro.

Antes de aplicar la migración en un entorno compartido: comparar DDL real, hacer backup probado, inventariar cuentas con bridge y evidencia de activación, revisar manualmente cada cuenta `UNCLASSIFIED` y registrar explícitamente cuáles son nativas. No hacer un backfill de `NATIVE` por ausencia de vínculo. Coordinar migración y despliegue de código porque el login nuevo lee la columna. Esta tarea no ejecutó ningún DDL productivo.

La revisión independiente confirmó un **bloqueo de disponibilidad**: toda cuenta Calendar existente que no tenga bridge ni auditoría positiva histórica quedará `UNCLASSIFIED` y no podrá iniciar sesión, incluso si tiene `calendar_user_credentials`. Esto incluye potencialmente al administrador de seed. Es la consecuencia deliberada del cierre seguro; no se resuelve infiriendo `NATIVE` desde la presencia de una credencial Calendar, pues una cuenta histórica desvinculada también podría conservarla. Antes del rollout debe existir una lista nominal de cuentas nativas verificada contra evidencia administrativa independiente y un procedimiento auditable para clasificarlas con el acceso suspendido mientras se hace el cambio. Si no puede verificarse cada cuenta, la migración y el binario nuevo no deben promoverse. No se ejecutó ningún backfill productivo.

## Errores reproducidos y corregidos durante el cierre

1. Carrera de start: Prisma envolvía el error 1062 de `active_key` en `P2010`; el segundo start no devolvía conflicto de dominio. Se corrigió el reconocimiento de la estructura real y se limitó al índice correcto.
2. Presign shared: faltaba `requiresConfirmation`, por lo que la UI podía tratar una reserva no confirmada como adjunto final. Se devolvió el campo y el E2E probó rechazo antes de PUT y confirmación después.
3. El bucket S3 sintético no existía: se creó en el contenedor etiquetado de loopback, sin tocar R2.
4. Toast de guardado interceptaba el CTA de finalización en el navegador: se movió la notificación a la parte superior, manteniendo accesibles las acciones.
5. Una cuenta técnica ajena con `worklog:read` global obtenía un adjunto shared enlazado. Se exige administración global efectiva y permiso de lectura del recurso para leer el registro ajeno; E2E RED→GREEN. La misma regla se aplicó a adjuntos Calendar.
6. El test de historial arrastraba una expectativa de URL anterior al cursor y un nuevo fixture de notificación usaba tipos inválidos; se actualizaron y verificaron.
7. El seed podía reactivar por correo una cuenta histórica o ambigua existente. Ahora aborta antes del upsert si la cuenta objetivo no está clasificada explícitamente como nativa. El seed no se ejecutó sobre datos reales.

## Pruebas y alcance

Se utilizó **Node 22.23.5** seleccionado solo en el proceso de pruebas. MariaDB 11.4 sintética corrió en `127.0.0.1:33317/imada_qa_disposable` con etiqueta `purpose=calendar-synthetic-qa` y marcador `calendar-isolated-qa-v1`. El S3 sintético corrió en `127.0.0.1:39317/fixture`. El servidor Next local usó la base sintética, correo real desactivado y el flag shared activo solo en ese proceso. La suite se reproduce según `tests/isolated/README.md`.

Al finalizar se detuvo el servidor Next de prueba, de modo que el proceso con el flag shared activo no permanece ejecutándose. Los dos contenedores etiquetados y sus datos sintéticos quedaron disponibles para inspección posterior; no son servicios de producción.

| Comprobación | Estado | Resultado real |
|---|---|---|
| `pnpm exec vitest run --reporter=dot` | PASS | 443 aprobadas, 4 omitidas, 104 archivos aprobados, 4 omitidos. Entre las omitidas están suites que requieren opt-in aislado. |
| `IMADA_ISOLATED_DATABASE_QA=1 pnpm exec vitest run src/lib/database/imada-isolated.integration.test.ts` | PASS | 5 casos con MariaDB real sintética. |
| `bash tests/isolated/laravel-bcrypt.sh` | PASS | 1 caso bidireccional con componente Illuminate real aislado. |
| `pnpm exec playwright test` con target aislado y S3 sintético | PASS | 6 casos; 0 fallidos, 0 omitidos. |
| `pnpm exec tsc --noEmit` | PASS | 0 errores tras corregir el fixture de test. |
| `pnpm lint` | PASS | ESLint 0 errores. |
| `pnpm exec prisma validate` y `pnpm exec prisma generate` | PASS | Esquema válido y cliente Prisma 7.8.0 generado. |
| `pnpm build` | PASS | Next 16.2.10 compiló, pasó TypeScript y generó rutas. |
| `git diff --check` | PASS | Sin errores de espacios. |
| Cloudflare R2, Resend y PHP desplegados | BLOCKED | No se usaron credenciales ni infraestructura productivas. El S3 sintético y Illuminate aislado no prueban estos servicios desplegados. |

La suite unitaria contiene un `stderr` esperado de una prueba que inyecta “schema unavailable”; su resultado fue PASS. Un intento inicial de ejecutar el script bcrypt sin `bash` falló por permiso de ejecución del archivo; la invocación documentada con `bash` pasó.

## Riesgos y pendientes concretos de producción

1. Confirmar configuración efectiva de hashing, formatos y coste de hashes existentes, `must_change_password` y DDL Laravel desplegado antes de activar `CONTROL_HORARIO_PASSWORD_WRITE_CONTRACT`. El guard debe permanecer vacío hasta entonces.
2. Reconciliar todas las cuentas Calendar ambiguas tras un inventario de identidad verificable y definir la operación administrativa auditada de clasificación nativa antes del rollout. No dar acceso nativo por inferencia. Ensayar la migración aditiva en réplica, backup y rollback coordinado del binario. Hasta entonces, el acceso de cuentas nativas existentes está bloqueado por diseño.
3. Obtener DDL y reglas de negocio de `extratime`, `approvals`, `approval_types` y `compensations`. Implementar lectura/exportación y operaciones que el negocio requiera antes de retirar PHP.
4. Acordar propietario único de cada email de jornada, revisar los schedulers, probar outbox/reintentos con proveedor sandbox y validar R2 real, PDFs con imágenes y enlaces de evidencias en piloto.
5. Completar E2E de administración de permisos, creación/edición/reasignación de actividades y recuperación por correo en entorno no productivo. Comparar resultados con el sistema PHP realmente desplegado.
6. Verificar índices, permisos de conexión, planes de consulta y coste de conteos en el volumen real, sin modificar el schema Laravel desde Calendar. Ensayar backup/restauración y el cambio de emisor.

**IMPLEMENTACIÓN LOCAL COMPLETA: NO.** Falta paridad fundamentada de horas extras/aprobaciones/compensaciones y recorridos administrativos y de recuperación por proveedor.

**INTEGRACIÓN AISLADA VALIDADA: SÍ, para la matriz ejecutada.** MariaDB, S3 sintético, Illuminate aislado y Playwright cubren el flujo principal descrito; no se extiende ese SÍ a la configuración desplegada ni a módulos históricos sin contrato.

**VALIDACIÓN PRODUCTIVA COMPLETA: NO.** No se tocó producción.

**LISTO PARA RETIRAR PHP: NO.** Siguen pendientes los seis preflights anteriores y el piloto autorizado.

## Fase final — reconciliación, staging y publicación (2026-11-26)

### Clasificación de cuentas existentes

Se añadió `tools/credential-authority/inventory.ts`. Solo acepta `CALENDAR_CLASSIFICATION_DATABASE_URL` explícita; no usa `DATABASE_URL` como fallback. El inventario consulta ID, correo, estado de acceso, autoridad actual, presencia de credencial, bridge, auditoría de creación Calendar, huellas de auditoría histórica y rol administrativo global. **No lee ni imprime hashes ni tokens.** Funciona antes y después de la columna `credentialAuthority`. El operador debe ejecutarlo contra una réplica autorizada, guardar el JSONL en un repositorio de evidencia de acceso restringido y cotejar cada cuenta con su expediente. La ejecución en MariaDB sintética produjo 55 filas; no representa un inventario productivo.

Evidencia positiva para `NATIVE`: auditoría `CREATE_MANAGED_USER` asociada a esa cuenta y verificada por un administrador efectivo. La mera ausencia de bridge o la presencia de una credencial Calendar no bastan. Bridge o auditorías `ACTIVATE_LEGACY_ACCOUNT`, `LINK_HISTORICAL_IDENTITY`, `REASSIGN_HISTORICAL_IDENTITY` y `UNLINK_HISTORICAL_IDENTITY` impiden la clasificación nativa. El resto permanece `UNCLASSIFIED` y falla cerrado en login. Si la evidencia es contradictoria, no clasificar: investigar la historia de la cuenta fuera del procedimiento automático.

`src/lib/credential-authority/reconcile.ts` bloquea la fila objetivo, comprueba correo, estado `SUSPENDED`, autoridad `UNCLASSIFIED`, credencial, ausencia de bridge y evidencia; escribe `NATIVE` junto con `CLASSIFY_NATIVE_CREDENTIAL_AUTHORITY` en la misma transacción. La acción `reconcileNativeCredentialAuthority` exige administrador global efectivo y autorización de administración revalidada dentro de la transacción; impide la autooperación. **No reactiva cuentas**: un administrador decide luego el acceso siguiendo el flujo RBAC existente.

Cuando **todos** los administradores quedaron `UNCLASSIFIED`, la acción de UI no es utilizable. Para ese caso se añadió `tools/credential-authority/bootstrap-admin.ts`: un operador prepara un manifiesto con schema, ID, correo, referencia documental y dos personas distintas (operador y revisor), lo revisa y calcula SHA-256. El CLI exige URL explícita, manifiesto y digest exacto. Sin `--apply` solo valida el manifiesto, sin escribir; con `--apply` requiere además `CALENDAR_CLASSIFICATION_APPLY=YES`, verifica `DATABASE()` y clasifica exactamente una cuenta suspendida con rol ADMIN global. **No crea administrador ni contraseña, no concede sesión ni activa la cuenta.** Debe usarse solo después de aprobación humana nominal y de verificar por fuente independiente que la cuenta es nativa. La atestación de dos personas no sustituye esa evidencia. El piloto debe probar que esa cuenta puede activar su acceso con el flujo ordinario antes de clasificar las demás. No se ejecutó el CLI contra producción.

La integración MariaDB aislada probó el CLI en dry-run y apply: una sola cuenta suspendida pasó a `NATIVE`, conservó `SUSPENDED` y recibió una auditoría. También probó rechazo de evidencia histórica, ausencia de auditoría de creación y ausencia de doble revisión. Esto resuelve el **procedimiento técnico**, pero el inventario y la reconciliación nominales siguen pendientes de ejecución autorizada.

### Cobertura funcional nueva y límites

Playwright sintético ahora incluye un administrador global que crea una actividad desde la UI y abre el detalle contextual en Calendar. El primer intento de test buscaba la actividad en «Hoy», aunque el formulario programa por defecto la próxima hora y podía caer al día siguiente; la escritura se confirmó en MariaDB y el test se ajustó a consultar el recurso creado. El alias de navegación `/activities/[activityId]` acabó en login en un recorrido autenticado aislado, mientras que `/calendar?view=agenda&activityId=...` mostró el detalle. **Queda como incidencia a reproducir y corregir antes de publicar enlaces directos de actividad**; no se oculta como PASS. Creación y detalle contextual sí pasaron.

La administración de asignación/revocación de roles y scopes, edición/reasignación/cancelación/recurrencia de actividades y recuperación mediante correo de prueba aún no tienen recorridos Playwright completos. Su cobertura unitaria existente no equivale a un E2E de UI. La recuperación fue probada en MariaDB sintética, incluida revocación y consumo único, pero no con un proveedor de email de staging. No se enviaron correos reales.

Para `extratime`, `approvals`, `approval_types` y `compensations`, el contrato disponible solo confirma nombres de tablas y rutas PHP; **no confirma columnas, relaciones, estados ni reglas de autorización suficientes**. Se preparó `tools/legacy-metadata/inspect.ts`: exige URL/schema de réplica explícitos y `LEGACY_METADATA_REPLICA_CONFIRMED=YES`; lee únicamente `information_schema.COLUMNS`, `KEY_COLUMN_USAGE` y `STATISTICS` para esas cuatro tablas, sin leer filas. No se ejecutó en una réplica autorizada porque no existe una configurada en este entorno. Hasta obtener el DDL y las reglas verificadas, no se implementan consultas ni exportaciones de esas tablas. Preservar sus datos no implica paridad funcional. Las operaciones antiguas a decidir individualmente con negocio son crear, cerrar, aprobar, compensar y exportar horas extras.

### Preflight externo preparado, aún sin ejecutar

`tools/staging/preflight.ts` requiere `STAGING_PREFLIGHT_AUTHORIZED=YES` y variables **exclusivas de staging**. En modo sin `--execute` valida configuración sin hacer red. En modo `r2 --execute`, exige endpoint Cloudflare R2 del account indicado y bucket idéntico al aprobado; sube un objeto sintético bajo prefijo propio, comprueba HEAD/MIME/size/metadata, URL firmada y descarga íntegra, y elimina solo ese objeto. En modo `email --execute`, exige que destinatario y destinatario aprobado coincidan exactamente, envía un único email marcado `[E2E CALENDAR IMADA]` y exige ID de aceptación del proveedor. No utiliza variables runtime de producción por fallback. La validación offline con credenciales ficticias devolvió `R2_CONFIG_VALIDATED_ONLY` y `EMAIL_CONFIG_VALIDATED_ONLY`; **R2 y Resend reales: NO VERIFICADOS**. El preflight no prueba por sí solo retries, dedupe ni exclusión PHP/Calendar: eso requiere staging con worker y coordinación de emisor.

### Procedimiento de publicación propuesto (no ejecutado)

1. **Preflight:** obtener DDL y configuración efectivos de la base compartida, confirmar tablas/índices/constraints y límites de conexión; verificar `NEXTAUTH_SECRET`, `APP_URL`, job POST autenticado, scheduler único y alcance de RBAC. Registrar quién emite cada email. Mantener `CONTROL_HORARIO_PASSWORD_WRITE_CONTRACT` vacío y `CONTROL_HORARIO_WORK_LOG_WRITES_ENABLED=false`.
2. **Backup:** tomar copia consistente de Calendar y tablas Laravel relacionadas. Restaurarla en un entorno aislado y comprobar conteos, claves, hashes, vínculos, `work_logs` y adjuntos antes de autorizar migración.
3. **Clasificación previa:** ejecutar inventario read-only en réplica autorizada. Revisar individualmente históricos, nativos y ambiguos; registrar evidencia nominal. Seleccionar administrador nativo inicial, suspenderlo y completar dos revisiones. Si no existe evidencia, detener rollout.
4. **Migración:** revisar `20261126120000_credential_authority_and_recovery` contra DDL real y aplicar solo Calendar en una ventana aprobada; comprobar `UNCLASSIFIED` y puentes antes de activar login nuevo. No tocar tablas Laravel.
5. **Reconciliación:** clasificar un administrador inicial con manifiesto auditado si todos están bloqueados; activar su acceso por el flujo ordinario y verificar login. Reconciliar las demás cuentas con la acción autorizada, una por una; no hacer backfill de `NATIVE` por ausencia de bridge.
6. **Despliegue coordinado:** publicar binario que exige autoridad durable y conserva historial multi-origen. Mantener PHP como respaldo operativo durante piloto; no activar aún escrituras shared ni propiedad de email compartido en Calendar.
7. **Piloto:** validar autenticación histórica y nativa, permisos y scopes, Calendar, Registro, historial paginado, PDFs, adjuntos y R2 con cuentas de piloto. Ejecutar preflight de staging R2/Resend con recursos y destinatarios aprobados y luego una prueba productiva separadamente autorizada.
8. **Corte de escrituras:** habilitar `CONTROL_HORARIO_WORK_LOG_WRITES_ENABLED` solo tras aprobar la matriz anterior; confirmar una única fila nueva en `work_logs` y metadata en `work_log_attachments`, sin fila paralela. Asignar un solo emisor de email de jornada entre PHP y Calendar; comprobar outbox, worker POST, dedupe y retry antes de transferir la propiedad.
9. **Observabilidad:** vigilar errores de login/bridge, `UNCLASSIFIED`, conexiones MariaDB, conflictos `active_key`, outbox FAILED, latencia, R2 y accesos denegados. Conservar auditorías y referencia de cambios.
10. **Rollback:** desactivar **nuevas** escrituras shared y devolver la propiedad de email a PHP de forma coordinada. Conservar el esquema aditivo y todas las jornadas ya creadas; el binario de rollback debe seguir reconociendo `credentialAuthority`, negar hashes Calendar antiguos a históricos y poder editar las filas shared existentes. No volver a una versión anterior que omita estas garantías. Verificar JWT antiguos, sesiones, historial, adjuntos y ausencia de doble email tras el rollback.
11. **Retirada PHP:** solo después de paridad verificada de horas extras, aprobaciones y compensaciones, piloto satisfactorio, backup/restauración, rollback ensayado, rutas directas corregidas y aceptación operativa. Archivar PHP sin borrar tablas ni objetos históricos.

### Verificación de esta fase

| Comprobación | Resultado |
|---|---|
| Node | 22.23.5 seleccionado para las ejecuciones locales. |
| Vitest completo con MariaDB aislada | **PASS**, 449 aprobadas, 4 omitidas, 105 archivos aprobados y 4 omitidos. La suite MariaDB aislada pasó 7 casos (incluida reconciliación y CLI); el inventario se ejecutó por separado. |
| Bcrypt Illuminate/Node | **PASS**, 1 caso bidireccional. |
| Playwright aislado | **PASS**, 7 recorridos, 0 fallidos, incluidos administrador creando actividad, login nativo/histórico, jornada shared, S3 sintético, PDF y acceso ajeno denegado. No prueba las rutas administrativas ni correo de staging pendientes enumerados arriba. |
| TypeScript | **PASS**, `pnpm exec tsc --noEmit`. |
| ESLint | **PASS**, `pnpm lint`. |
| Prisma validate | **PASS**. |
| Prisma generate | **PASS**, cliente 7.8.0. |
| Build | **PASS**, `pnpm build` en Node 22. |
| `git diff --check` | **PASS**; servidor local de QA detenido al finalizar. |
| Preflight R2/Resend offline | **PASS solo configuración**, sin llamadas externas. |
| Introspección de réplica, R2/Resend staging, PHP productivo | **BLOCKED**, no hay objetivos autorizados configurados. |

**IMPLEMENTACIÓN LOCAL COMPLETA: NO.** Faltan E2E administrativos completos, la incidencia de alias de actividad y paridad histórica fundamentada.

**INTEGRACIÓN AISLADA VALIDADA: SÍ**, para la matriz MariaDB/S3/bcrypt/Playwright ejecutada; no cubre servicios de staging ni tablas históricas sin contrato.

**STAGING VALIDADO: NO.** No se han usado servicios ni destinatarios de staging.

**LISTO PARA DESPLEGAR: NO.** Faltan reconciliación nominal, prueba de backup/restauración, preflight staging y cierre de la incidencia de alias.

**LISTO PARA RETIRAR PHP: NO.** Falta paridad funcional histórica, piloto, operación coordinada y rollback ensayado.

## Reanudación final — alias, recuperación y administración (26/11/2026)

Esta sección **sustituye los resultados y pendientes anteriores** sobre el alias de actividad, los recorridos administrativos, el correo sintético y los conteos de pruebas. Se conservan los registros de las fases previas como historial. El trabajo se hizo en el worktree existente, sin commit, push, deploy ni acceso a producción.

### Errores reproducidos y correcciones

| Caso | Causa comprobada | Corrección y evidencia |
|---|---|---|
| `/activities/[activityId]` enviaba al login tras autenticar | La redirección construida con `request.url` usaba `localhost`, mientras la sesión del navegador estaba en `127.0.0.1`; la cookie no acompañaba el cambio de host. | El handler devuelve `Location` relativo, conserva el `activityId`, comprueba la sesión, existencia y `activity:read` antes de redirigir. E2E: 307 autorizado, login anónimo con retorno, 403 por DENY y fuera de alcance, 404 inexistente, mismo host final. |
| Retorno al login susceptible a rutas codificadas | El filtro inicial aceptaba `/%2f...`, variantes con doble codificación y caracteres de control codificados. | `safe-callback-url.ts` decodifica y valida de forma acotada, rechaza protocolos, rutas relativas a protocolo, barras invertidas, controles y fragmentos; una URL inválida vuelve a `/`. Test RED→GREEN con variantes directas y anidadas. |
| Asignación administrativa de rol fallaba | Los catálogos de roles, permisos, países y equipos usan identificadores estables como `role_calendar_tech_2026`; los esquemas Zod exigían CUID y rechazaban la operación antes de evaluar RBAC. | `administration.ts` admite únicamente referencias de catálogo alfanuméricas, guiones y guiones bajos, con límite de longitud; los IDs de usuario y asignación conservan su validación CUID. Pruebas RED→GREEN y E2E de asignación/revocación GLOBAL, COUNTRY y TEAM. |

### Recuperación con proveedor HTTP sintético

El transporte de prueba solo se habilita con opt-in explícito y la combinación exacta de `IMADA_ISOLATED_QA=1`, `IMADA_ISOLATED_EMAIL_QA=1`, base desechable `127.0.0.1:33317/imada_qa_disposable`, aplicación `127.0.0.1:39261` y proveedor `127.0.0.1:39318`. Cualquier discrepancia aborta; no hay fallback a Resend. El buzón Playwright acepta exclusivamente destinatarios `@example.invalid`. El enlace HTTP se permite solo en este entorno; fuera de él se exige HTTPS. El token se entrega en el fragmento del enlace, se retira de la barra del navegador al abrir el formulario y no se incluye en trazas Playwright de esta suite. No se enviaron correos reales.

El E2E verificó solicitud, entrega en buzón sintético, apertura, cambio de contraseña histórica, token de un solo uso, token expirado, rechazo de la contraseña anterior, autenticación con la nueva y revocación de la sesión previa. También comprobó que una cuenta inexistente recibe la misma respuesta pública y no produce un correo. El bloqueo de escrituras históricas productivas sin contrato verificado permanece cubierto por pruebas de servicio. No se ha validado la configuración de hashing del PHP desplegado ni Resend real.

### Cobertura administrativa y de actividad

Playwright autenticado con datos sintéticos verificó: administrador global, técnico con alcance COUNTRY y sin controles de gestión, asignación y revocación de roles en GLOBAL/COUNTRY/TEAM, pérdida de acceso protegido en la siguiente navegación tras revocar, precedencia DENY, actividad fuera de alcance (403), creación, edición, reasignación, cancelación y recurrencia desde la UI. `/team` permite lectura limitada al técnico, pero no muestra acciones de administración ni usuarios fuera de su alcance; al quedar sin rol, lo envía a `/access-pending`.

Archivos de este cierre: `src/app/(app)/activities/[activityId]/route.ts`, `src/app/(auth)/login/page.tsx`, `src/features/authentication/login-form.tsx`, `src/features/authentication/safe-callback-url.ts`, `src/features/authentication/login-form.test.tsx`, `src/features/authentication/password-recovery-form.tsx`, `src/features/authentication/password-recovery-form.test.tsx`, `src/app/actions/password-recovery.ts`, `src/app/actions/password-recovery.test.ts`, `src/lib/email/isolated-provider.ts`, `src/lib/email/resend.ts`, `src/lib/email/resend.test.ts`, `src/lib/validations/administration.ts`, `src/lib/validations/administration.test.ts`, `e2e/specs/isolated-authenticated.spec.ts` y `playwright.config.ts`. Se conservaron los cambios preexistentes.

### Validación final

| Comprobación | Resultado |
|---|---|
| Entorno | Node 22.23.5; MariaDB 11.4 y S3 sintéticos con etiqueta `purpose=calendar-synthetic-qa`, puertos loopback y marcador de esquema comprobados antes de escribir. |
| Vitest completo | **PASS:** 462 aprobadas, 4 omitidas; 106 archivos aprobados, 4 omitidos. Un intento previo con un flag de escritura histórica indebidamente añadido al proceso de Vitest alteró una expectativa; la ejecución final con `tests/isolated/environment.sh` pasó. |
| Integración MariaDB | **PASS:** 7 casos dentro de la suite completa, exclusivamente en `imada_qa_disposable`. |
| Laravel/Node bcrypt | **PASS:** 1 prueba bidireccional con `illuminate/hashing:12.19.3` sintético; no verifica la configuración PHP desplegada. |
| Playwright completo | **PASS:** 12 recorridos, 0 fallidos, incluida la recuperación mediante buzón sintético y los scopes administrativos. |
| TypeScript | **PASS:** `pnpm exec tsc --noEmit`. |
| ESLint | **PASS:** `pnpm lint`. |
| Prisma validate / generate | **PASS:** schema válido y cliente 7.8.0 generado. |
| Build | **PASS:** `pnpm build` con Node 22.23.5. |
| `git diff --check` | **PASS**. |
| R2/Resend de staging y configuración PHP productiva | **NO VERIFICADOS:** no existe objetivo autorizado en este entorno. |

Los contenedores aislados y sus datos sintéticos quedan disponibles para diagnóstico; el servidor Next de QA fue detenido al cerrar la validación. No se modificaron usuarios reales, flags productivos, R2 productivo ni migraciones productivas.

### Criterios de salida actualizados

**IMPLEMENTACIÓN LOCAL COMPLETA: NO.** La implementación verificable de alias, recuperación, administración y Registro de Tarea está cerrada, pero la consulta/exportación de `extratime`, `approvals`, `approval_types` y `compensations` sigue sin contrato de columnas, relaciones y permisos verificable. No se inventó SQL para presentar paridad inexistente.

**INTEGRACIÓN AISLADA VALIDADA: SÍ.** MariaDB, S3 sintético, bcrypt Illuminate/Node y Playwright quedaron verdes con los límites descritos.

**STAGING VALIDADO: NO.** Faltan R2, Resend, worker y coordinación del emisor PHP/Calendar en un staging autorizado.

**LISTO PARA DESPLEGAR: NO.** Faltan reconciliación nominal de cuentas, backup y restauración probados, preflight de staging y autorización de despliegue.

**LISTO PARA RETIRAR PHP: NO.** Faltan contrato y paridad de horas extras/aprobaciones/compensaciones, piloto, validación operativa y rollback ensayado.

</details>
