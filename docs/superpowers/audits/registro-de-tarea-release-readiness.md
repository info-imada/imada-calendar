# Registro de Tarea IMADA — release readiness vigente

26/11/2026. Plataforma efectiva indicada por el responsable: **Vercel**, proyecto `imada/imada-calendar`. PHP sigue operativo. El [informe de publicación vigente](registro-de-tarea-production-release.md) contiene la evidencia y los pasos pendientes.

| Requisito | Estado | Evidencia/condición |
|---|---|---|
| Código local consolidado | PASS | `d9f8fafb002ff5b4c0dacd61aae185d720edadb3`, conserva candidato previo y añade sanitización de fallos de esquema. |
| Pruebas | PASS | Node 22.23.5: 463 Vitest, 4 omitidas; 7 MariaDB sintética; 12 Playwright; 1 bcrypt Illuminate/Node. TypeScript, lint, Prisma validate/generate y build aprobados. |
| Backup y restore | PASS | Dump consistente privado, restaurado y migrado en MariaDB 10.11.19 sin red. Custodia cifrada duradera y retención pendientes. |
| Schema compartido usado por localhost | PASS | Única migración pendiente aplicada: `20261126120000_credential_authority_and_recovery`. Ocho migraciones al día. Columna, tabla y consulta Prisma real aprobadas. |
| Integridad Laravel durante migración | PASS | Checksums de nueve tablas Laravel iguales antes/después; no DDL Laravel ni cambios de contraseñas. |
| Administrador histórico | PASS de preflight | Bridge positivo y cuenta histórica activa; migración clasifica CONTROL_HORARIO. Login real aún no probado. |
| Cuenta ambigua | PENDIENTE DE AUTORIZACIÓN | `itlatam@combilift.es` permanece UNCLASSIFIED, sin bridge ni credencial. Reconciliación nominal con evidencia; nunca inferir NATIVE por ausencia de vínculo. |
| Acceso Vercel | BLOCKED | 403 para equipo imada, consentimiento oficial 404; CLI anyelobg tampoco ve el equipo. Habilitar membresía/conexión o confirmar transferencia del proyecto. |
| Variables Vercel, DB y trigger | BLOCKED | No verificables sin acceso. Antes del deploy manual confirmar mismo schema, rama de producción y flags de convivencia. |
| Flags locales | PASS | Altas shared false, contrato contraseña vacío, email owner php. QA ausente. No prueba flags remotos. |
| R2/Resend/worker staging | BLOCKED | Faltan acceso al proyecto y recursos/destinatarios sintéticos identificados. Preflight STAGING_* sin fallback preparado. Job POST sigue protegido. |
| Push a origin/master | PASS | Primer push verificado en `85e1e452129cfc7527602699ebe8715983c023e0`; integra el candidato completo. `c0c671d` desactiva autodeploy Git con `git.deploymentEnabled=false`; los commits documentales posteriores no alteran las fuentes. |
| Deploy manual | BLOCKED | Falta acceso al equipo y verificar variables/servicios. No se sustituye por publicación a otra cuenta. |
| Smoke real y convivencia PHP | BLOCKED | Requiere deployment/SHA correctos y cuentas piloto nominales. No basta check SUCCESS ni HTTP 200. |
| Horas extras/DDL histórico | BLOCKED solo para retirar PHP | Falta contrato validado; PHP conserva esas operaciones. No bloquea por sí solo Calendar en convivencia. |

Rollback: conservar esquema aditivo, identidades y jornadas shared; jamás volver a un binario que acepte hashes Calendar antiguos de cuentas históricas. No sobrescribir jornadas posteriores con backup. Mantener PHP y correo shared bajo su propiedad. El informe de publicación registra una incidencia de exposición del DSN en una salida de diagnóstico y la necesidad de rotación coordinada, sin reproducir el secreto.

<details>
<summary>Readiness anterior — histórico; usar la matriz vigente anterior</summary>

# Registro de Tarea IMADA — release readiness

Fecha de consolidación: 26/11/2026. **Decisión actual: candidato local verificado; publicación autorizada en principio, condicionada a los preflights operativos.** El responsable autorizó commit, push, migraciones Calendar aditivas y despliegue, pero no se ha demostrado todavía backup restaurable, clasificación de cuentas ni staging. PHP/Laravel permanece operativo y sus técnicos continúan utilizándolo. Esta es la referencia operativa vigente para Registro de Tarea.

El código candidato quedó consolidado en el commit local `f0e9cc530f3cc6b3d42d16ad911c6214f6659d7c`. La rama remota candidata y los estados de publicación se registran en el [informe de publicación](registro-de-tarea-production-release.md).

## Identidad exacta del candidato

| Control | Estado | Evidencia |
|---|---|---|
| Base Git de la consolidación | PASS | Rama `master`, HEAD inicial `9f2229134947ea3276ccb1a804f0a06a0ce87930`; antes de crear el commit había 115 archivos modificados y 51 sin seguimiento. Esa revisión incluía cambios con y sin seguimiento; **el HEAD inicial no representaba el candidato**. El informe de publicación registra el estado posterior. |
| Huella de fuentes | PASS | SHA-256 `d2bb72a889a7257caba6da29e38896d7b37a9a113a7658ff6ddafa28b5bd4f2e`: `git diff --binary` y bytes de los 49 archivos fuente sin seguimiento, excluyendo `docs/**` y `.ai/**`. Las ediciones posteriores de documentación no cambian esta huella. Recalcularla antes de empaquetar; si difiere, repetir revisión y pruebas. |
| Integridad del worktree | PASS | El diff acumulado conserva la implementación de autenticación, RBAC, actividades, shared work logs, adjuntos, notificaciones, PDF y UI. `git diff --check` pasó antes de preparar la referencia Git. |
| Publicabilidad directa desde `master` | BLOCKED | La configuración efectiva del trigger Dokploy no se pudo verificar. La guía documenta `master` con posible `On Push`. No actualizar esa rama remota antes de aplicar la migración y completar los demás gates. |

## Evidencia local y límites

| Requisito | Estado | Evidencia |
|---|---|---|
| Unitarias e integración sintética | PASS | Node 22.23.5: 462 Vitest PASS, 4 omitidas; 7 pruebas MariaDB 11.4 desechable en loopback. Los tests omitidos no se presentan como aprobados. |
| Navegador autenticado | PASS | 12 Playwright PASS: cuentas nativa/histórica, administrador, scopes, DENY, alias, recuperación con buzón sintético, actividad, jornada shared, adjunto/PDF y acceso ajeno denegado. |
| Contrato bcrypt sintético | PASS | 1 prueba bidireccional entre Node y `illuminate/hashing:12.19.3`, coste 12. La configuración efectiva del PHP desplegado sigue sin verificarse. |
| Verificaciones estáticas | PASS | TypeScript, ESLint, Prisma validate/generate, build y `git diff --check` pasaron en Node 22. Véase el [informe técnico vigente](registro-de-tarea-final-implementation-report.md). |
| Guards de herramientas operativas | PASS | El inspector de metadata rechazó falta de autorización y una MariaDB sintética primaria (`@@global.read_only=0`) sin leer metadata de tablas; el preflight staging rechazó falta de autorización. |
| Servicios externos | PENDIENTE DE AUTORIZACIÓN | No se probaron R2, Resend ni el worker en staging; el S3 y correo de las pruebas anteriores son sintéticos. |

## Controles de seguridad del candidato

| Control | Estado | Gate antes de publicar |
|---|---|---|
| Autoridad de credenciales | PASS | `NATIVE` solo usa credencial Calendar sin bridge; `CONTROL_HORARIO` exige bridge y `users.password`; `UNCLASSIFIED` falla cerrado. Perder el bridge no habilita el hash Calendar antiguo. JWT revalida vínculo, versión de credencial y estado. |
| Recuperación histórica | PASS | Token aleatorio de un solo uso; solo digest persistido, expiración de 20 minutos, cooldown, comparación de versión, revocación de sesión y auditoría sin secreto. El enlace usa HTTPS salvo el QA aislado exacto. |
| Escrituras de contraseñas históricas | BLOCKED | `CONTROL_HORARIO_PASSWORD_WRITE_CONTRACT` está vacío en `.env.example` y **debe** mantenerse vacío en el rollout inicial. Activarlo requiere comprobar el contrato bcrypt/configuración de Laravel **en staging representativo** y aprobar el cambio; el test sintético no basta. La configuración productiva actual no fue leída. |
| RBAC y alcance | PASS | Checks en servidor con permisos efectivos, scopes GLOBAL/COUNTRY/TEAM, DENY prevalente, propiedad de jornada y auditoría transaccional. E2E probó asignación/revocación y recurso fuera de alcance. |
| Fuente de jornadas | PASS | `work_logs` y `work_log_attachments` son fuente shared; IDs BIGINT con source explícito. `CONTROL_HORARIO_WORK_LOG_WRITES_ENABLED=false` impide **nuevas** altas shared; las filas shared existentes siguen usando su writer correcto. No hay fallback silencioso a Calendar. |
| Notificaciones | PASS | Outbox con dedupe, reintentos y estados; worker acepta solo POST autenticado. PDF obligatorio antes de marcar correo completed como enviado. `CONTROL_HORARIO_COMPLETION_EMAIL_OWNER=php` evita doble email shared mientras PHP sea propietario. La coordinación operativa de ambos schedulers está pendiente. |
| Correo QA | PASS | `RESEND_TEST_BASE_URL` solo acepta el proveedor de loopback bajo guards de QA y base desechable exacta; no hay fallback a Resend. `E2E_EMAIL_RECIPIENT_OVERRIDE` debe quedar vacío fuera de una prueba controlada. |
| Arranque de contenedor | PASS | `Dockerfile` usa Node 22 y usuario `node`; `CMD` ejecuta solo Next. No corre seed, DDL ni `prisma migrate deploy` al arrancar. |
| Recuperación operativa y cuentas reales | PENDIENTE DE AUTORIZACIÓN | Inventario nominal, doble revisión, backup/restauración y piloto no se han ejecutado sobre datos reales. |

### Variables del job y del runtime

| Variable | Uso y condición de release |
|---|---|
| `DATABASE_URL`, `DIRECT_DATABASE_URL` | Runtime y job de migración sobre la base MariaDB compartida; schema y grants se verifican antes de cualquier DDL. `DIRECT_DATABASE_URL` no autoriza por sí sola una migración. |
| `CONTROL_HORARIO_DATABASE_URL`, `LEGACY_DATABASE_URL` | Adaptador shared/lector; para mutaciones shared debe apuntar al mismo host, puerto y schema de `DATABASE_URL`. El lector puede usar credenciales con privilegios mínimos. |
| `NEXTAUTH_URL`, `NEXTAUTH_SECRET` | Origen HTTPS público exacto y secreto estable propio del entorno; el secreto no entra al build ni a logs. |
| `CONTROL_HORARIO_WORK_LOG_WRITES_ENABLED` | `false` durante login y piloto inicial; `true` solo tras gate de altas shared. No altera el writer de filas shared existentes. |
| `CONTROL_HORARIO_PASSWORD_WRITE_CONTRACT` | Vacío hasta verificar el contrato PHP efectivo y autorizar escrituras históricas; entonces valor revisado `laravel-bcrypt-2y-cost12`. |
| `CONTROL_HORARIO_COMPLETION_EMAIL_OWNER` | `php` mientras PHP sea emisor; `calendar` únicamente después del traspaso coordinado. |
| `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `RESEND_FROM_NAME`, `RESEND_REPLY_TO` | Credenciales/dominio aprobados del entorno. `NEXTAUTH_URL` aporta los enlaces absolutos. |
| `NOTIFICATION_JOB_SECRET` o `CRON_SECRET` | Bearer secreto para el único job POST; no registrarlo ni exponerlo en capturas. Definir y rotar según el operador. |
| `R2_ENDPOINT`, `R2_BUCKET`, `R2_REGION`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | Bucket y claves del entorno aprobado; validar permisos, MIME y URLs firmadas antes del piloto. |
| `CALENDAR_MARIADB_POOL_LIMIT`, `CALENDAR_MARIADB_POOL_MINIMUM_IDLE` | Pool acotado; confirmar presupuesto de conexiones y número de procesos antes de escalar. No elevar límites para tapar fugas. |
| `E2E_EMAIL_RECIPIENT_OVERRIDE`, `RESEND_TEST_BASE_URL`, `IMADA_ISOLATED_EMAIL_QA`, `IMADA_ISOLATED_QA`, `SHADOW_DATABASE_URL` | Override y QA **vacíos/inactivos** en runtime normal; `SHADOW_DATABASE_URL` solo en generación local de migración contra base desechable. |

## Metadata histórica: único insumo externo requerido

**BLOCKED para la sustitución completa de PHP, no para publicar Calendar en convivencia:** falta la **ficha de una réplica autorizada de metadatos**, entregada por el responsable de datos, que incluya endpoint, nombre de schema, cuenta con privilegios de metadata exclusivamente, prueba de `@@global.read_only=1` y autorización para consultar `information_schema` de `extratime`, `approvals`, `approval_types` y `compensations`. PHP seguirá operando esos flujos. Calendar no modifica esas cuatro tablas. No se solicita acceso al repositorio PHP ni a filas de aplicación.

Procedimiento preparado para cuando exista esa ficha:

1. El DBA verifica fuera de Calendar que el endpoint es una réplica, que la cuenta no puede leer filas personales ni escribir y que el transporte está protegido. Registrar aprobación y `SHOW GRANTS` en el expediente operativo, sin pegar credenciales en este repositorio.
2. Proveer `LEGACY_METADATA_REPLICA_URL`, `LEGACY_METADATA_REPLICA_SCHEMA` y `LEGACY_METADATA_REPLICA_CONFIRMED=YES` desde un gestor de secretos. `tools/legacy-metadata/inspect.ts` no usa `DATABASE_URL` como fallback; exige schema exacto y `@@global.read_only=1` antes de leer columnas, claves e índices de `information_schema`.
3. Ejecutar `pnpm exec tsx tools/legacy-metadata/inspect.ts` en un entorno administrativo controlado. Guardar el JSON de **estructura**, sin filas, en un expediente de acceso restringido. Si falta una tabla o el metadata es ambiguo, no inferir relaciones.
4. Validar con negocio qué operaciones siguen activas antes de definir consultas: registro de horas extras, envío/cierre, aprobación/rechazo, cálculo/asignación de compensación, reversión y exportación. Distinguir cada flujo vivo de datos que solo deban conservarse como archivo histórico. Solo después diseñar lectura autorizada y exportación; no se declara paridad con PHP por la mera existencia de tablas.

| Tabla | Conservación histórica | Operación viva por decidir |
|---|---|---|
| `extratime` | Preservar filas y poder consultar/exportar solo tras conocer columnas y permisos. | Confirmar si aún se crean, editan o cierran horas extras. |
| `approvals` | Preservar decisiones y trazabilidad histórica. | Confirmar si aún se aprueba/rechaza y quién puede hacerlo. |
| `approval_types` | Preservar el catálogo y sus referencias. | Confirmar si se administra o solo se consulta. |
| `compensations` | Preservar compensaciones y exportación autorizada. | Confirmar si se asignan, modifican o revierten. |

Todas las consultas y operaciones de estas cuatro tablas están **BLOCKED** por falta de DDL y reglas verificadas; esta matriz identifica decisiones pendientes, no afirma que tales columnas o flujos existan hoy.

## Migración y clasificación de cuentas

| Requisito | Estado | Comprobación operativa |
|---|---|---|
| SQL preparado | PASS | `prisma/migrations-mysql/20261126120000_credential_authority_and_recovery/migration.sql` añade `calendar_users.credentialAuthority` y `calendar_password_recoveries`; no altera tablas Laravel. Es aditivo y fue ejecutado solo en MariaDB desechable. |
| Backfill seguro | PASS | Marca histórico únicamente con bridge o auditoría histórica positiva. No infiere `NATIVE` por ausencia de vínculo ni por la existencia de un hash Calendar. Los ambiguos quedan `UNCLASSIFIED`. |
| DDL real y restore | BLOCKED | Comparar SQL preparado con DDL efectivo en copia autorizada, restaurar backup en aislado, ejecutar migración allí y verificar conteos/constraints/índices, puente, BIGINT e integridad antes de aprobar producción. No se ha hecho esta comparación. |
| Inventario nominal | PENDIENTE DE AUTORIZACIÓN | `tools/credential-authority/inventory.ts` requiere URL explícita, no fallback a `DATABASE_URL`. **Lee ID, email y evidencias de cuenta**; no ejecutarlo bajo la autorización de solo metadata anterior. Requiere permiso específico para tratar el inventario de usuarios en una réplica autorizada. |
| Clasificación ordinaria | PENDIENTE DE AUTORIZACIÓN | Revisar evidencia positiva por cuenta, suspender objetivo, obtener revisión independiente y usar `reconcileNativeCredentialAuthority` bajo administrador global efectivo. Revalidar permisos dentro de la transacción y auditar. Reactivar después por flujo ordinario; no reclasificar en bloque. |
| Primer administrador | PENDIENTE DE AUTORIZACIÓN | Si todos quedan `UNCLASSIFIED`, preparar manifiesto individual con operador y revisor distintos, evidencia documental y SHA-256. `tools/credential-authority/bootstrap-admin.ts` valida manifiesto sin escritura por defecto; `--apply` requiere autorización separada, URL/schema exactos y `CALENDAR_CLASSIFICATION_APPLY=YES`. No crea contraseña ni activa cuenta. |
| Migración productiva | PENDIENTE DE AUTORIZACIÓN | Job único y ventana aprobada; **nunca** desde el arranque del contenedor. Conservar esquema aditivo al hacer rollback. |

## Staging: recursos y secuencia preparada

**PENDIENTE DE AUTORIZACIÓN:** identificar staging separado, base con usuarios y jornadas exclusivamente sintéticos, bucket R2 propio, clave R2 limitada al bucket, dominio/clave Resend de prueba, un único destinatario sintético aprobado y secreto propio para el worker. Confirmar que no hay outbox operativo copiado ni scheduler PHP activo sobre esos datos. No se ejecutó ningún test externo.

1. Inyectar secretos `STAGING_*` desde un gestor seguro, no desde `.env` productivo. `tools/staging/preflight.ts` exige `STAGING_PREFLIGHT_AUTHORIZED=YES`; para R2 requiere `STAGING_R2_ENDPOINT`, `STAGING_R2_ACCOUNT_ID`, `STAGING_R2_BUCKET`, `STAGING_R2_APPROVED_BUCKET`, `STAGING_R2_ACCESS_KEY_ID`, `STAGING_R2_SECRET_ACCESS_KEY`. Para email requiere `STAGING_RESEND_API_KEY`, `STAGING_RESEND_FROM`, `STAGING_TEST_RECIPIENT`, `STAGING_APPROVED_RECIPIENT`. El script **no** lee `R2_*` ni `RESEND_*` de runtime por fallback. La coincidencia de nombres no prueba por sí sola que una clave no sea productiva: el responsable de staging debe cotejar cuenta, bucket, dominio y clave contra el inventario aprobado.
2. Ejecutar primero `pnpm exec tsx tools/staging/preflight.ts r2` y `... email` **sin** `--execute`: validan configuración, no hacen red. Revisar destino y destinatario. Solo con autorización de staging ejecutar ambas variantes `--execute`. R2 escribe un objeto bajo `calendar-staging-preflight/`, comprueba HEAD/MIME/tamaño/metadata, URL firmada y descarga, y elimina exclusivamente ese objeto. Resend envía un único correo `[E2E CALENDAR IMADA]` al destinatario aprobado y registra solo el ID de aceptación. Ninguna de esas pruebas demuestra por sí sola el worker ni la entrega final.
3. Con DB sintética y outbox inspeccionado, crear una actividad/jornada sintética; comprobar TO/CC, dedupeKey, in-app y PDF. Ejecutar un solo POST a `/api/jobs/notifications` con `Authorization: Bearer <STAGING_NOTIFICATION_JOB_SECRET>` mediante un cliente que no imprima el secreto. Verificar `SENT`, `providerId`, adjunto `registro-de-tarea.pdf`, destinatario único y segunda invocación sin duplicado. Ensayar `FAILED`/retry con proveedor de staging controlado; no drenar una cola que contenga mensajes laborales reales.
4. Comprobar presign, PUT, confirmación, descarga, ownership, tamaño/MIME, imágenes y enlaces de video/documento con el bucket de staging. Verificar que PHP y Calendar no emiten ambos el mismo evento antes de transferir `CONTROL_HORARIO_COMPLETION_EMAIL_OWNER`.

## Publicación controlada y rollback

Existe autorización marco para publicar, pero cada paso de datos y servicios conserva sus precondiciones técnicas. La autorización no convierte una prueba pendiente en PASS. El [informe de publicación](registro-de-tarea-production-release.md) registra qué pasos se ejecutaron realmente.

1. Congelar la huella del candidato en un artefacto Git inmutable y revisado. Preparar también un binario de rollback **compatible** que conserve `credentialAuthority`, niegue hashes Calendar históricos y lea/edite jornadas shared existentes. Si no existe, detener publicación.
2. Tomar backup consistente de Calendar y tablas Laravel relacionadas. Restaurarlo en una instancia aislada sin acceso de escritura a producción. Verificar conteos, IDs BIGINT, bridges, hashes mediante comprobaciones no divulgativas, adjuntos, auditoría, outbox y capacidad de iniciar sesión con cuentas piloto autorizadas. Ensayar ahí la migración y el rollback del binario sin revertir ni borrar filas shared.
3. Obtener inventario nominal autorizado y revisar cuentas `UNCLASSIFIED`, históricos enlazados y administrador inicial. Resolver evidencia contradictoria antes de cortar acceso. El seed no se ejecuta como mecanismo de clasificación.
4. En ventana coordinada, aplicar **solo** la migración Calendar con un job único y comprobar schema/índices/conteos. Clasificar el primer administrador suspendido con procedimiento de doble revisión si procede. Confirmar que puede recuperar acceso por el flujo ordinario; luego clasificar cuentas piloto una a una. Mantener `CONTROL_HORARIO_WORK_LOG_WRITES_ENABLED=false`, `CONTROL_HORARIO_PASSWORD_WRITE_CONTRACT` vacío y propietario de email shared en `php`.
5. Desplegar el binario aprobado. Validar `/api/health`, login histórico y nativo, `UNCLASSIFIED` cerrado, suspensión/revocación de sesiones, RBAC, scopes, calendario, historial y adjuntos. No activar todavía nuevas escrituras shared.
6. Durante esta publicación mantener `CONTROL_HORARIO_WORK_LOG_WRITES_ENABLED=false`; verificar lecturas y continuidad de filas shared existentes, export/PDF y ausencia de duplicados. La activación de nuevas altas shared requiere un piloto futuro separado.
7. Mantener `CONTROL_HORARIO_COMPLETION_EMAIL_OWNER=php` para jornadas shared y comprobar que el worker POST de Calendar solo procesa eventos de su propiedad. No cambiar el emisor durante esta publicación. El traspaso de correo y las escrituras históricas de contraseñas requieren validaciones y coordinación futuras por separado.
8. Piloto con técnicos y administradores: confirmar jornadas con/sin actividad, horarios, adjuntos históricos/nuevos, PDF, notificaciones, acceso por alcance, horas extras/aprobaciones/compensaciones necesarias y soporte operativo. Observar conexiones MariaDB, `active_key`, `UNCLASSIFIED`, outbox FAILED, R2 y errores de autorización.
9. Si falla, desactivar **nuevas** altas shared, congelar el emisor Calendar y devolver propiedad del correo a PHP de forma coordinada. Conservar migración aditiva, JWT/autoridad segura, todas las filas y objetos creados; las jornadas shared existentes siguen modificándose por su writer. Restaurar solo un binario compatible y verificar login, historial, adjuntos, cola y ausencia de doble envío. El backup restaurado es para ensayo/contingencia aprobada, **no** para sobrescribir sin más jornadas posteriores al corte.
10. Retirar PHP únicamente tras paridad verificada de operaciones históricas necesarias, piloto aceptado, continuidad de datos, backup/restore y rollback ensayados y autorización operativa expresa.

## Bloqueantes para decisión de publicación

| Requisito | Estado | Evidencia necesaria para levantarlo |
|---|---|---|
| Replica metadata histórica | BLOCKED para retirar PHP | Ficha de réplica autorizada y DDL de las cuatro tablas; no bloquea Calendar en convivencia mientras PHP conserva esos procesos y Next.js no toca las tablas. |
| Staging R2/Resend/worker | PENDIENTE DE AUTORIZACIÓN | Entorno identificado, recursos y destinatario de prueba aprobados, preflights y E2E con resultados. |
| Configuración bcrypt desplegada | BLOCKED | Contrato PHP real probado sin exponer hashes; autorización explícita antes de activar escrituras de `users.password`. |
| Usuarios existentes y admin inicial | PENDIENTE DE AUTORIZACIÓN | Inventario autorizado, evidencia nominal, clasificación de cuentas críticas y ensayo de acceso. |
| Backup/restore y rollback compatible | BLOCKED | Restauración aislada probada y artefacto rollback que no regresa a credenciales históricas Calendar ni pierde shared rows. |
| Migración y deploy | BLOCKED por preflight | La autorización general existe; faltan backup restaurado, revisión del DDL productivo, clasificación nominal/admin inicial, staging y confirmación del trigger Dokploy. Mantener flags de convivencia y PHP como emisor. |
| Retirada de PHP | BLOCKED | Paridad funcional necesaria, piloto y aceptación operativa posterior al corte. |

**Estado de salida:** IMPLEMENTACIÓN LOCAL PRINCIPAL = PASS; INTEGRACIÓN AISLADA = PASS; STAGING = PENDIENTE DE AUTORIZACIÓN; PUBLICACIÓN PRODUCTIVA = BLOCKED POR PREFLIGHT; RETIRADA DE PHP = BLOCKED.

</details>
