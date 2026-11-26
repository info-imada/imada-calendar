# Registro de Tarea IMADA — publicación en Vercel

Estado vigente: 26/11/2026. **Migración de la base compartida aplicada y error de columna Prisma corregido. Integración a origin/master completada con autodeploy desactivado; despliegue Vercel bloqueado por acceso al equipo y configuración operativa no verificable.** PHP continúa en convivencia; no se modificaron sus contraseñas ni sus flujos de trabajo.

## Git y candidato verificado

- Rama local `master`, código corregido `d9f8fafb002ff5b4c0dacd61aae185d720edadb3` sobre el candidato `077fdcbffe44d85c896f3e2fe4e0fe5940f79b34`.
- `origin/master` avanzó por push normal desde `9f2229134947ea3276ccb1a804f0a06a0ce87930` a `85e1e452129cfc7527602699ebe8715983c023e0`, verificado con `git ls-remote`. Integra el candidato completo, el fix y el control de autodeploy. El check combinado de GitHub aún no tenía statuses al comprobar ese SHA; no se interpreta como prueba concluyente del estado interno Vercel. Este informe se sincroniza en un commit documental posterior.
- Los cambios acumulados siguen íntegros. `c0c671d6cfd938df25c6032df39479a0d942a535` añade el control versionado `git.deploymentEnabled=false` para permitir la integración a master sin autodeploy Git. El SHA documental final se verifica en la punta remota, sin confundirlo con el SHA del código probado.

## Base compartida: comprobación y migración ejecutadas

| Control | Resultado real |
|---|---|
| Destino local/runtime | `sxb1plzcpnl507213.prod.sxb1.secureserver.net:3306/controlhorario_imada`, cuenta efectiva `sys_control_horario@%`, MariaDB `10.11.19-MariaDB-cll-lve`. Es base real compartida, no desechable. `DATABASE_URL` y `DIRECT_DATABASE_URL` coinciden. Los adaptadores locales usan su fallback documentado al mismo destino. El destino de Vercel sigue sin verificarse. |
| BEFORE | `credentialAuthority` y `calendar_password_recoveries` ausentes. Siete migraciones terminadas, todas con checksum idéntico al SQL versionado. Los dos intentos históricos fallidos de bootstrap ya estaban marcados rolled back; no se alteró su historial. Solo una migración pendiente. |
| Esquema Laravel | Verificadas por metadata `users`, `work_logs`, `work_log_attachments`, `contacts`, `client_locations`; tablas InnoDB. `work_logs_active_key_unique` es UNIQUE sobre `active_key`. |
| Backup | Dump consistente `--single-transaction`, con triggers, routines, events y blobs, finalizado correctamente: 316855 bytes. Archivo local privado `/tmp/imada-release-backup-9l0Yyh/backup.sql` (directorio 0700, archivo 0600), excluido de Git. SHA-256 `34c9216cfb7257d473a44f4f9d1d64ddd7cbeb2cf183cffad56ec3b6b2a43b9e`. Copia operativa temporal: trasladar a custodia cifrada autorizada y definir retención antes del lanzamiento. |
| Restore aislado | PASS en `imada-release-restore-20261126`, etiqueta `calendar-release-restore`, MariaDB **10.11.19**, `--network none`, sin puertos, datos en tmpfs y event scheduler OFF. Se restauraron 2 Calendar users, 9 users históricos, 124 work logs, 392 adjuntos, 2 contactos, 2 ubicaciones y 2 triggers. Se ensayó el SQL aditivo allí. El contenedor se detuvo después; no se ejecutaron recorridos de escritura sobre usuarios restaurados. |
| Continuidad administrativa | El administrador `it1@combilift.es` tiene bridge histórico, rol GLOBAL, acceso ACTIVE y credencial histórica activa con formato bcrypt admitido. La migración lo clasificó `CONTROL_HORARIO` por evidencia positiva. No se cambió su contraseña ni se autenticó usando secretos reales como prueba. |
| Cuenta ambigua | `itlatam@combilift.es` carece de bridge, credencial Calendar y auditoría positiva de creación nativa. Permanece `UNCLASSIFIED`. Requiere reconciliación nominal para habilitar acceso, no una inferencia basada en email o ausencia de vínculo. No se reclasificó. |
| Ejecución | `pnpm exec prisma migrate deploy` aplicó exclusivamente `20261126120000_credential_authority_and_recovery`, tras ensayo y backup. Modifica `calendar_users`, crea `calendar_password_recoveries` y registra la migración en `_prisma_migrations`. No se editó SQL aplicado. |
| AFTER | `prisma migrate status`: ocho migraciones, schema up to date. Una cuenta `CONTROL_HORARIO`, una `UNCLASSIFIED`, cero recovery tokens. Consulta Prisma real del administrador con roles/bridge y conteo de recovery PASS. |
| Integridad PHP | Checksums no nulos de **9 tablas** idénticos antes/después: `users`, `work_logs`, `work_log_attachments`, `contacts`, `client_locations`, `extratime`, `approvals`, `approval_types`, `compensations`. No se hizo DDL Laravel, seed, reset ni db push. Esto demuestra integridad de esas tablas durante la operación; no sustituye un smoke autenticado de PHP. |

Un join administrativo inicial detectó collations distintas entre tablas Calendar y Laravel; se corrigió únicamente la consulta de preflight usando el ID BIGINT explícito. No se cambiaron collations ni datos.

## Corrección de autenticación y pruebas

`src/lib/auth.ts` traduce errores Prisma P2021/P2022 a `AUTHENTICATION_SCHEMA_UNAVAILABLE` y registra una indicación administrativa fija de migración, sin propagar SQL ni el mensaje original al login. No habilita fallback de credenciales. Test observado RED y después GREEN en `src/lib/auth-login.test.ts`.

| Verificación en Node 22.23.5 | Resultado |
|---|---|
| Vitest completo | **463 PASS, 4 skipped**. Hubo un primer fallo transitorio de la prueba preexistente de transición de Agenda; el archivo aislado pasó y la suite completa posterior pasó. No se ocultó ni deshabilitó el test. |
| MariaDB sintética | **7 PASS** sobre el destino desechable con marcador validado. |
| Bcrypt Illuminate/Node sintético | **1 PASS** bidireccional con Illuminate 12.19.3; no habilita escrituras históricas reales. |
| Playwright | **12 PASS** en loopback con DB/S3/mail sintéticos, incluidas recuperación, alias, administración, permisos, jornada y PDF. |
| TypeScript, ESLint | **PASS**. |
| Prisma validate/generate y build | **PASS**. |
| Prisma real tras migración | **PASS**, consulta de usuario y recovery; estado de migraciones actualizado. |
| Diff check | **PASS** antes de commit. |

## Vercel: bloqueo exacto y evidencia

El contexto GitHub del candidato previo tiene check Vercel SUCCESS y enlaza al proyecto **imada/imada-calendar**, deployment `76EEXyZuhR3cL5e39QvTJiwPmCiF`: https://vercel.com/imada/imada-calendar/76EEXyZuhR3cL5e39QvTJiwPmCiF . No demuestra Production ni smoke.

El conector solo puede listar `anyelo projects`. `GET projects` y `GET deployment` bajo `team_OZS1LIEUeQB0dlXhYMOxM2rw` (`imada`) devuelven **403**. Se intentaron los mecanismos oficiales `authorize_team_access` y `authorize_team_sso`, con ID y slug; devuelven **404 Team not found**, sin enlace de consentimiento. La CLI autenticada `anyelobg` no ve `imada`. **Falta acceso del usuario/conexión a ese equipo, o confirmación y acceso al equipo al que se haya transferido el proyecto.** No se intentó eludirlo ni desplegar en otra cuenta.

Hasta disponer de ese acceso, no se verificaron Production Branch, dominio efectivo, deployment Production/SHA, Node configurado, región, pool, variables Production/Preview/Development, R2, Resend ni scheduler. No se cambiaron variables Vercel ni se solicitó un deployment manual. Se añadió `git.deploymentEnabled=false` en `vercel.json`, control oficial para impedir deployments automáticos por Git (https://vercel.com/docs/project-configuration/git-configuration). Mantenerlo mientras falta el preflight; el deploy manual podrá hacerse con acceso autorizado. No hubo trabajo de despliegue Dokploy: queda fuera de esta publicación.

## Convivencia y variables

Localmente se configuraron únicamente estos valores no secretos en `.env`, fuera de Git:

- `CONTROL_HORARIO_WORK_LOG_WRITES_ENABLED=false`.
- `CONTROL_HORARIO_PASSWORD_WRITE_CONTRACT` vacío.
- `CONTROL_HORARIO_COMPLETION_EMAIL_OWNER=php`.

QA flags, `RESEND_TEST_BASE_URL`, override de destinatarios y shadow URL ausentes localmente. Los secretos no se regeneraron. **Estas condiciones deben verificarse también en Vercel antes del despliegue manual. El push a master queda protegido por `git.deploymentEnabled=false`.** No se copian secretos a Preview. R2/Resend staging y cron permanecen sin ejecutar por ausencia de recursos identificados y acceso autorizado. El job sigue siendo POST con bearer; no se configuró Vercel Cron GET ni se drenó outbox real.

Incidencia de diagnóstico: una llamada fallida del driver incluyó accidentalmente el DSN en su salida de error. No se copió esa salida a Git ni al informe. Se recomienda rotación coordinada de la credencial afectada por su responsable; no se cambió el secreto unilateralmente ni se repite aquí.

## Pasos concretos para terminar

1. Habilitar acceso de la cuenta/conexión actual al equipo Vercel `imada`, o aportar su ubicación efectiva si cambió. Reintentar el mismo proyecto; no crear otro ni otra base.
2. Verificar en Vercel la rama Production `master`, el destino de DB compartida, flags de convivencia, autenticación, R2, Resend, región/pool y ausencia de QA. Confirmar staging y scheduler POST autorizado. No activar escrituras históricas de contraseña ni altas shared.
3. Integrar mediante push normal a `origin/master`, con `git.deploymentEnabled=false`, y verificar la punta remota. Con acceso y gates cumplidos, hacer deployment manual del SHA exacto. Comprobar previamente que Vercel apunta a la base ya migrada; no activar autodeploy hasta completar el smoke.
4. Verificar READY, runtime, health, login con cuentas piloto nominales, RBAC, Calendar, historial, PDF, evidencias e inbox y continuidad autenticada de PHP. No ejecutar escrituras laborales ni enviar correos a técnicos como prueba.
5. Rollback solo a binario compatible con autoridad durable y lectura/writer shared; conservar esquema aditivo y filas. No volver a `9f22291` como rollback de autenticación. Si no existe binario anterior seguro, conservar candidato compatible y corregir adelante; no restaurar backup sobre jornadas nuevas.

## Estados finales actuales

| Resultado | Estado |
|---|---|
| CÓDIGO INTEGRADO EN MASTER | **SÍ**, primer push verificado en `85e1e452129cfc7527602699ebe8715983c023e0`; los commits documentales posteriores no cambian fuentes. Autodeploy Git desactivado. |
| ERROR DE PRISMA CORREGIDO | **SÍ**, en la base usada por localhost; columna, tabla y consulta Prisma verificadas. |
| MIGRACIONES NECESARIAS APLICADAS | **SÍ** en `controlhorario_imada`; destino Vercel aún sin confirmar. |
| VARIABLES VERCEL CONFIGURADAS | **NO**. |
| DEPLOYMENT VERCEL READY | **NO verificado para el nuevo código**; SUCCESS previo de GitHub no equivale a Production validado. |
| SMOKE AUTENTICADO APROBADO | **NO** en real/Vercel; PASS en aislamiento. |
| CONVIVENCIA CON PHP VALIDADA | **PARCIAL**: integridad DB y flags locales; pendiente smoke de ambas aplicaciones. |
| REGISTRO DE TAREA LISTO PARA SEGUIR MEJORANDO UI/UX | **NO como release validada** hasta acceso Vercel y smoke. El desarrollo local puede continuar. |
| PHP RETIRADO | **NO**. |

<details>
<summary>Informe anterior de publicación — histórico, superado por el estado anterior</summary>

# Registro de Tarea IMADA — informe de publicación

Fecha: 26/11/2026. **Resultado: código publicado en una rama candidata separada; despliegue productivo detenido en los preflights.** La autorización marco del responsable cubre commit, push, migraciones Calendar aditivas y deploy, pero exige evidencia de backup restaurable, clasificación de usuarios, staging y protección frente a autodeploy prematuro. PHP/Laravel continúa siendo el sistema de trabajo de los técnicos y el propietario del correo de jornadas shared.

## Identidad y alcance del candidato

| Control | Estado y evidencia |
|---|---|
| Rama local | `master`; base anterior `9f2229134947ea3276ccb1a804f0a06a0ce87930`. |
| Commit de código candidato | `f0e9cc530f3cc6b3d42d16ad911c6214f6659d7c`. Incluye los 184 archivos acumulados de Calendar/Registro de Tarea, pruebas, migración aditiva y documentación anterior. |
| Huella previa a commit | SHA-256 de fuentes `d2bb72a889a7257caba6da29e38896d7b37a9a113a7658ff6ddafa28b5bd4f2e`, calculada sobre diff binario y 49 fuentes sin seguimiento, excluyendo documentación. |
| Rama remota candidata | `codex/registro-tarea-rc-20261126`, separada de `master` para evitar el posible trigger `On Push` de Dokploy. Se verificó el primer push remoto en `dfda319de84829425db5c2f1852a96aeb8899513`; `origin/master` permaneció en `9f2229134947ea3276ccb1a804f0a06a0ce87930`. El informe se sincroniza en un commit documental posterior. |
| Commit desplegado en producción | **No verificado**. El endpoint público no informa el SHA y no hubo acceso autenticado a Dokploy. |
| SHA desplegado de este candidato | **No verificado**. No se solicitó deploy manual ni se actualizó `master`; solo Dokploy puede confirmar si un trigger de otra rama se activó. |

El commit abarca autoridad durable de credenciales, recuperación, RBAC, actividades, shared work logs en `work_logs`, adjuntos en `work_log_attachments`, historial, PDF, correo, notificaciones in-app y el rediseño existente. Se revisaron archivos staged para excluir `.env`, dumps, logs, tokens, claves privadas y artefactos generados. Las URLs de base en pruebas son sintéticas o de documentación. No se sobrescribió `origin/master` ni se hizo force push.

## Pruebas del candidato exacto

Todas las verificaciones siguientes usaron Node 22.23.5 y, cuando hubo escrituras, MariaDB 11.4 y S3/correo **sintéticos** con marcador `calendar-isolated-qa-v1` y puertos de loopback. No prueban servicios productivos.

| Prueba | Resultado |
|---|---|
| `pnpm exec vitest run` | **PASS:** 462 aprobadas, 4 omitidas, 106 archivos aprobados. |
| Integración MariaDB aislada | **PASS:** 7 aprobadas; contenedor etiquetado `calendar-synthetic-qa`, puerto `127.0.0.1:33317`, schema `imada_qa_disposable`. |
| Bcrypt Laravel/Node | **PASS:** 1 bidireccional con `illuminate/hashing:12.19.3` sintético, coste 12; no certifica el contrato PHP productivo. |
| Playwright autenticado | **PASS:** 12 recorridos sobre `127.0.0.1:39261` con correo fake y S3 sintético. El servidor local se detuvo al terminar. |
| TypeScript, ESLint, Prisma validate/generate, build | **PASS** en Node 22. |
| `git diff --cached --check` antes del commit | **PASS**; se corrigió whitespace en cinco documentos históricos nuevos. |

## Plataforma y controles productivos

| Área | Estado y condición para continuar |
|---|---|
| Plataforma | **BLOCKED:** la guía y el `Dockerfile` identifican Dokploy con GitHub `master` y posible `On Push`, pero no se pudo comprobar la configuración efectiva. El navegador de administración no estaba disponible en esta sesión y el host SSH no tenía clave de host confiable; no se saltó esa comprobación. |
| Salud actual | **PASS limitado:** `GET https://calendar.combiliftsales.com/api/health` devolvió HTTP 200 el 26/11/2026 antes de publicar. Solo demuestra respuesta del despliegue anterior; no prueba el candidato ni la DB compartida. |
| Migraciones y tablas | **NO EJECUTADAS:** `credential_authority_and_recovery` añade `calendar_users.credentialAuthority` y `calendar_password_recoveries` y no toca tablas Laravel. No se inspeccionó el DDL productivo, no se ejecutó DDL ni se modificaron filas reales. El Dockerfile nuevo no migra al arrancar. |
| Backup/restore | **BLOCKED:** no hay backup productivo entregado ni restauración comprobada en una copia aislada representativa. Por ello no se ejecuta la migración. |
| Clasificación de cuentas | **BLOCKED:** faltan inventario nominal autorizado, evidencia de cuentas nativas, tratamiento de `UNCLASSIFIED`, revisión del administrador inicial y ensayo en copia. La ausencia de bridge nunca justifica `NATIVE`; las credenciales Calendar antiguas no se reactivan. |
| Staging | **BLOCKED:** no se identificó base representativa, bucket R2, cuenta Resend, destinatario sintético y scheduler propios. `tools/staging/preflight.ts` exige opt-in y variables `STAGING_*`, sin fallback a runtime. No se enviaron correos ni se usó R2 real. |
| Notificaciones | **PENDIENTE:** verificar un único worker POST autenticado y su scheduler en staging; revisar cola, dedupe/retry y propiedad del evento. No se llamó al job productivo. |
| Contrato PHP/DB | **BLOCKED:** no se verificó en producción que ambos runtime apunten al mismo schema ni el DDL de `users`, `work_logs`, `work_log_attachments`, `contacts`, `client_locations` y `calendar_*`; tampoco la unicidad efectiva de `active_key`, BIGINT, FKs y presupuesto de conexiones. |

### Variables de convivencia requeridas

Confirmar **presencia y destino, nunca imprimir valores**: `DATABASE_URL`, `DIRECT_DATABASE_URL`, `CONTROL_HORARIO_DATABASE_URL`/`LEGACY_DATABASE_URL`, `NEXTAUTH_URL`, `NEXTAUTH_SECRET`, R2, Resend y secreto del job POST. `DATABASE_URL` y el adaptador shared deben referirse al mismo schema productivo compartido, con grants apropiados. Los flags iniciales deben ser `CONTROL_HORARIO_WORK_LOG_WRITES_ENABLED=false`, `CONTROL_HORARIO_PASSWORD_WRITE_CONTRACT` vacío y `CONTROL_HORARIO_COMPLETION_EMAIL_OWNER=php`. Las variables de QA y el override de destinatario deben permanecer ausentes. **No se confirmó ni modificó ninguna variable productiva.**

## Orden de publicación y contingencia

1. Verificar en Dokploy proyecto, application, repo, rama, trigger, commit desplegado, variables por nombre, dominio, healthcheck, worker, almacenamiento y conexión MariaDB sin revelar secretos. Mantener el push a `master` detenido mientras un `On Push` pueda desplegar código que depende de columnas aún ausentes.
2. Preparar y restaurar backup consistente de la base compartida en instancia aislada. Comparar DDL real e historial de migraciones con **todos** los SQL pendientes. Confirmar tablas PHP, FKs, `active_key` y `BIGINT`. Ensayar allí `credential_authority_and_recovery`, login, clasificación, rollback de binario y preservación de jornadas posteriores.
3. Obtener autorización específica para inventario de usuarios; revisar individualmente cuentas históricas, nativas y `UNCLASSIFIED`. Resolver al menos el administrador inicial con evidencia positiva y doble revisión, sin reutilizar hashes Calendar antiguos ni crear administrador de emergencia.
4. Identificar staging separado y autorizado; ejecutar preflights de R2/Resend con recursos y destinatarios sintéticos, worker POST y E2E representativo. Confirmar un solo emisor de cada evento shared. No usar producción como sustituto de staging.
5. Con gates aprobados, preparar un binario de rollback **compatible** con `credentialAuthority` y jornadas shared. Fijar commit exacto, coordinar ventana con DBA/PHP, aplicar únicamente migraciones Calendar mediante job único y comprobar schema antes de actualizar la rama de autodeploy.
6. Publicar en Dokploy; comprobar SHA, health, login piloto histórico/nativo, `UNCLASSIFIED` denegado, RBAC, Calendar, historial shared, PDF, evidencias, inbox, worker y continuidad de PHP. No cambiar contraseñas reales ni crear jornadas reales como prueba sin autorización nominal.
7. Mantener durante la convivencia el flag de **nuevas** altas shared en `false`, escrituras históricas de contraseñas bloqueadas y correo de completado shared en PHP. Las operaciones de horas extras, aprobaciones y compensaciones siguen a cargo de PHP; su falta de paridad en Next.js **no bloquea esta publicación en convivencia**, pero sí retirar PHP.
8. Ante fallo, detener el rollout y regresar solo a un binario compatible con la autoridad de credenciales y los datos shared. Conservar la migración aditiva y todas las filas/objetos posteriores; no restaurar encima un backup anterior. Confirmar que PHP siguió operativo y que no hubo doble envío.

## Estados de salida

| Resultado | Estado |
|---|---|
| **CÓDIGO PUBLICADO EN GIT** | **SÍ**, en `codex/registro-tarea-rc-20261126`; no se actualizó `master`. |
| **MIGRACIONES PRODUCTIVAS COMPLETADAS** | **NO**. |
| **REGISTRO DE TAREA DESPLEGADO EN PRODUCCIÓN** | **NO demostrado** para este candidato; requiere verificar el SHA efectivo en Dokploy. |
| **SMOKE PRODUCTIVO APROBADO** | **NO** para este candidato. |
| **CONVIVENCIA CON PHP VALIDADA** | **NO** en producción para este candidato; solo probada en aislamiento. |
| **LISTO PARA FUTURA TRANSICIÓN DE TÉCNICOS** | **NO**; faltan piloto, contrato histórico y servicios. |
| **PHP RETIRADO** | **NO**. |

La ficha de réplica metadata para `extratime`, `approvals`, `approval_types` y `compensations` sigue faltando. El inspector exige `@@global.read_only=1` y consulta exclusivamente `information_schema`. Este DDL y las reglas de esas operaciones son requisito de sustitución funcional de PHP, **no** del despliegue de Calendar en convivencia. Véase [release readiness](registro-de-tarea-release-readiness.md).

</details>
