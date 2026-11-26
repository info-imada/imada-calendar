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
