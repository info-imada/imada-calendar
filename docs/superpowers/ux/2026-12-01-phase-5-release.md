# Fase 5 de IMADA

Comprobaciones del 1 de diciembre de 2026. La rama de trabajo es `codex/imada-refinamiento-definitivo`. El HEAD inicial y el `origin/master` consultado eran `d81e219feea86ff7454b01e9e3eadd47306fec0d`. El worktree inicial contenía 105 archivos modificados y 40 archivos nuevos de las fases anteriores. El código validado quedó en el commit local `e977f8e81cebe6941c6173227cd99e2dbbcfe454`. La rama predeterminada remota es `master`.

## Inicio de jornada y corte individual

La consulta de solo lectura confirmó que IT1 está `ACTIVE`, tiene los roles ADMIN y TECNICO con alcance global y cuenta con permisos efectivos de jornada. La autoridad sigue siendo `CONTROL_HORARIO`, el correo coincide con la identidad vinculada y PHP conserva habilitado su acceso. En el momento de la consulta había cero jornadas abiertas en ambos sistemas. Ese resultado puede cambiar desde PHP y no reemplaza la exclusión coordinada.

`resolveWorkLogStartMode` unifica el criterio de Registro, Calendario y la acción de inicio. Las cuentas nativas o ya transferidas con acceso efectivo pueden iniciar desde Registro, eligiendo territorio y, si lo desean, una actividad. La acción revalida el estado y la autoridad persistidos al bloquear la cuenta y comprueba los permisos de territorio. La cuenta histórica conserva el historial y recibe un enlace a Control Horario. Una cuenta sin alcance de alta recibe instrucciones de acceso al territorio. Una jornada activa conserva sus acciones. El manejo de cuentas pendientes o suspendidas sigue en autenticación.

El corte individual de IT1 queda pendiente de autorización específica. El responsable de PHP debe verificar identidad, comprobar cero jornadas abiertas en ambos sistemas, retirar solo el acceso de IT1 en PHP y confirmar la revocación de sus sesiones. Después, el responsable de IMADA aplica el manifiesto revisado, comprueba la auditoría y facilita al titular el establecimiento de su contraseña en IMADA. El flujo equivalente se validó con una cuenta histórica sintética. [Procedimiento y rollback del corte individual](2026-11-30-historical-transfer-runbook.md)

## Calendario

Al guardar un comentario, el detalle actualiza su colección paginada y la revisión de auditoría. Conserva la revalidación del servidor y evita la segunda actualización de la ruta desde el cliente. La primera auditoría de navegador encontró un fallo independiente en el fixture de edición. Durante el horario de prueba, el técnico que se seleccionaba ya tenía otra actividad y el servidor devolvía `CONFLICT`. La regresión de edición usa un técnico sintético sin reservas para comprobar guardado, comentario y cancelación. La validación de solapamientos sigue vigente.

## Migraciones y secuencia de publicación

El último registro aplicado en la conexión compartida inspeccionada es `20261126120000_credential_authority_and_recovery`. La base devuelve MariaDB `10.11.19`. El enum todavía tiene tres autoridades. Las dos columnas nuevas están ausentes. InnoDB estima 2 usuarios, 2 actividades, 1 jornada y 0 adjuntos en las tablas Calendar consultadas. Estas estimaciones no miden la contención sobre la base compartida.

| Orden | Migración | DDL y dependencias |
| --- | --- | --- |
| 1 | [`20261130150000_add_imada_migrated_authority`](../../../prisma/migrations-mysql/20261130150000_add_imada_migrated_authority/migration.sql) | Agrega `IMADA_MIGRATED` al final de `calendar_users.credentialAuthority`. Conserva los ordinales, `NOT NULL` y el valor por defecto `UNCLASSIFIED`. Requiere la migración de autoridad del 26 de noviembre. |
| 2 | [`20261130160000_work_log_activities`](../../../prisma/migrations-mysql/20261130160000_work_log_activities/migration.sql) | Agrega `calendar_activities.journeyId` y `calendar_work_log_attachments.activityId`, ambos `VARCHAR(191)` nulos. Indexa `journeyId, createdAt` y `activityId`. Las claves externas referencian `calendar_work_logs.id` y `calendar_activities.id`, respectivamente, con `ON UPDATE CASCADE` y `ON DELETE SET NULL` para jornada y `ON DELETE CASCADE` para evidencia. Conserva `WorkLog.activityId`. |

Ensayo aislado en MariaDB 10.11 sobre dos restauraciones del mismo respaldo sintético, que incluía jornadas de PHP activa y cerrada, dos autoridades existentes y una actividad vinculada por la columna anterior. Prisma aplicó las dos migraciones en orden en aproximadamente 1,08 segundos y dejó el esquema al día. Coincidieron los checksums de cuatro tablas PHP y de jornadas Calendar, así como la autoridad y el vínculo previo. Se verificaron ambas claves externas. Un `ALTER TABLE` necesita bloqueos de metadatos y la espera depende de las transacciones activas y de la operación. El ensayo local no estima la espera de producción. [MariaDB ALTER TABLE](https://mariadb.com/docs/server/reference/sql-statements/data-definition/alter/alter-table)

Para publicar, el administrador de base debe aportar un respaldo consistente de producción y una restauración autorizada y verificada. En esa restauración se debe probar el SHA que sirve Vercel con el esquema aditivo, medir los bloqueos y acordar la ventana. Identificar un binario de rollback que respete las credenciales y las jornadas nuevas. Conservar las columnas aditivas y los registros ya creados si hay que revertir código. Revisar qué autoridades admite el binario de rollback antes de cualquier corte de cuentas.

Vercel CLI autenticó una cuenta con acceso solo a su espacio personal. `vercel project inspect imada-calendar --scope imada` devolvió `The specified scope does not exist`. Un administrador debe habilitar acceso al proyecto `imada/imada-calendar` mediante una sesión autorizada. Queda pendiente verificar el SHA servido, el dominio asignado, Node 22, variables, conectividad MariaDB, R2 privado, Resend, el job de notificaciones y flags de convivencia. El `vercel.json` de `origin/master` declara `git.deploymentEnabled: true`. La configuración efectiva del proyecto sigue sin verificarse. [Configuración Git de Vercel](https://vercel.com/docs/project-configuration/git-configuration)

Tras verificar Vercel y la restauración, aplicar ambas migraciones en la ventana y comprobar las tablas, las relaciones y el estado de Prisma antes del push normal a `master`. Validar el deployment del SHA exacto y su dominio con un smoke autorizado de solo lectura. Mantener desactivada la escritura compartida, sin habilitar el contrato de contraseña PHP, y conservar PHP como propietario del correo histórico.

## Smoke y convivencia

La aplicación pública servía el login y el health check. La ruta privada de Registro redirigió sin sesión. El portal de Control Horario respondió HTTP 200. El smoke autenticado, los logs y el SHA `READY` de este candidato quedan pendientes del acceso al proveedor y de la publicación. Las comprobaciones de producción fueron de solo lectura. La convivencia y la exclusión de duplicados se validaron en QA dentro de los contratos probados. La coordinación atómica entre PHP e IMADA en producción sigue sin comprobarse.

## Regresión y evidencia local

| Verificación | Resultado |
| --- | --- |
| Vitest | 569 aprobadas. 15 omitidas en el comando general y ejecutadas aparte mediante opt-in. |
| Pruebas opt-in | 13 aprobadas en MariaDB sintética, 1 de historial compartido y 1 de compatibilidad bcrypt con Illuminate. |
| Playwright visible | Chromium 31/31 y WebKit 31/31. La primera pasada tuvo dos fallos por el mismo solapamiento del fixture. La segunda pasada completa tuvo cero fallos. |
| Axe | 116 comprobaciones, cero infracciones detectadas. Incluye Calendario, filtros, notificaciones y el estado histórico con escrituras compartidas desactivadas. |
| Responsive | 18 anchos entre 320 y 2560 px en las rutas principales. Cobertura de escritorio, tablet, móvil, claro y oscuro mediante emulación. |
| Compilación | TypeScript, ESLint, Prisma validate/generate, build de producción en Node 22 y `git diff --check` aprobados. |

Playwright verificó recuperación y cambio de contraseña, activación, revocación de sesiones, denegaciones por permisos, inicio nativo y transferido, concurrencia de inicio dentro de IMADA, registro de cero y tres actividades, reintento después de perder la respuesta, edición independiente, historial, adjuntos, acceso ajeno denegado y PDF. También ejercitó las cuatro vistas del Calendario, filtros, búsqueda territorial más allá de la ventana inicial, Equipo, roles, catálogos y bandeja de notificaciones.

El PDF con tres actividades ocupa dos páginas A4 y muestra su evidencia PNG. Un segundo documento incrustó dos JPEG sintéticos de más de 6 MiB con orientaciones EXIF distintas. Se revisaron las páginas renderizadas y se compararon contenido e imágenes con el PDF del proveedor de correo sintético. El almacenamiento y el correo estuvieron limitados a loopback y a destinatarios `@example.invalid`.

En las trazas finales, WebKit reportó cinco abortos de prefetch RSC al ejecutar `reload` o `goto` de documento en las pruebas. El enlace funcional al historial mantuvo el documento y las pruebas pasaron. Los dos HTTP 503 observados fueron respuestas de CSRF inyectadas por las pruebas. Se conservan 62 trazas y capturas en la galería local `../revision-fase-5-2026-12-01/` junto al repositorio. Las trazas y fixtures quedan fuera de Git.

## Estado de publicación

| Criterio | Estado |
| --- | --- |
| Implementación local | PASS |
| Regresión aislada | PASS |
| Cuenta IT1 habilitada para inicio independiente | NO, pendiente de corte individual autorizado |
| Migraciones productivas | PENDIENTES |
| Master actualizado | NO |
| Vercel READY para este candidato | NO |
| Convivencia PHP en producción | NO VERIFICADA de extremo a extremo. Portal disponible y sin cambios de datos ni de configuración durante esta fase. |
